import type { FileTreeNode, MarkdownDocument, PathInfo } from "../types";

const MARKDOWN_FILTERS = [
  {
    name: "Markdown 文档",
    extensions: ["md", "markdown", "mdx", "mkd", "txt"],
  },
  {
    name: "所有文件",
    extensions: ["*"],
  },
];

export function isTauriEnv(): boolean {
  return (
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window || "__TAURI__" in window)
  );
}

async function invokeTauri<T>(
  cmd: string,
  args?: Record<string, unknown>
): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

export async function openFileDialog(): Promise<string | null> {
  if (!isTauriEnv()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    multiple: false,
    directory: false,
    title: "打开 Markdown 文件",
    filters: MARKDOWN_FILTERS,
  });
  return typeof selected === "string" ? selected : null;
}

export async function openFolderDialog(): Promise<string | null> {
  if (!isTauriEnv()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    multiple: false,
    directory: true,
    title: "打开文档文件夹",
  });
  return typeof selected === "string" ? selected : null;
}

export async function readMarkdownFile(path: string): Promise<MarkdownDocument> {
  return invokeTauri<MarkdownDocument>("read_markdown_file", { path });
}

export function saveMarkdownFile(doc: MarkdownDocument, draft: string) {
  return invokeTauri<string>("save_markdown_file", {
    path: doc.path, original: doc.content, draft,
  });
}

export function refreshMarkdownFile(path: string, previous: string, verifyHash?: string) {
  return invokeTauri<MarkdownDocument | null>("refresh_markdown_file", {
    path, previous, verifyHash,
  });
}

export async function scanMarkdownFolder(path: string): Promise<FileTreeNode> {
  return invokeTauri<FileTreeNode>("scan_markdown_folder", { path });
}

export async function inspectPath(path: string): Promise<PathInfo> {
  return invokeTauri<PathInfo>("inspect_path", { path });
}

export async function resolveRelativePath(
  baseFile: string,
  target: string
): Promise<string> {
  return invokeTauri<string>("resolve_relative_path", { baseFile, target });
}

export async function readImageDataUrl(path: string): Promise<string> {
  return invokeTauri<string>("read_image_data_url", { path });
}

export async function getLaunchFile(): Promise<string | null> {
  if (!isTauriEnv()) return null;
  return invokeTauri<string | null>("get_launch_file");
}

export interface DragDropHandlers {
  onEnter: () => void;
  onLeave: () => void;
  onDrop: (paths: string[]) => void;
}

export async function subscribeNativeDragDrop(
  handlers: DragDropHandlers
): Promise<() => void> {
  if (!isTauriEnv()) return () => {};
  const { getCurrentWebview } = await import("@tauri-apps/api/webview");
  const unlisten = await getCurrentWebview().onDragDropEvent((event) => {
    const payload = event.payload;
    if (payload.type === "enter" || payload.type === "over") {
      handlers.onEnter();
    } else if (payload.type === "leave") {
      handlers.onLeave();
    } else if (payload.type === "drop") {
      handlers.onLeave();
      if (payload.paths && payload.paths.length > 0) {
        handlers.onDrop(payload.paths);
      }
    }
  });
  return unlisten;
}
