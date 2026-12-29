"""Windows smoke test. Run python tests/refresh.py after a Tauri release build with Playwright installed."""
import os
import socket
import subprocess
import tempfile
import time
from pathlib import Path

from playwright.sync_api import sync_playwright


def wait_js(page, expression):
    # WebView2 CSP can block Playwright's wait_for_function eval.
    for _ in range(60):
        if page.evaluate(expression):
            return
        page.wait_for_timeout(100)
    raise AssertionError(expression)


def edit_document(page, doc):
    def click(label):
        page.get_by_role("button", name=label, exact=True).click()

    editor = page.locator("textarea")
    doc.write_bytes(b"\xef\xbb\xbf# Before\r\n")
    page.locator("article h1", has_text="Before").wait_for()
    click("编辑")
    assert editor.input_value() == "# Before\n"
    draft = "# Draft\n\n正文\n\n[跳转](?x=1) [锚点](#draft) [文档](second.md)\n"
    editor.fill(draft)
    page.locator(".dirty").wait_for()
    click("预览")
    page.locator("article h1", has_text="Draft").wait_for()
    assert doc.read_bytes().endswith(b"Before\r\n")
    url = page.url
    page.get_by_text("跳转", exact=True).click()
    assert page.url == url, page.url
    page.get_by_role("link", name="锚点").click()
    assert page.url == url
    doc.with_name("second.md").write_bytes(b"# Second")
    page.evaluate("window.cancelled = false; window.confirm = () => { window.cancelled = true; return false; }; void 0")
    page.get_by_role("link", name="文档", exact=True).click()
    wait_js(page, "window.cancelled")
    click("继续编辑")
    assert editor.input_value() == draft
    editor.fill("# Draft\n\n正文\n")
    assert editor.input_value() == "# Draft\n\n正文\n"
    page.keyboard.press("Control+s")
    page.locator("article h1", has_text="Draft").wait_for()
    assert doc.read_bytes() == "# Draft\r\n\r\n正文\r\n".encode("utf-8-sig")
    click("编辑")
    import ctypes
    win = ctypes.windll.user32
    handles = []

    @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    def find_window(hwnd, _):
        pid = ctypes.c_ulong()
        win.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        title = ctypes.create_unicode_buffer(256)
        win.GetWindowTextW(hwnd, title, 256)
        if pid.value == proc.pid and win.IsWindowVisible(hwnd) and title.value:
            handles.append(hwnd)
        return True

    win.EnumWindows(find_window, 0)
    assert len(handles) == 1
    editor.fill("# Local")
    # Delay delivery after the native save has completed.
    page.evaluate("""() => {
        const callbacks = window.__TAURI_INTERNALS__.callbacks;
        const get = callbacks.get.bind(callbacks);
        callbacks.get = id => {
            const deliver = get(id);
            if (!deliver) return deliver;
            return data => {
                if (typeof data === 'string' && data.endsWith('# Local')) {
                    callbacks.get = get;
                    window.resumeSave = () => deliver(data);
                } else {
                    deliver(data);
                }
            };
        };
    }""")
    click("保存")
    wait_js(page, "!!window.resumeSave")
    assert win.PostMessageW(handles[0], 0x0010, 0, 0)
    page.locator(".sample-row").click()
    page.wait_for_timeout(350)
    assert editor.input_value() == "# Local" and not editor.is_editable()
    assert not page.locator(".sample-row.is-active").count()
    page.evaluate("window.resumeSave()")
    page.locator("article h1", has_text="Local").wait_for()
    saved = doc.read_bytes()
    assert saved == "# Local".encode("utf-8-sig")
    click("编辑")
    editor.fill("# Keep")
    page.evaluate("window.prompts = 0; window.confirm = () => { window.prompts++; return false; }; void 0")
    page.locator(".sample-row").click()
    assert page.evaluate("window.prompts") == 1
    win.PostMessageW(handles[0], 0x0010, 0, 0)  # WM_CLOSE
    wait_js(page, "window.prompts === 2")
    assert editor.input_value() == "# Keep"
    other = doc.with_name("second.md")
    other.write_bytes(b"# Second")
    page.evaluate("""path => window.__TAURI_INTERNALS__.invoke('plugin:event|emit', {
        event: 'tauri://drag-drop', payload: {paths: [path], position: {x: 10, y: 20}}
    })""", str(other))
    wait_js(page, "window.prompts === 3")
    assert editor.input_value() == "# Keep"
    doc.write_bytes(saved.replace(b"Local", b"Other"))
    page.wait_for_timeout(2100)
    assert editor.input_value() == "# Keep"
    click("保存")
    page.locator(".error-toast").wait_for()
    assert doc.read_bytes().endswith(b"Other")
    assert editor.input_value() == "# Keep"
    page.locator(".error-toast").wait_for(state="hidden")
    doc.unlink()
    click("保存")
    page.locator(".error-toast").wait_for()
    assert not doc.exists() and editor.input_value() == "# Keep"
    page.evaluate("window.confirm = () => true")
    click("放弃")
    doc.write_bytes(b"# Lossy\n\xff")
    page.locator("article h1", has_text="Lossy").wait_for()
    assert not page.get_by_role("button", name="编辑", exact=True).count()
    doc.write_text("# Original\n\n" + BODY)
    page.locator("article h1", has_text="Original").wait_for()


def exercise(page, doc):
    page.set_default_timeout(6000)
    page.locator("article h1", has_text="Original").wait_for()
    edit_document(page, doc)
    page.eval_on_selector("main", "el => el.scrollTop = 900")
    stats = page.locator(".doc-meta-strip .meta-item:first-child").inner_text()
    recent = page.evaluate("localStorage.getItem('mdoc.recent.v1')")
    for i in range(10):
        doc.write_text(f"# Saved{i}\n\n" + BODY + "extra words " * 100)
    page.locator("article h1", has_text="Saved9").wait_for()
    page.locator(".toc-item", has_text="Saved9").wait_for()
    assert page.locator(".doc-meta-strip .meta-item:first-child").inner_text() != stats
    assert abs(page.eval_on_selector("main", "el => el.scrollTop") - 900) < 5
    assert page.evaluate("localStorage.getItem('mdoc.recent.v1')") == recent

    tmp = doc.with_suffix(".tmp")
    tmp.write_text(doc.read_text().replace("Saved9", "Atomic"))
    tmp.replace(doc)
    page.locator("article h1", has_text="Atomic").wait_for()
    original = doc.stat()
    with doc.open("r+b") as stream:
        stream.seek(2)
        stream.write(b"Hidden")
    os.utime(doc, ns=(original.st_atime_ns, original.st_mtime_ns))
    assert doc.stat().st_size == original.st_size
    assert doc.stat().st_mtime_ns == original.st_mtime_ns
    page.locator("article h1", has_text="Hidden").wait_for(timeout=15000)
    page.locator(".toc-item", has_text="Hidden").wait_for()
    # A full check on unchanged text must not send the document again.
    assert page.evaluate("""async path => {
        const {invoke} = window.__TAURI_INTERNALS__;
        const doc = await invoke('read_markdown_file', {path});
        return invoke('refresh_markdown_file', {
            path, previous: doc.revision, verifyHash: doc.contentHash
        });
    }""", str(doc)) is None
    doc.unlink()
    page.wait_for_timeout(2300)
    assert page.locator("article h1").inner_text() == "Hidden"
    assert not page.locator(".error-toast").count()
    doc.write_text("# Returned")
    page.locator(".toc-item", has_text="Returned").wait_for()
    # Hold a successful native IPC response before the application receives it.
    page.evaluate("""() => {
        const callbacks = window.__TAURI_INTERNALS__.callbacks;
        const get = callbacks.get.bind(callbacks);
        window.responses = 0;
        callbacks.get = id => {
            const deliver = get(id);
            if (!deliver) return deliver;
            return data => {
                window.responses++;
                if (data?.content === '# Stale') {
                    window.resumeRead = () => deliver(data);
                } else {
                    deliver(data);
                }
            };
        };
    }""")
    doc.write_text("# Stale")
    wait_js(page, "!!window.resumeRead")
    page.locator(".sample-row").click()
    calls = page.evaluate("() => { window.resumeRead(); return window.responses; }")
    page.wait_for_timeout(1600)
    assert page.evaluate("window.responses") == calls
    assert page.locator(".sample-row.is-active").count()
    assert "Stale" not in page.locator("article").inner_text()


BODY = "Paragraph\n\n" * 120
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder, sync_playwright() as pw:
    path = Path(folder) / "refresh.md"
    path.write_text("# Original\n\n" + BODY)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    env = dict(os.environ, WEBVIEW2_USER_DATA_FOLDER=str(Path(folder) / "profile"),
               WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=f"--remote-debugging-port={port}")
    proc = subprocess.Popen(["src-tauri/target/release/mdoc.exe", path], env=env)
    try:
        for attempt in range(50):
            try:
                browser = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{port}")
                break
            except Exception:
                if attempt == 49:
                    raise
                time.sleep(0.2)
        context = browser.contexts[0]
        exercise(context.pages[0] if context.pages else context.wait_for_event("page"), path)
        print("Refresh smoke test passed")
    finally:
        proc.terminate()
        proc.wait()
