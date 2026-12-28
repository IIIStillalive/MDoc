export interface ReadingStats {
  totalUnits: number;
  chineseChars: number;
  latinWords: number;
  readMinutes: number;
}

export function computeReadingStats(markdown: string): ReadingStats {
  // Strip fenced code blocks and markdown syntax lightly for readable counts
  const stripped = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_~|[\]()-]/g, " ");

  const chineseMatches = stripped.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g);
  const chineseChars = chineseMatches ? chineseMatches.length : 0;

  const withoutChinese = stripped.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, " ");
  const latinWords = withoutChinese
    .trim()
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9]/.test(w)).length;

  const totalUnits = chineseChars + latinWords;
  // ~350 Chinese chars/min or ~220 English words/min
  const readMinutes = Math.max(
    1,
    Math.ceil(chineseChars / 350 + latinWords / 220)
  );

  return { totalUnits, chineseChars, latinWords, readMinutes };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatModifiedDate(ms?: number | null): string {
  if (!ms) return "";
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function isMarkdownPath(path: string): boolean {
  const lower = path.toLowerCase();
  return (
    lower.endsWith(".md") ||
    lower.endsWith(".markdown") ||
    lower.endsWith(".mdx") ||
    lower.endsWith(".mkd") ||
    lower.endsWith(".txt")
  );
}

export function isExternalUrl(href: string): boolean {
  return /^(https?:|mailto:|tel:)/i.test(href);
}
