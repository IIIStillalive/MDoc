"""Windows smoke test. Run python tests/refresh.py after a Tauri release build with Playwright installed."""
import os
import socket
import subprocess
import tempfile
import time
from pathlib import Path

from playwright.sync_api import sync_playwright


def exercise(page, doc):
    page.set_default_timeout(6000)
    page.locator("article h1", has_text="Original").wait_for()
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
    page.wait_for_function("() => !!window.resumeRead")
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
