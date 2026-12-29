import {
  Children,
  isValidElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import rehypeHighlight from "rehype-highlight";
import { languages } from "../lib/highlight";
import { Check, Copy, X } from "lucide-react";
import type { MarkdownDocument, MeasureWidth, TocItem } from "../types";
import {
  computeReadingStats,
  formatFileSize,
  formatModifiedDate,
  isExternalUrl,
  isMarkdownPath,
} from "../lib/markdownUtils";
import {
  isTauriEnv,
  readImageDataUrl,
  resolveRelativePath,
} from "../lib/tauriBridge";

interface MarkdownViewerProps {
  preview: boolean;
  doc: MarkdownDocument;
  measure: MeasureWidth;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onTocChange: (items: TocItem[]) => void;
  onActiveHeadingChange: (id: string | null) => void;
  onOpenRelativeDoc: (targetHref: string) => void;
}

function extractText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return "";
}

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const langMatch = /language-([\w-]+)/.exec(className || "");
  const language = langMatch ? langMatch[1] : "";

  const handleCopy = async () => {
    const raw = extractText(children).replace(/\n$/, "");
    try {
      await navigator.clipboard.writeText(raw);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard permission failures
    }
  };

  return (
    <div className="code-block-shell">
      <div className="code-block-header">
        <span className="code-lang">{language || "text"}</span>
        <button
          type="button"
          className={`copy-btn ${copied ? "is-copied" : ""}`}
          onClick={handleCopy}
          title="复制代码"
        >
          {copied ? (
            <>
              <Check size={12.5} strokeWidth={2} />
              <span>已复制</span>
            </>
          ) : (
            <>
              <Copy size={12.5} strokeWidth={1.7} />
              <span>复制</span>
            </>
          )}
        </button>
      </div>
      <pre>
        <code className={className}>{children}</code>
      </pre>
    </div>
  );
}

function ResolvedImage({
  src,
  alt,
  baseFile,
  isVirtual,
  onZoom,
}: {
  src?: string;
  alt?: string;
  baseFile: string;
  isVirtual?: boolean;
  onZoom: (url: string, alt: string) => void;
}) {
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() => {
    if (!src) return null;
    if (/^(https?:|data:|blob:)/i.test(src)) return src;
    return null;
  });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);

    if (!src) {
      setResolvedSrc(null);
      return;
    }
    if (/^(https?:|data:|blob:)/i.test(src)) {
      setResolvedSrc(src);
      return;
    }
    if (!isTauriEnv() || isVirtual) {
      setResolvedSrc(src);
      return;
    }

    (async () => {
      try {
        const absPath = await resolveRelativePath(baseFile, src);
        const dataUrl = await readImageDataUrl(absPath);
        if (!cancelled) setResolvedSrc(dataUrl);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [src, baseFile, isVirtual]);

  if (failed) {
    return (
      <span className="image-missing">
        图片无法加载：{alt || src}
      </span>
    );
  }
  if (!resolvedSrc) {
    return <span className="image-placeholder" aria-label={alt || "加载图片中"} />;
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt || ""}
      loading="lazy"
      className="prose-img"
      onClick={() => onZoom(resolvedSrc, alt || "")}
    />
  );
}

export function MarkdownViewer({
  doc,
  measure,
  scrollContainerRef,
  onTocChange,
  onActiveHeadingChange,
  preview,
  onOpenRelativeDoc,
}: MarkdownViewerProps) {
  const articleRef = useRef<HTMLElement>(null);
  const [lightbox, setLightbox] = useState<{ url: string; alt: string } | null>(
    null
  );

  const stats = useMemo(() => computeReadingStats(doc.content), [doc.content]);
  const modifiedLabel = useMemo(
    () => formatModifiedDate(doc.modifiedMs),
    [doc.modifiedMs]
  );

  // Extract TOC headings straight from rendered DOM so IDs always match rehype-slug
  useEffect(() => {
    const article = articleRef.current;
    if (!article) return;

    const frame = window.requestAnimationFrame(() => {
      const headings = Array.from(
        article.querySelectorAll<HTMLHeadingElement>("h1, h2, h3, h4")
      );
      const items: TocItem[] = headings
        .filter((h) => h.id && h.textContent?.trim())
        .map((h) => ({
          id: h.id,
          text: h.textContent?.trim() || "",
          level: Number(h.tagName.slice(1)),
        }));
      onTocChange(items);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [doc.path, doc.content, onTocChange]);

  // Track active heading while scrolling
  useEffect(() => {
    const container = scrollContainerRef.current;
    const article = articleRef.current;
    if (!container || !article) return;

    const handleScroll = () => {
      const headings = Array.from(
        article.querySelectorAll<HTMLHeadingElement>("h1, h2, h3, h4")
      ).filter((h) => h.id);
      if (headings.length === 0) return onActiveHeadingChange(null);

      const containerTop = container.getBoundingClientRect().top;
      let currentId = headings[0].id;
      for (const h of headings) {
        if (h.getBoundingClientRect().top - containerTop <= 110) {
          currentId = h.id;
        } else {
          break;
        }
      }
      onActiveHeadingChange(currentId);
    };

    handleScroll();
    container.addEventListener("scroll", handleScroll, { passive: true });
    return () => container.removeEventListener("scroll", handleScroll);
  }, [doc.path, doc.content, scrollContainerRef, onActiveHeadingChange]);

  useEffect(() => {
    if (!lightbox) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(null);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [lightbox]);

  const components = useMemo(
    () => ({
      pre({ children }: ComponentPropsWithoutRef<"pre">) {
        const only = Children.only(children);
        if (isValidElement<{ className?: string; children?: ReactNode }>(only)) {
          return (
            <CodeBlock className={only.props.className}>
              {only.props.children}
            </CodeBlock>
          );
        }
        return <pre>{children}</pre>;
      },
      table({ children, ...rest }: ComponentPropsWithoutRef<"table">) {
        return (
          <div className="table-scroll">
            <table {...rest}>{children}</table>
          </div>
        );
      },
      a({ href, children, ...rest }: ComponentPropsWithoutRef<"a">) {
        const external = href ? isExternalUrl(href) : false;
        const relativeDoc = !!href && !external && isMarkdownPath(href.split("#")[0].split("?")[0]);
        // A default same-window navigation would unload the in-memory draft.
        if (preview && !external && !relativeDoc && !href?.startsWith("#")) {
          return <span>{children}</span>;
        }
        const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
          if (!href) return;
          if (href.startsWith("#")) {
            e.preventDefault();
            const targetId = decodeURIComponent(href.slice(1));
            const el = document.getElementById(targetId);
            el?.scrollIntoView({ behavior: "smooth", block: "start" });
            return;
          }
          if (relativeDoc) {
            e.preventDefault();
            onOpenRelativeDoc(href);
          }
        };

        return (
          <a
            href={href}
            onClick={handleClick}
            target={external ? "_blank" : undefined}
            rel={external ? "noopener noreferrer" : undefined}
            {...rest}
          >
            {children}
          </a>
        );
      },
      img({ src, alt }: ComponentPropsWithoutRef<"img">) {
        return (
          <ResolvedImage
            src={src}
            alt={alt}
            baseFile={doc.path}
            isVirtual={doc.isVirtual}
            onZoom={(url, imgAlt) => setLightbox({ url, alt: imgAlt })}
          />
        );
      },
    }),
    [doc.path, doc.isVirtual, preview, onOpenRelativeDoc]
  );

  return (
    <div className={`reader-sheet measure-${measure}`}>
      <div className="doc-meta-strip">
        <span className="meta-item">{stats.totalUnits.toLocaleString()} 字</span>
        <span className="meta-sep">·</span>
        <span className="meta-item">约 {stats.readMinutes} 分钟阅读</span>
        <span className="meta-sep">·</span>
        <span className="meta-item">{formatFileSize(doc.size)}</span>
        {modifiedLabel && !doc.isVirtual && (
          <>
            <span className="meta-sep">·</span>
            <span className="meta-item">更新于 {modifiedLabel}</span>
          </>
        )}
      </div>

      <article ref={articleRef} className="markdown-prose" key={doc.path}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[
            rehypeSlug,
            [rehypeHighlight, { detect: true, languages }],
          ]}
          components={components}
        >
          {doc.content}
        </ReactMarkdown>
      </article>

      <footer className="doc-end-ornament" aria-hidden="true">
        <span className="ornament-line" />
        <span className="ornament-mark">❖</span>
        <span className="ornament-line" />
      </footer>

      {lightbox && (
        <div
          className="lightbox-backdrop"
          onClick={() => setLightbox(null)}
          role="dialog"
          aria-modal="true"
          aria-label="图片预览"
        >
          <button
            type="button"
            className="lightbox-close"
            onClick={() => setLightbox(null)}
            aria-label="关闭预览"
          >
            <X size={20} />
          </button>
          <img
            src={lightbox.url}
            alt={lightbox.alt}
            className="lightbox-img"
            onClick={(e) => e.stopPropagation()}
          />
          {lightbox.alt && <div className="lightbox-caption">{lightbox.alt}</div>}
        </div>
      )}
    </div>
  );
}
