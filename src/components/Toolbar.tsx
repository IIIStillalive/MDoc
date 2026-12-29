import { useEffect, useRef, useState } from "react";
import {
  FileText,
  FolderOpen,
  ListTree,
  Maximize2,
  Minimize2,
  Moon,
  PanelLeft,
  Sun,
  Type,
  Minus,
  Plus,
} from "lucide-react";
import type {
  FontFamilyMode,
  MarkdownDocument,
  MeasureWidth,
  ReaderSettings,
} from "../types";

interface ToolbarProps {
  editor: React.ReactNode;
  activeDoc: MarkdownDocument | null;
  folderName: string | null;
  settings: ReaderSettings;
  hasToc: boolean;
  isZenMode: boolean;
  onOpenFile: () => void;
  onOpenFolder: () => void;
  onToggleSidebar: () => void;
  onToggleToc: () => void;
  onToggleTheme: () => void;
  onToggleZen: () => void;
  onUpdateSettings: (partial: Partial<ReaderSettings>) => void;
}

const MEASURE_OPTIONS: { value: MeasureWidth; label: string }[] = [
  { value: "narrow", label: "窄" },
  { value: "medium", label: "适中" },
  { value: "wide", label: "宽" },
  { value: "full", label: "铺满" },
];

export function Toolbar({
  editor,
  activeDoc,
  folderName,
  settings,
  hasToc,
  isZenMode,
  onOpenFile,
  onOpenFolder,
  onToggleSidebar,
  onToggleToc,
  onToggleTheme,
  onToggleZen,
  onUpdateSettings,
}: ToolbarProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!popoverOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target as Node)
      ) {
        setPopoverOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPopoverOpen(false);
    };
    window.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [popoverOpen]);

  const setFontFamily = (fontFamily: FontFamilyMode) =>
    onUpdateSettings({ fontFamily });

  const adjustFontSize = (delta: number) => {
    const next = Math.min(22, Math.max(14, +(settings.fontSize + delta).toFixed(1)));
    onUpdateSettings({ fontSize: next });
  };

  return (
    <header className="toolbar" role="banner">
      <div className="toolbar-group toolbar-left">
        <button
          type="button"
          className={`icon-btn ${settings.showSidebar ? "is-active" : ""}`}
          onClick={onToggleSidebar}
          title="切换文件栏 (Ctrl+B)"
          aria-label="切换文件栏"
        >
          <PanelLeft size={16} strokeWidth={1.65} />
        </button>

        <div className="toolbar-divider" />

        <button
          type="button"
          className="text-btn"
          onClick={onOpenFile}
          title="打开 Markdown 文件 (Ctrl+O)"
        >
          <FileText size={14} strokeWidth={1.7} />
          <span>打开文件</span>
        </button>

        <button
          type="button"
          className="text-btn"
          onClick={onOpenFolder}
          title="打开文档文件夹 (Ctrl+Shift+O)"
        >
          <FolderOpen size={14} strokeWidth={1.7} />
          <span>打开文件夹</span>
        </button>
      </div>

      <div className="toolbar-center">
        {activeDoc ? (
          <div className="toolbar-breadcrumb" title={activeDoc.path}>
            {folderName && (
              <>
                <span className="breadcrumb-folder">{folderName}</span>
                <span className="breadcrumb-sep">/</span>
              </>
            )}
            <span className="breadcrumb-file">
              {activeDoc.name.replace(/\.(md|markdown|mdx|mkd)$/i, "")}
            </span>
          </div>
        ) : (
          <div className="toolbar-brand">
            <span className="brand-dot" />
            <span>MDoc</span>
          </div>
        )}
      </div>

      <div className="toolbar-group toolbar-right">
        {editor}
        <div className="popover-anchor" ref={popoverRef}>
          <button
            type="button"
            className={`icon-btn ${popoverOpen ? "is-active" : ""}`}
            onClick={() => setPopoverOpen((v) => !v)}
            title="排印设置"
            aria-label="排印设置"
            aria-expanded={popoverOpen}
          >
            <Type size={16} strokeWidth={1.65} />
          </button>

          {popoverOpen && (
            <div className="typography-popover" role="dialog" aria-label="排印设置">
              <div className="popover-section">
                <div className="popover-label">字体风格</div>
                <div className="segmented-control">
                  <button
                    type="button"
                    className={`seg-btn ${settings.fontFamily === "serif" ? "is-active" : ""}`}
                    onClick={() => setFontFamily("serif")}
                    style={{ fontFamily: "var(--font-serif)" }}
                  >
                    衬线书卷
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${settings.fontFamily === "sans" ? "is-active" : ""}`}
                    onClick={() => setFontFamily("sans")}
                    style={{ fontFamily: "var(--font-sans)" }}
                  >
                    现代无衬线
                  </button>
                </div>
              </div>

              <div className="popover-section">
                <div className="popover-label-row">
                  <span className="popover-label">正文字号</span>
                  <span className="popover-value">{settings.fontSize}px</span>
                </div>
                <div className="fontsize-controls">
                  <button
                    type="button"
                    className="step-btn"
                    onClick={() => adjustFontSize(-0.5)}
                    disabled={settings.fontSize <= 14}
                    aria-label="减小字号"
                  >
                    <Minus size={13} strokeWidth={1.8} />
                  </button>
                  <input
                    type="range"
                    min={14}
                    max={22}
                    step={0.5}
                    value={settings.fontSize}
                    onChange={(e) =>
                      onUpdateSettings({ fontSize: parseFloat(e.target.value) })
                    }
                    className="paper-slider"
                    aria-label="字号滑块"
                  />
                  <button
                    type="button"
                    className="step-btn"
                    onClick={() => adjustFontSize(0.5)}
                    disabled={settings.fontSize >= 22}
                    aria-label="增大字号"
                  >
                    <Plus size={13} strokeWidth={1.8} />
                  </button>
                </div>
              </div>

              <div className="popover-section">
                <div className="popover-label">版心宽度</div>
                <div className="segmented-control">
                  {MEASURE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`seg-btn ${settings.measure === opt.value ? "is-active" : ""}`}
                      onClick={() => onUpdateSettings({ measure: opt.value })}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          title={
            settings.theme === "light"
              ? "切换到暗色宣墨 (Ctrl+Shift+D)"
              : "切换到亮色纸本 (Ctrl+Shift+D)"
          }
          aria-label="切换主题"
        >
          {settings.theme === "light" ? (
            <Moon size={16} strokeWidth={1.65} />
          ) : (
            <Sun size={16} strokeWidth={1.65} />
          )}
        </button>

        <button
          type="button"
          className={`icon-btn ${settings.showToc && hasToc ? "is-active" : ""}`}
          onClick={onToggleToc}
          disabled={!activeDoc}
          title="切换大纲目录 (Ctrl+Alt+O)"
          aria-label="切换大纲目录"
        >
          <ListTree size={16} strokeWidth={1.65} />
        </button>

        <button
          type="button"
          className={`icon-btn ${isZenMode ? "is-active" : ""}`}
          onClick={onToggleZen}
          title="禅读模式 (Ctrl+\)"
          aria-label="切换禅读模式"
        >
          {isZenMode ? (
            <Minimize2 size={15} strokeWidth={1.65} />
          ) : (
            <Maximize2 size={15} strokeWidth={1.65} />
          )}
        </button>
      </div>
    </header>
  );
}
