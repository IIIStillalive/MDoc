import { FileText, FolderOpen, Sparkles } from "lucide-react";
import type { RecentFileEntry } from "../types";

interface WelcomeViewProps {
  recentFiles: RecentFileEntry[];
  onOpenFile: () => void;
  onOpenFolder: () => void;
  onOpenSample: () => void;
  onSelectRecent: (path: string) => void;
}

export function WelcomeView({
  recentFiles,
  onOpenFile,
  onOpenFolder,
  onOpenSample,
  onSelectRecent,
}: WelcomeViewProps) {
  return (
    <div className="welcome-stage">
      <div className="welcome-card">
        <div className="bookplate-emblem" aria-hidden="true">
          <svg viewBox="0 0 64 64" width="52" height="52" fill="none">
            <rect
              x="6"
              y="6"
              width="52"
              height="52"
              rx="14"
              stroke="currentColor"
              strokeOpacity="0.22"
              strokeWidth="1.5"
            />
            <path
              d="M17 44V20h5.4L32 34.4 41.6 20H47v24h-4.6V27.6L33.2 41h-2.4l-9.2-13.4V44H17Z"
              fill="currentColor"
            />
            <path d="M41 6h6v13l-3-2.4L41 19V6Z" fill="var(--accent)" />
          </svg>
        </div>

        <h1 className="welcome-title">MDoc</h1>
        <p className="welcome-subtitle">
          轻巧、温润的本地 Markdown 阅读空间
          <br />
          打开文件，或直接将文稿拖入此窗口
        </p>

        <div className="welcome-actions">
          <button
            type="button"
            className="primary-btn"
            onClick={onOpenFile}
          >
            <FileText size={15} strokeWidth={1.75} />
            <span>打开文件</span>
          </button>
          <button
            type="button"
            className="secondary-btn"
            onClick={onOpenFolder}
          >
            <FolderOpen size={15} strokeWidth={1.75} />
            <span>打开文件夹</span>
          </button>
        </div>

        <button
          type="button"
          className="link-subtle-btn"
          onClick={onOpenSample}
        >
          <Sparkles size={13.5} strokeWidth={1.7} />
          <span>先浏览示例文档</span>
        </button>

        {recentFiles.length > 0 && (
          <div className="welcome-recents">
            <div className="welcome-recents-title">最近打开</div>
            <div className="welcome-recents-list">
              {recentFiles.slice(0, 5).map((entry) => (
                <button
                  key={entry.path}
                  type="button"
                  className="welcome-recent-row"
                  onClick={() => onSelectRecent(entry.path)}
                  title={entry.path}
                >
                  <span className="recent-name">
                    {entry.name.replace(/\.(md|markdown|mdx|mkd)$/i, "")}
                  </span>
                  <span className="recent-path">{entry.path}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
