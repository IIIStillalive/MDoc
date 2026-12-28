import { useMemo, useState } from "react";
import {
  ChevronRight,
  Clock,
  FileText,
  Folder,
  FolderOpen,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { FileTreeNode, RecentFileEntry } from "../types";
import { SAMPLE_DOC_PATH } from "../data/welcomeDoc";

interface FileSidebarProps {
  visible: boolean;
  folderTree: FileTreeNode | null;
  activePath: string | null;
  recentFiles: RecentFileEntry[];
  onSelectFile: (path: string) => void;
  onOpenFolder: () => void;
  onRefreshFolder: () => void;
  onCloseFolder: () => void;
  onOpenSample: () => void;
}

function filterTree(node: FileTreeNode, query: string): FileTreeNode | null {
  if (!query) return node;
  const q = query.toLowerCase();
  if (!node.isDir) {
    return node.name.toLowerCase().includes(q) ? node : null;
  }
  const filteredChildren = node.children
    .map((child) => filterTree(child, query))
    .filter((child): child is FileTreeNode => child !== null);
  if (filteredChildren.length === 0) return null;
  const count = filteredChildren.reduce((sum, c) => sum + c.fileCount, 0);
  return { ...node, children: filteredChildren, fileCount: count };
}

function TreeBranch({
  node,
  depth,
  activePath,
  expanded,
  forceExpand,
  onToggleDir,
  onSelectFile,
}: {
  node: FileTreeNode;
  depth: number;
  activePath: string | null;
  expanded: Set<string>;
  forceExpand: boolean;
  onToggleDir: (path: string) => void;
  onSelectFile: (path: string) => void;
}) {
  if (node.isDir) {
    const isOpen = forceExpand || expanded.has(node.path);
    return (
      <div className="tree-dir">
        <button
          type="button"
          className="tree-row tree-dir-row"
          style={{ paddingLeft: `${10 + depth * 14}px` }}
          onClick={() => onToggleDir(node.path)}
          title={node.path}
        >
          <ChevronRight
            size={13}
            strokeWidth={1.8}
            className={`tree-chevron ${isOpen ? "is-open" : ""}`}
          />
          {isOpen ? (
            <FolderOpen size={14} strokeWidth={1.6} className="tree-icon-folder" />
          ) : (
            <Folder size={14} strokeWidth={1.6} className="tree-icon-folder" />
          )}
          <span className="tree-label">{node.name}</span>
          <span className="tree-count">{node.fileCount}</span>
        </button>
        {isOpen && (
          <div className="tree-children">
            {node.children.map((child) => (
              <TreeBranch
                key={child.path}
                node={child}
                depth={depth + 1}
                activePath={activePath}
                expanded={expanded}
                forceExpand={forceExpand}
                onToggleDir={onToggleDir}
                onSelectFile={onSelectFile}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  const isActive = activePath === node.path;
  const displayName = node.name.replace(/\.(md|markdown|mdx|mkd)$/i, "");
  return (
    <button
      type="button"
      className={`tree-row tree-file-row ${isActive ? "is-active" : ""}`}
      style={{ paddingLeft: `${26 + depth * 14}px` }}
      onClick={() => onSelectFile(node.path)}
      title={node.path}
    >
      <FileText size={13.5} strokeWidth={1.55} className="tree-icon-file" />
      <span className="tree-label">{displayName}</span>
    </button>
  );
}

export function FileSidebar({
  visible,
  folderTree,
  activePath,
  recentFiles,
  onSelectFile,
  onOpenFolder,
  onRefreshFolder,
  onCloseFolder,
  onOpenSample,
}: FileSidebarProps) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const toggleDir = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const filteredRoot = useMemo(() => {
    if (!folderTree) return null;
    return filterTree(folderTree, query.trim());
  }, [folderTree, query]);

  const forceExpand = query.trim().length > 0;

  return (
    <aside
      className={`sidebar sidebar-left ${visible ? "is-open" : "is-closed"}`}
      aria-label="文件导航"
    >
      <div className="sidebar-inner">
        {folderTree ? (
          <>
            <div className="sidebar-header">
              <div className="sidebar-folder-title" title={folderTree.path}>
                <FolderOpen size={14} strokeWidth={1.65} />
                <span>{folderTree.name}</span>
              </div>
              <div className="sidebar-header-actions">
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={onRefreshFolder}
                  title="刷新目录"
                  aria-label="刷新目录"
                >
                  <RefreshCw size={13} strokeWidth={1.7} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={onCloseFolder}
                  title="关闭文件夹"
                  aria-label="关闭文件夹"
                >
                  <X size={13.5} strokeWidth={1.7} />
                </button>
              </div>
            </div>

            <div className="sidebar-search">
              <Search size={13} strokeWidth={1.7} className="search-icon" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="筛选文件名…"
                className="search-input"
              />
              {query && (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => setQuery("")}
                  aria-label="清空搜索"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div className="sidebar-scroll">
              {filteredRoot && filteredRoot.children.length > 0 ? (
                filteredRoot.children.map((node) => (
                  <TreeBranch
                    key={node.path}
                    node={node}
                    depth={0}
                    activePath={activePath}
                    expanded={expanded}
                    forceExpand={forceExpand}
                    onToggleDir={toggleDir}
                    onSelectFile={onSelectFile}
                  />
                ))
              ) : (
                <div className="sidebar-empty-hint">
                  {query ? "未找到匹配的文档" : "此文件夹中暂无 Markdown 文件"}
                </div>
              )}
            </div>

            <div className="sidebar-footer">
              <span>共 {folderTree.fileCount} 篇文档</span>
            </div>
          </>
        ) : (
          <div className="sidebar-no-folder">
            <div className="sidebar-section-label">文档库</div>
            <button
              type="button"
              className="sidebar-cta"
              onClick={onOpenFolder}
            >
              <FolderOpen size={15} strokeWidth={1.65} />
              <span>打开本地文件夹</span>
            </button>

            <button
              type="button"
              className={`tree-row tree-file-row sample-row ${activePath === SAMPLE_DOC_PATH ? "is-active" : ""}`}
              onClick={onOpenSample}
            >
              <Sparkles size={13.5} strokeWidth={1.6} className="tree-icon-accent" />
              <span className="tree-label">欢迎使用 MDoc</span>
            </button>

            {recentFiles.length > 0 && (
              <>
                <div className="sidebar-section-label mt-section">
                  <Clock size={12} strokeWidth={1.7} />
                  <span>最近阅读</span>
                </div>
                <div className="recent-list">
                  {recentFiles.map((entry) => {
                    const isActive = activePath === entry.path;
                    const displayName = entry.name.replace(
                      /\.(md|markdown|mdx|mkd)$/i,
                      ""
                    );
                    return (
                      <button
                        key={entry.path}
                        type="button"
                        className={`tree-row tree-file-row ${isActive ? "is-active" : ""}`}
                        onClick={() => onSelectFile(entry.path)}
                        title={entry.path}
                      >
                        <FileText
                          size={13.5}
                          strokeWidth={1.55}
                          className="tree-icon-file"
                        />
                        <span className="tree-label">{displayName}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
