import type { TocItem } from "../types";

interface TocPanelProps {
  visible: boolean;
  items: TocItem[];
  activeId: string | null;
  onSelectHeading: (id: string) => void;
}

export function TocPanel({
  visible,
  items,
  activeId,
  onSelectHeading,
}: TocPanelProps) {
  const minLevel =
    items.length > 0 ? Math.min(...items.map((item) => item.level)) : 1;

  return (
    <aside
      className={`sidebar sidebar-right ${visible ? "is-open" : "is-closed"}`}
      aria-label="文档大纲"
    >
      <div className="sidebar-inner toc-inner">
        <div className="toc-header">大纲</div>
        {items.length > 0 ? (
          <nav className="toc-nav" aria-label="标题导航">
            {items.map((item) => {
              const indent = Math.max(0, item.level - minLevel);
              const isActive = activeId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`toc-item level-${item.level} ${isActive ? "is-active" : ""}`}
                  style={{ paddingLeft: `${12 + indent * 13}px` }}
                  onClick={() => onSelectHeading(item.id)}
                  title={item.text}
                >
                  <span className="toc-text">{item.text}</span>
                </button>
              );
            })}
          </nav>
        ) : (
          <div className="toc-empty">当前文档暂无标题</div>
        )}
      </div>
    </aside>
  );
}
