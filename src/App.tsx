import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Toolbar } from "./components/Toolbar";
import { FileSidebar } from "./components/FileSidebar";
import { TocPanel } from "./components/TocPanel";
import { MarkdownViewer } from "./components/MarkdownViewer";
import { WelcomeView } from "./components/WelcomeView";
import { WELCOME_SAMPLE_DOC } from "./data/welcomeDoc";
import {
  getLaunchFile,
  inspectPath,
  isTauriEnv,
  openFileDialog,
  openFolderDialog,
  readMarkdownFile,
  refreshMarkdownFile,
  saveMarkdownFile,
  resolveRelativePath,
  scanMarkdownFolder,
  subscribeNativeDragDrop,
} from "./lib/tauriBridge";
import { isMarkdownPath } from "./lib/markdownUtils";
import type {
  FileTreeNode,
  MarkdownDocument,
  ReaderSettings,
  RecentFileEntry,
  TocItem,
} from "./types";

const SETTINGS_STORAGE_KEY = "mdoc.settings.v1";
const RECENT_STORAGE_KEY = "mdoc.recent.v1";
const MAX_RECENT_FILES = 12;

const DEFAULT_SETTINGS: ReaderSettings = {
  theme: "light",
  fontFamily: "sans",
  fontSize: 14,
  measure: "medium",
  showSidebar: true,
  showToc: true,
};

function loadSettings(): ReaderSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const saved = JSON.parse(raw);
    // v1 automatically saved the old default even without a selection.
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      fontSize: saved?.typographyVersion !== 3 && saved?.fontSize === 16.5
        ? DEFAULT_SETTINGS.fontSize
        : saved?.fontSize ?? DEFAULT_SETTINGS.fontSize,
      fontFamily: saved?.typographyVersion >= 2 ? saved.fontFamily : DEFAULT_SETTINGS.fontFamily,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadRecentFiles(): RecentFileEntry[] {
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function App() {
  const [settings, setSettings] = useState<ReaderSettings>(loadSettings);
  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>(loadRecentFiles);
  const [folderTree, setFolderTree] = useState<FileTreeNode | null>(null);
  const [activeDoc, setActiveDoc] = useState<MarkdownDocument | null>(
    WELCOME_SAMPLE_DOC
  );
  const [tocItems, setTocItems] = useState<TocItem[]>([]);
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [savedPanelsBeforeZen, setSavedPanelsBeforeZen] = useState<{
    showSidebar: boolean;
    showToc: boolean;
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeDocRef = useRef<MarkdownDocument | null>(activeDoc);
  activeDocRef.current = activeDoc;

  const openRequest = useRef(0);
  const [draft, setDraft] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const editing = draft !== null && !preview;
  const source = useMemo(
    () => activeDoc?.content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n") ?? "",
    [activeDoc]
  );
  const dirty = draft !== null && draft !== source;
  const session = useRef({ dirty, saving, editing: draft !== null });
  session.current = { dirty, saving, editing: draft !== null };

  const canLeave = useCallback(() => !session.current.saving &&
    (!session.current.dirty || window.confirm("有未保存的修改。确定放弃修改？")), []);

  const leaveEditor = useCallback(() => {
    if (!canLeave()) return false;
    setDraft(null);
    setPreview(false);
    return true;
  }, [canLeave]);

  useEffect(() => {
    if (!isTauriEnv()) return;
    const listener = import("@tauri-apps/api/window").then(({ getCurrentWindow }) =>
      getCurrentWindow().onCloseRequested(event => {
        if (!canLeave()) event.preventDefault();
      }));
    return () => { void listener.then(unlisten => unlisten()); };
  }, [canLeave]);

  useEffect(() => {
    if (draft !== null || !activeDoc || activeDoc.isVirtual || !isTauriEnv()) return;
    let cancelled = false;
    let checks = 0;
    const check = async () => {
      try {
        // Editors can preserve timestamps even when replacing equal-length text.
        const next = await refreshMarkdownFile(
          activeDoc.path,
          activeDoc.revision ?? "",
          ++checks % 10 === 0 ? activeDoc.contentHash : undefined
        );
        if (cancelled || session.current.editing) return;
        if (next) {
          // Identity also guards against reopening the same path during a read.
          setActiveDoc((current) => current === activeDoc ? next : current);
          return;
        }
      } catch {
        // Verify content on the first successful check after a lock or deletion.
        checks = 9;
      }
      if (!cancelled) timer = window.setTimeout(check, 1000);
    };
    let timer = window.setTimeout(check, 1000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeDoc, draft !== null]);

  const isZenMode = !settings.showSidebar && !settings.showToc;

  const showError = useCallback((message: string) => {
    setErrorToast(message);
    window.setTimeout(() => {
      setErrorToast((curr) => (curr === message ? null : curr));
    }, 3800);
  }, []);

  const save = useCallback(async () => {
    if (!activeDoc?.editable || draft === null || !dirty || session.current.saving) return;
    ++openRequest.current;
    session.current.saving = true;
    setSaving(true);
    try {
      const content = await saveMarkdownFile(activeDoc, draft);
      setActiveDoc({ ...activeDoc, content, revision: undefined, contentHash: undefined,
        size: new TextEncoder().encode(content).length, modifiedMs: Date.now() });
      setDraft(null);
      setPreview(false);
    } catch (err) {
      showError(String(err));
    } finally {
      setSaving(false);
    }
  }, [activeDoc, draft, dirty, showError]);

  // Persist settings & apply theme / typography CSS vars on root
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.dataset.font = settings.fontFamily;
    root.style.setProperty("--reader-font-size", `${settings.fontSize}px`);
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ ...settings, typographyVersion: 3 }));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(recentFiles));
    } catch {
      // ignore storage errors
    }
  }, [recentFiles]);

  // Update window title
  useEffect(() => {
    document.title = activeDoc
      ? `${activeDoc.name.replace(/\.(md|markdown|mdx|mkd)$/i, "")} — MDoc`
      : "MDoc — 轻量级 Markdown 阅读器";
    if (dirty) document.title = "* " + document.title;
  }, [activeDoc, dirty]);

  const updateSettings = useCallback((partial: Partial<ReaderSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const recordRecent = useCallback((doc: MarkdownDocument) => {
    if (doc.isVirtual) return;
    setRecentFiles((prev) => {
      const filtered = prev.filter((item) => item.path !== doc.path);
      return [
        { path: doc.path, name: doc.name, openedAt: Date.now() },
        ...filtered,
      ].slice(0, MAX_RECENT_FILES);
    });
  }, []);

  const openFilePath = useCallback(
    async (path: string) => {
      try {
        if (session.current.saving) return;
        const request = ++openRequest.current;
        const doc = await readMarkdownFile(path);
        if (request !== openRequest.current) return;
        if (!leaveEditor()) return;
        setActiveDoc(doc);
        recordRecent(doc);
        setScrollProgress(0);
        scrollRef.current?.scrollTo({ top: 0 });
      } catch (err) {
        showError(err instanceof Error ? err.message : String(err));
      }
    },
    [leaveEditor, recordRecent, showError]
  );

  const openFolderPath = useCallback(
    async (path: string, autoOpenFirst = false) => {
      try {
        const request = autoOpenFirst ? ++openRequest.current : openRequest.current;
        const tree = await scanMarkdownFolder(path);
        if (autoOpenFirst && request !== openRequest.current) return;
        setFolderTree(tree);
        setSettings((prev) => ({ ...prev, showSidebar: true }));
        if (autoOpenFirst) {
          const findFirstFile = (node: FileTreeNode): string | null => {
            if (!node.isDir) return node.path;
            for (const c of node.children) {
              const found = findFirstFile(c);
              if (found) return found;
            }
            return null;
          };
          const first = findFirstFile(tree);
          if (first) {
            await openFilePath(first);
          }
        }
      } catch (err) {
        showError(err instanceof Error ? err.message : String(err));
      }
    },
    [openFilePath, showError]
  );

  const handleOpenFile = useCallback(async () => {
    if (isTauriEnv()) {
      const path = await openFileDialog();
      if (path) await openFilePath(path);
    } else {
      fileInputRef.current?.click();
    }
  }, [openFilePath]);

  const handleOpenFolder = useCallback(async () => {
    if (isTauriEnv()) {
      const path = await openFolderDialog();
      if (path) await openFolderPath(path, true);
    } else {
      showError("浏览器预览模式不支持扫描本地文件夹，请在桌面端使用。");
    }
  }, [openFolderPath, showError]);

  const handleRefreshFolder = useCallback(async () => {
    if (folderTree) {
      await openFolderPath(folderTree.path, false);
    }
  }, [folderTree, openFolderPath]);

  const handleBrowserFileInput = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setActiveDoc({
      path: `browser://${file.name}`,
      name: file.name,
      content: text,
      size: file.size,
      modifiedMs: file.lastModified,
      isVirtual: true,
    });
    setScrollProgress(0);
    scrollRef.current?.scrollTo({ top: 0 });
    event.target.value = "";
  };

  const handleOpenRelativeDoc = useCallback(
    async (href: string) => {
      const current = activeDocRef.current;
      if (!current || current.isVirtual || !isTauriEnv()) return;
      try {
        const request = ++openRequest.current;
        const resolved = await resolveRelativePath(current.path, href);
        if (request !== openRequest.current) return;
        await openFilePath(resolved);
      } catch (err) {
        showError(err instanceof Error ? err.message : String(err));
      }
    },
    [openFilePath, showError]
  );

  const handleOpenSample = useCallback(() => {
    ++openRequest.current;
    if (!leaveEditor()) return;
    setActiveDoc(WELCOME_SAMPLE_DOC);
    setScrollProgress(0);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [leaveEditor]);

  const handleToggleZen = useCallback(() => {
    if (isZenMode) {
      setSettings((prev) => ({
        ...prev,
        showSidebar: savedPanelsBeforeZen?.showSidebar ?? true,
        showToc: savedPanelsBeforeZen?.showToc ?? true,
      }));
      setSavedPanelsBeforeZen(null);
    } else {
      setSavedPanelsBeforeZen({
        showSidebar: settings.showSidebar,
        showToc: settings.showToc,
      });
      setSettings((prev) => ({
        ...prev,
        showSidebar: false,
        showToc: false,
      }));
    }
  }, [isZenMode, savedPanelsBeforeZen, settings.showSidebar, settings.showToc]);

  const handleSelectHeading = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      setActiveHeadingId(id);
    }
  }, []);

  // Scroll progress bar
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !activeDoc) {
      setScrollProgress(0);
      return;
    }
    const updateProgress = () => {
      const max = el.scrollHeight - el.clientHeight;
      if (max <= 0) {
        setScrollProgress(100);
        return;
      }
      setScrollProgress(Math.min(100, Math.max(0, (el.scrollTop / max) * 100)));
    };
    updateProgress();
    el.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress);
    return () => {
      el.removeEventListener("scroll", updateProgress);
      window.removeEventListener("resize", updateProgress);
    };
  }, [activeDoc, editing, settings.fontSize, settings.measure]);

  // Launch CLI argument (e.g. open with MDoc)
  useEffect(() => {
    if (!isTauriEnv()) return;
    (async () => {
      try {
        const request = openRequest.current;
        const launchPath = await getLaunchFile();
        if (!launchPath) return;
        const info = await inspectPath(launchPath);
        if (request !== openRequest.current) return;
        if (info.isDir) {
          await openFolderPath(launchPath, true);
        } else if (info.isFile) {
          await openFilePath(launchPath);
        }
      } catch {
        // ignore
      }
    })();
  }, [openFilePath, openFolderPath]);

  // Native drag-and-drop (Tauri)
  useEffect(() => {
    const listener = subscribeNativeDragDrop({
      onEnter: () => setIsDragging(true),
      onLeave: () => setIsDragging(false),
      onDrop: async (paths) => {
        const target = paths[0];
        if (!target) return;
        try {
          const request = ++openRequest.current;
          const info = await inspectPath(target);
          if (request !== openRequest.current) return;
          if (info.isDir) {
            await openFolderPath(target, true);
          } else if (info.isFile) {
            if (!isMarkdownPath(target)) {
              showError("已尝试按纯文本打开非 Markdown 后缀文件");
            }
            await openFilePath(target);
          }
        } catch (err) {
          showError(err instanceof Error ? err.message : String(err));
        }
      },
    });
    return () => { void listener.then(unlisten => unlisten()); };
  }, [openFilePath, openFolderPath, showError]);

  // Browser HTML5 drag-and-drop fallback (for `vite dev` preview)
  useEffect(() => {
    if (isTauriEnv()) return;
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
      setIsDragging(true);
    };
    const onDragLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) setIsDragging(false);
    };
    const onDrop = async (e: DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const text = await file.text();
      setActiveDoc({
        path: `browser://${file.name}`,
        name: file.name,
        content: text,
        size: file.size,
        modifiedMs: file.lastModified,
        isVirtual: true,
      });
      setScrollProgress(0);
      scrollRef.current?.scrollTo({ top: 0 });
    };
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (session.current.dirty && (e.key === "F5" || (mod && e.key.toLowerCase() === "r"))) {
        e.preventDefault();
        return;
      }
      if (!mod) return;
      const key = e.key.toLowerCase();

      if (key === "s") {
        e.preventDefault();
        void save();
      } else if (key === "o" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        handleOpenFile();
      } else if (key === "o" && e.shiftKey && !e.altKey) {
        e.preventDefault();
        handleOpenFolder();
      } else if (key === "o" && e.altKey) {
        e.preventDefault();
        updateSettings({ showToc: !settings.showToc });
      } else if (key === "b" && !e.shiftKey) {
        e.preventDefault();
        updateSettings({ showSidebar: !settings.showSidebar });
      } else if (key === "d" && e.shiftKey) {
        e.preventDefault();
        updateSettings({
          theme: settings.theme === "light" ? "dark" : "light",
        });
      } else if (e.key === "\\") {
        e.preventDefault();
        handleToggleZen();
      } else if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        updateSettings({
          fontSize: Math.min(22, +(settings.fontSize + 0.5).toFixed(1)),
        });
      } else if (e.key === "-") {
        e.preventDefault();
        updateSettings({
          fontSize: Math.max(14, +(settings.fontSize - 0.5).toFixed(1)),
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    handleOpenFile,
    handleOpenFolder,
    handleToggleZen,
    save,
    settings,
    updateSettings,
  ]);

  return (
    <div className="app-shell">
      <input
        ref={fileInputRef}
        type="file"
        accept=".md,.markdown,.mdx,.mkd,.txt"
        className="sr-only"
        onChange={handleBrowserFileInput}
      />

      <Toolbar
        activeDoc={activeDoc}
        editor={activeDoc?.editable && (
          <>
            {dirty && <span className="dirty">未保存</span>}
            <button className="text-btn" disabled={saving} onClick={() => {
              if (draft === null) {
                ++openRequest.current;
                // Keep the snapshot used to initialize the draft even if a refresh is queued.
                setActiveDoc(activeDoc);
                setDraft(source);
              } else setPreview(!preview);
            }}>{draft === null ? "编辑" : preview ? "继续编辑" : "预览"}</button>
            {draft !== null && <>
              <button className="text-btn save-btn" disabled={!dirty || saving} onClick={save}
                title="保存 (Ctrl+S)">{saving ? "保存中" : "保存"}</button>
              <button className="text-btn" disabled={saving} onClick={leaveEditor}>
                {dirty ? "放弃" : "退出"}
              </button>
            </>}
          </>
        )}
        folderName={folderTree?.name ?? null}
        settings={settings}
        hasToc={tocItems.length > 0}
        isZenMode={isZenMode}
        onOpenFile={handleOpenFile}
        onOpenFolder={handleOpenFolder}
        onToggleSidebar={() =>
          updateSettings({ showSidebar: !settings.showSidebar })
        }
        onToggleToc={() => updateSettings({ showToc: !settings.showToc })}
        onToggleTheme={() =>
          updateSettings({
            theme: settings.theme === "light" ? "dark" : "light",
          })
        }
        onToggleZen={handleToggleZen}
        onUpdateSettings={updateSettings}
      />

      {activeDoc && (
        <div className="progress-track" aria-hidden="true">
          <div
            className="progress-fill"
            style={{ width: `${scrollProgress}%` }}
          />
        </div>
      )}

      <div className="workspace">
        <FileSidebar
          visible={settings.showSidebar}
          folderTree={folderTree}
          activePath={activeDoc?.path ?? null}
          recentFiles={recentFiles}
          onSelectFile={openFilePath}
          onOpenFolder={handleOpenFolder}
          onRefreshFolder={handleRefreshFolder}
          onCloseFolder={() => setFolderTree(null)}
          onOpenSample={handleOpenSample}
        />

        <main className="reader-viewport" ref={scrollRef}>
          {editing ? (
            <textarea className="source-editor" aria-label="Markdown 源码" autoFocus
              spellCheck={false} readOnly={saving} value={draft}
              onChange={event => setDraft(event.target.value)} />
          ) : activeDoc ? (
            <MarkdownViewer
              preview={preview}
              doc={preview && draft !== null ? { ...activeDoc, content: draft } : activeDoc}
              measure={settings.measure}
              scrollContainerRef={scrollRef}
              onTocChange={setTocItems}
              onActiveHeadingChange={setActiveHeadingId}
              onOpenRelativeDoc={handleOpenRelativeDoc}
            />
          ) : (
            <WelcomeView
              recentFiles={recentFiles}
              onOpenFile={handleOpenFile}
              onOpenFolder={handleOpenFolder}
              onOpenSample={handleOpenSample}
              onSelectRecent={openFilePath}
            />
          )}
        </main>

        <TocPanel
          visible={!editing && settings.showToc && activeDoc !== null}
          items={tocItems}
          activeId={activeHeadingId}
          onSelectHeading={handleSelectHeading}
        />
      </div>

      {isDragging && (
        <div className="drop-overlay" aria-live="polite">
          <div className="drop-frame">
            <Upload size={30} strokeWidth={1.5} />
            <div className="drop-title">松开以打开文稿或文件夹</div>
            <div className="drop-sub">支持 .md / .markdown / .mdx / .txt</div>
          </div>
        </div>
      )}

      {errorToast && (
        <div className="error-toast" role="alert">
          {errorToast}
        </div>
      )}
    </div>
  );
}

export default App;
