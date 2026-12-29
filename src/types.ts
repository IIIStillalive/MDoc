export interface MarkdownDocument {
  path: string;
  name: string;
  content: string;
  size: number;
  revision?: string;
  editable?: boolean;
  contentHash?: string;
  modifiedMs?: number | null;
  isVirtual?: boolean;
}

export interface FileTreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children: FileTreeNode[];
  fileCount: number;
}

export interface PathInfo {
  path: string;
  exists: boolean;
  isDir: boolean;
  isFile: boolean;
}

export interface TocItem {
  id: string;
  text: string;
  level: number;
}

export type ThemeMode = "light" | "dark";
export type FontFamilyMode = "serif" | "sans";
export type MeasureWidth = "narrow" | "medium" | "wide" | "full";

export interface ReaderSettings {
  theme: ThemeMode;
  fontFamily: FontFamilyMode;
  fontSize: number; // 14 - 22 px
  measure: MeasureWidth;
  showSidebar: boolean;
  showToc: boolean;
}

export interface RecentFileEntry {
  path: string;
  name: string;
  openedAt: number;
}
