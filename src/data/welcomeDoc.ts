import type { MarkdownDocument } from "../types";

export const SAMPLE_DOC_PATH = "mdoc://welcome";

const SAMPLE_CONTENT = `# 静心阅读，回归文字本真

欢迎使用 **MDoc**——一款专为长文阅读而设计的轻量级 Markdown 桌面阅读器。没有冗余的工具栏与视觉噪点，只留温润纸感、匀称排印与恰到好处的留白。

> “好的阅读工具应当像一张上好的棉纸：当你沉浸其中时，你只会看见文字本身。”

---

## 核心特性

- [x] **极简纸感主题**：内置「温润纸本」亮色与「夜读宣墨」暗色两种低对比护眼配色
- [x] **舒适排印系统**：支持衬线书卷 / 现代无衬线切换、无级字号（14–22px）与四档版心宽度
- [x] **原生文件与目录树**：直接打开单个文件或整个文件夹，支持关键词过滤与嵌套折叠
- [x] **拖拽即读**：将本地 \`.md\` 文件或文件夹直接拖入窗口即可瞬间打开
- [x] **动态大纲目录（TOC）**：自动提取标题层级并随滚动高亮当前章节
- [x] **GFM 完整渲染**：表格、任务列表、删除线、引用块与语法高亮代码块

## 排印与代码块示例

无论是技术笔记还是随笔札记，代码与正文都拥有一致的暖调视觉节奏。点击代码块右上角即可一键复制。

\`\`\`rust
use std::path::Path;

/// 轻量扫描本地 Markdown 文件
pub fn is_markdown(path: &Path) -> bool {
    matches!(
        path.extension().and_then(|e| e.to_str()),
        Some("md" | "markdown" | "mdx" | "mkd")
    )
}
\`\`\`

也可以轻松浏览前端片段：

\`\`\`typescript
interface ReaderPreferences {
  theme: "light" | "dark";
  fontFamily: "serif" | "sans";
  fontSize: number;
  measure: "narrow" | "medium" | "wide" | "full";
}

export const defaultPrefs: ReaderPreferences = {
  theme: "light",
  fontFamily: "serif",
  fontSize: 16.5,
  measure: "medium",
};
\`\`\`

## 常用快捷键

| 快捷键 | 功能说明 |
| :--- | :--- |
| \`Ctrl + O\` | 打开本地 Markdown 文件 |
| \`Ctrl + Shift + O\` | 打开文档文件夹 |
| \`Ctrl + B\` | 展开 / 收起左侧文件树 |
| \`Ctrl + Alt + O\` | 展开 / 收起右侧大纲目录 |
| \`Ctrl + \\\` | 切换沉浸禅读模式（隐藏两侧栏） |
| \`Ctrl + Shift + D\` | 切换亮色纸本 / 暗色宣墨主题 |
| \`Ctrl + +\` / \`Ctrl + -\` | 增大 / 减小正文字号 |

## 关于本地图片与相对链接

当你打开本地文件夹中的文档时：

1. 文档内的**相对路径图片**（如 \`./assets/diagram.png\`）会自动安全加载，点击图片可放大预览。
2. 指向其他文档的**相对链接**（如 \`./guide.md\`）会直接在 MDoc 内部平滑跳转，无需离开当前阅读流。
3. 外部网址（例如 \`https://github.com\`）会交给系统默认浏览器安全打开。

---

*提示：点击左上角的「打开文件」或「打开文件夹」，或者直接将一个 Markdown 文件拖到窗口任意位置，即刻开始阅读。*
`;

export const WELCOME_SAMPLE_DOC: MarkdownDocument = {
  path: SAMPLE_DOC_PATH,
  name: "欢迎使用 MDoc.md",
  content: SAMPLE_CONTENT,
  size: new TextEncoder().encode(SAMPLE_CONTENT).byteLength,
  modifiedMs: Date.now(),
  isVirtual: true,
};
