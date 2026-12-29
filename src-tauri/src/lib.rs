use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const MAX_TEXT_BYTES: u64 = 10 * 1024 * 1024; // 10 MB
const MAX_IMAGE_BYTES: u64 = 10 * 1024 * 1024; // 10 MB
const MAX_SCAN_DEPTH: usize = 8;
const MAX_SCAN_FILES: usize = 2000;

const IGNORED_DIRS: &[&str] = &[
    "node_modules",
    "target",
    "dist",
    "build",
    "__pycache__",
    ".git",
    ".svn",
    ".hg",
    ".vscode",
    ".idea",
];

const MARKDOWN_EXTS: &[&str] = &["md", "markdown", "mdx", "mkd", "txt"];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownDocument {
    pub path: String,
    pub name: String,
    pub content: String,
    pub size: u64,
    pub modified_ms: Option<u64>,
    pub revision: String,
    pub editable: bool,
    pub content_hash: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileTreeNode {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub children: Vec<FileTreeNode>,
    pub file_count: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PathInfo {
    pub path: String,
    pub exists: bool,
    pub is_dir: bool,
    pub is_file: bool,
}

fn is_markdown_file(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| {
            let lower = ext.to_ascii_lowercase();
            MARKDOWN_EXTS.contains(&lower.as_str())
        })
        .unwrap_or(false)
}

fn should_skip_dir(name: &str) -> bool {
    name.starts_with('.') || IGNORED_DIRS.contains(&name.to_ascii_lowercase().as_str())
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(h), Some(l)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push((h << 4) | l);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn scan_dir_recursive(path: &Path, depth: usize, counter: &mut usize) -> Option<FileTreeNode> {
    if depth > MAX_SCAN_DEPTH || *counter >= MAX_SCAN_FILES {
        return None;
    }

    let entries = fs::read_dir(path).ok()?;
    let mut dirs: Vec<FileTreeNode> = Vec::new();
    let mut files: Vec<FileTreeNode> = Vec::new();

    for entry in entries.flatten() {
        if *counter >= MAX_SCAN_FILES {
            break;
        }
        let entry_path = entry.path();
        let file_name = entry.file_name().to_string_lossy().into_owned();
        let metadata = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };

        if metadata.is_dir() {
            if should_skip_dir(&file_name) {
                continue;
            }
            if let Some(child_dir) = scan_dir_recursive(&entry_path, depth + 1, counter) {
                if child_dir.file_count > 0 {
                    dirs.push(child_dir);
                }
            }
        } else if metadata.is_file() && is_markdown_file(&entry_path) {
            *counter += 1;
            files.push(FileTreeNode {
                name: file_name,
                path: entry_path.to_string_lossy().into_owned(),
                is_dir: false,
                children: Vec::new(),
                file_count: 1,
            });
        }
    }

    dirs.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    files.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

    let mut children = dirs;
    children.extend(files);
    let file_count: usize = children.iter().map(|c| c.file_count).sum();

    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.to_string_lossy().into_owned());

    Some(FileTreeNode {
        name,
        path: path.to_string_lossy().into_owned(),
        is_dir: true,
        children,
        file_count,
    })
}

// Preserve sub-millisecond precision across the JavaScript boundary.
fn revision(metadata: &fs::Metadata) -> String {
    format!(
        "{}:{:?}:{:?}",
        metadata.len(),
        metadata.modified().ok(),
        metadata.created().ok()
    )
}

#[tauri::command]
async fn refresh_markdown_file(
    path: String,
    previous: String,
    verify_hash: Option<String>,
) -> Result<Option<MarkdownDocument>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let metadata = fs::metadata(&path).map_err(|e| e.to_string())?;
        if !metadata.is_file() || metadata.len() > MAX_TEXT_BYTES {
            return Err("文件暂不可读".to_string());
        }
        let current = revision(&metadata);
        if current == previous && verify_hash.is_none() {
            return Ok(None);
        }

        // Let truncate/write and rename sequences settle before reading.
        std::thread::sleep(std::time::Duration::from_millis(180));
        if revision(&fs::metadata(&path).map_err(|e| e.to_string())?) != current {
            return Ok(None);
        }
        let doc = read_markdown_file(path)?;
        let after = fs::metadata(&doc.path).map_err(|e| e.to_string())?;
        if doc.revision != current || revision(&after) != current {
            return Ok(None);
        }
        if current == previous && verify_hash.as_ref() == Some(&doc.content_hash) {
            return Ok(None);
        }
        Ok(Some(doc))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn read_markdown_file(path: String) -> Result<MarkdownDocument, String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("文件不存在：{}", path));
    }
    let metadata = fs::metadata(&target).map_err(|e| format!("无法读取文件信息：{}", e))?;
    if !metadata.is_file() {
        return Err("目标路径不是文件".to_string());
    }
    if metadata.len() > MAX_TEXT_BYTES {
        return Err(format!(
            "文件过大（{:.1} MB），当前版本支持最大 10 MB 文本文件",
            metadata.len() as f64 / (1024.0 * 1024.0)
        ));
    }

    let mut editable = is_markdown_file(&target);
    let content = match fs::read_to_string(&target) {
        Ok(text) => text,
        Err(_) => {
            editable = false;
            let bytes = fs::read(&target).map_err(|e| format!("读取文件失败：{}", e))?;
            String::from_utf8_lossy(&bytes).into_owned()
        }
    };

    let name = target
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.clone());

    let modified_ms = metadata
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64);

    // Only compare fingerprints within the same running build.
    let mut hasher = DefaultHasher::new();
    content.hash(&mut hasher);
    Ok(MarkdownDocument {
        editable: editable && !content.contains('\0'),
        content_hash: hasher.finish().to_string(),
        path: target.to_string_lossy().into_owned(),
        name,
        content,
        size: metadata.len(),
        modified_ms,
        revision: revision(&metadata),
    })
}

#[tauri::command]
async fn save_markdown_file(path: String, original: String, draft: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || save(Path::new(&path), &original, &draft))
        .await
        .map_err(|e| e.to_string())?
}

fn save(target: &Path, original: &str, draft: &str) -> Result<String, String> {
    use std::io::{Read, Write};
    use std::sync::atomic::{AtomicU64, Ordering};
    static NEXT: AtomicU64 = AtomicU64::new(0);
    if !is_markdown_file(target) || draft.contains('\0') || original.contains('\0') {
        return Err("仅支持 UTF-8 文本文档".into());
    }
    let body = draft.replace("\r\n", "\n").replace('\r', "\n");
    let newline = match original.find(['\r', '\n']) {
        Some(i) if original[i..].starts_with("\r\n") => "\r\n",
        Some(i) if original[i..].starts_with('\r') => "\r",
        _ => "\n",
    };
    let bom = if original.starts_with('\u{feff}') {
        "\u{feff}"
    } else {
        ""
    };
    let output = format!("{bom}{}", body.replace('\n', newline));
    if output.len() as u64 > MAX_TEXT_BYTES {
        return Err("保存失败，文件超过 10 MB".into());
    }
    let conflict = "原文件已修改、删除或不可写。草稿已保留，请复制草稿后重新打开文件。";
    let meta = fs::symlink_metadata(target).map_err(|_| conflict)?;
    if !meta.is_file() || meta.permissions().readonly() || meta.len() != original.len() as u64 {
        return Err(conflict.into());
    }
    let temp = target.with_file_name(format!(
        ".mdoc-{}-{}.tmp",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    let mut file = fs::File::create_new(&temp).map_err(|e| format!("无法创建临时文件：{e}"))?;
    let temp_path = &temp;
    let result = (move || -> Result<String, String> {
        file.write_all(output.as_bytes())
            .and_then(|_| file.sync_all())
            .map_err(|e| e.to_string())?;
        drop(file);
        // Deny concurrent in-place writes while checking, but allow Windows rename.
        let mut options = fs::OpenOptions::new();
        options.read(true);
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            options.share_mode(1 | 4); // FILE_SHARE_READ | FILE_SHARE_DELETE
        }
        let guard = options.open(target).map_err(|_| conflict)?;
        let mut current = Vec::new();
        (&guard)
            .take(MAX_TEXT_BYTES + 1)
            .read_to_end(&mut current)
            .map_err(|_| conflict)?;
        let latest = fs::symlink_metadata(target).map_err(|_| conflict)?;
        if current != original.as_bytes()
            || !latest.is_file()
            || revision(&latest) != revision(&guard.metadata().map_err(|_| conflict)?)
        {
            return Err(conflict.into());
        }
        fs::rename(temp_path, target).map_err(|e| format!("保存失败：{e}"))?;
        Ok(output)
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}

#[tauri::command]
fn scan_markdown_folder(path: String) -> Result<FileTreeNode, String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("文件夹不存在：{}", path));
    }
    if !target.is_dir() {
        return Err("目标路径不是文件夹".to_string());
    }
    let mut counter = 0usize;
    scan_dir_recursive(&target, 0, &mut counter)
        .ok_or_else(|| "无法读取该文件夹内容".to_string())
}

#[tauri::command]
fn inspect_path(path: String) -> PathInfo {
    let target = Path::new(&path);
    let exists = target.exists();
    let is_dir = exists && target.is_dir();
    let is_file = exists && target.is_file();
    PathInfo {
        path,
        exists,
        is_dir,
        is_file,
    }
}

#[tauri::command]
fn resolve_relative_path(base_file: String, target: String) -> Result<String, String> {
    let clean = target
        .split('#')
        .next()
        .unwrap_or("")
        .split('?')
        .next()
        .unwrap_or("");
    if clean.is_empty() {
        return Err("空路径".to_string());
    }
    let decoded = percent_decode(clean);
    let target_path = Path::new(&decoded);
    let resolved = if target_path.is_absolute() {
        target_path.to_path_buf()
    } else {
        let base_dir = Path::new(&base_file)
            .parent()
            .ok_or_else(|| "无法解析当前文件所在目录".to_string())?;
        base_dir.join(target_path)
    };

    let canonical = fs::canonicalize(&resolved).unwrap_or(resolved);
    // Strip Windows verbatim prefix (\\?\) so paths stay readable in UI
    let normalized = canonical.to_string_lossy().into_owned();
    let trimmed = normalized
        .strip_prefix(r"\\?\")
        .unwrap_or(&normalized)
        .to_string();
    Ok(trimmed)
}

#[tauri::command]
fn read_image_data_url(path: String) -> Result<String, String> {
    let target = PathBuf::from(&path);
    if !target.exists() || !target.is_file() {
        return Err("图片文件不存在".to_string());
    }
    let ext = target
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();

    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "avif" => "image/avif",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        _ => return Err("不支持的图片格式".to_string()),
    };

    let metadata = fs::metadata(&target).map_err(|e| format!("读取图片信息失败：{}", e))?;
    if metadata.len() > MAX_IMAGE_BYTES {
        return Err("图片超过 10 MB 限制".to_string());
    }

    let bytes = fs::read(&target).map_err(|e| format!("读取图片失败：{}", e))?;
    let encoded = STANDARD.encode(bytes);
    Ok(format!("data:{};base64,{}", mime, encoded))
}

#[tauri::command]
fn get_launch_file() -> Option<String> {
    std::env::args().nth(1).and_then(|arg| {
        let p = Path::new(&arg);
        if p.exists() {
            Some(arg)
        } else {
            None
        }
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            read_markdown_file,
            save_markdown_file,
            refresh_markdown_file,
            scan_markdown_folder,
            inspect_path,
            resolve_relative_path,
            read_image_data_url,
            get_launch_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MDoc application");
}
