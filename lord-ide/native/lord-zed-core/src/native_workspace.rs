use lord_editor_core::EditorBuffer;
use std::fs;
use std::path::{Component, Path, PathBuf};

const IGNORED_DIRS: &[&str] = &[
    ".git",
    ".next",
    ".turbo",
    "dist",
    "extracted",
    "graphify-out",
    "node_modules",
    "obsidian-vault",
    "target",
    "ZCode-main-extracted",
];
const MAX_TREE_ENTRIES: usize = 20_000;

#[derive(Clone, Debug)]
pub struct WorkspaceEntry {
    pub relative_path: String,
    pub name: String,
    pub depth: usize,
    pub is_directory: bool,
}

pub fn canonical_root(path: &Path) -> Result<PathBuf, String> {
    let root = path
        .canonicalize()
        .map_err(|error| format!("Cannot open workspace {}: {error}", path.display()))?;
    if !root.is_dir() {
        return Err(format!("Workspace is not a directory: {}", root.display()));
    }
    Ok(root)
}

pub fn list_workspace(root: &Path) -> Result<Vec<WorkspaceEntry>, String> {
    let mut entries = Vec::new();
    walk(root, root, 0, &mut entries)?;
    Ok(entries)
}

pub fn read_buffer(root: &Path, relative_path: &str) -> Result<EditorBuffer, String> {
    let path = resolve_file(root, relative_path, false)?;
    let bytes =
        fs::read(&path).map_err(|error| format!("Cannot read {}: {error}", path.display()))?;
    EditorBuffer::from_bytes(&bytes)
        .map_err(|error| format!("Cannot decode {}: {error}", path.display()))
}

pub fn save_buffer(root: &Path, relative_path: &str, buffer: &EditorBuffer) -> Result<(), String> {
    let path = resolve_file(root, relative_path, true)?;
    let bytes = buffer.to_bytes()?;
    fs::write(&path, bytes).map_err(|error| format!("Cannot save {}: {error}", path.display()))
}

fn walk(
    root: &Path,
    directory: &Path,
    depth: usize,
    entries: &mut Vec<WorkspaceEntry>,
) -> Result<(), String> {
    if depth > 12 || entries.len() >= MAX_TREE_ENTRIES {
        return Ok(());
    }
    let mut children = fs::read_dir(directory)
        .map_err(|error| format!("Cannot list {}: {error}", directory.display()))?
        .filter_map(Result::ok)
        .collect::<Vec<_>>();
    children.sort_by_key(|entry| entry.file_name().to_string_lossy().to_ascii_lowercase());
    for child in children {
        if entries.len() >= MAX_TREE_ENTRIES {
            break;
        }
        let name = child.file_name().to_string_lossy().to_string();
        let file_type = child
            .file_type()
            .map_err(|error| format!("Cannot inspect {}: {error}", child.path().display()))?;
        if file_type.is_symlink() || (file_type.is_dir() && IGNORED_DIRS.contains(&name.as_str())) {
            continue;
        }
        let path = child.path();
        let relative_path = path
            .strip_prefix(root)
            .map_err(|_| "Workspace entry escaped its root".to_owned())?
            .to_string_lossy()
            .replace('\\', "/");
        let is_directory = file_type.is_dir();
        entries.push(WorkspaceEntry {
            relative_path,
            name,
            depth,
            is_directory,
        });
        if is_directory {
            walk(root, &path, depth + 1, entries)?;
        }
    }
    Ok(())
}

fn resolve_file(root: &Path, relative_path: &str, allow_new: bool) -> Result<PathBuf, String> {
    let relative = Path::new(relative_path);
    if relative.as_os_str().is_empty()
        || relative.is_absolute()
        || relative.components().any(|component| {
            matches!(
                component,
                Component::ParentDir | Component::RootDir | Component::Prefix(_)
            )
        })
    {
        return Err("File path must be relative to the workspace root".into());
    }
    let candidate = root.join(relative);
    let resolved = if candidate.exists() {
        candidate
            .canonicalize()
            .map_err(|error| format!("Cannot resolve {}: {error}", candidate.display()))?
    } else if allow_new {
        let parent = candidate
            .parent()
            .ok_or_else(|| "New file has no parent directory".to_owned())?
            .canonicalize()
            .map_err(|error| format!("Cannot resolve parent directory: {error}"))?;
        if !parent.starts_with(root) {
            return Err("File path must remain inside the workspace".into());
        }
        parent.join(
            candidate
                .file_name()
                .ok_or_else(|| "File name is empty".to_owned())?,
        )
    } else {
        return Err(format!("File does not exist: {relative_path}"));
    };
    if !resolved.starts_with(root) {
        return Err("File path must remain inside the workspace".into());
    }
    Ok(resolved)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_workspace() -> PathBuf {
        let id = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path = std::env::temp_dir().join(format!("lord-native-workspace-{id}"));
        fs::create_dir_all(&path).unwrap();
        path
    }

    #[test]
    fn workspace_reads_and_writes_files_but_rejects_parent_traversal() {
        let root = temp_workspace();
        fs::write(root.join("note.txt"), b"first\r\nsecond").unwrap();
        let root = canonical_root(&root).unwrap();
        let mut buffer = read_buffer(&root, "note.txt").unwrap();
        assert_eq!(buffer.line_count(), 2);
        assert!(read_buffer(&root, "../outside.txt").is_err());
        save_buffer(&root, "note.txt", &buffer).unwrap();
        assert_eq!(fs::read(root.join("note.txt")).unwrap(), b"first\r\nsecond");
        buffer.mark_saved();
        fs::remove_dir_all(root).unwrap();
    }
}
