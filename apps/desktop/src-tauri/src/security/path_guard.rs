use crate::error::{StudioError, StudioResult};
use std::fs::{self, File};
use std::io::Write;
use std::path::{Component, Path, PathBuf};

/// Validates a portable relative POSIX path and resolves it strictly inside `root`.
/// Rejects NUL bytes, Windows drive prefixes, UNC paths, absolute roots, `..` traversal,
/// and symlinks escaping `root`.
pub fn resolve_safe_relative_path(root: &Path, relative: &str) -> StudioResult<PathBuf> {
    if relative.is_empty() {
        return Err(StudioError::PathViolation(
            "Relative path cannot be empty.".into(),
        ));
    }
    if relative.contains('\0') {
        return Err(StudioError::PathViolation(
            "Path contains illegal NUL byte.".into(),
        ));
    }
    if relative.starts_with('/')
        || relative.starts_with('\\')
        || relative.starts_with("\\\\")
        || has_windows_drive_prefix(relative)
    {
        return Err(StudioError::PathViolation(format!(
            "Absolute or UNC path is not allowed: {relative}"
        )));
    }

    let normalized = relative.replace('\\', "/");
    let rel_path = Path::new(&normalized);

    let mut clean_rel = PathBuf::new();
    for component in rel_path.components() {
        match component {
            Component::Normal(part) => clean_rel.push(part),
            Component::CurDir => {}
            Component::ParentDir => {
                return Err(StudioError::PathViolation(format!(
                    "Parent directory traversal ('..') is forbidden: {relative}"
                )));
            }
            Component::RootDir | Component::Prefix(_) => {
                return Err(StudioError::PathViolation(format!(
                    "Rooted or prefixed path is forbidden: {relative}"
                )));
            }
        }
    }

    if clean_rel.as_os_str().is_empty() {
        return Err(StudioError::PathViolation(
            "Resolved relative path is empty.".into(),
        ));
    }

    let canonical_root = fs::canonicalize(root).map_err(|e| {
        StudioError::PathViolation(format!("Unable to canonicalize root directory: {e}"))
    })?;
    let candidate = canonical_root.join(&clean_rel);

    // Verify existing ancestor (or target itself) stays within canonical_root (blocks symlink escape).
    let mut probe = candidate.as_path();
    while !probe.exists() {
        match probe.parent() {
            Some(parent) => probe = parent,
            None => {
                return Err(StudioError::PathViolation(
                    "Target path has no valid ancestor inside root.".into(),
                ));
            }
        }
    }

    let canonical_ancestor = fs::canonicalize(probe).map_err(|e| {
        StudioError::PathViolation(format!("Unable to canonicalize path ancestor: {e}"))
    })?;

    if !canonical_ancestor.starts_with(&canonical_root) {
        return Err(StudioError::PathViolation(format!(
            "Path escapes project root boundary: {relative}"
        )));
    }

    Ok(candidate)
}

fn has_windows_drive_prefix(path: &str) -> bool {
    let bytes = path.as_bytes();
    bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':'
}

/// Converts a human project name into a filesystem-safe directory slug.
pub fn slugify_project_name(name: &str) -> StudioResult<String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(StudioError::Validation(
            "Project name cannot be empty.".into(),
        ));
    }

    let mut slug = String::with_capacity(trimmed.len());
    let mut prev_dash = false;
    for ch in trimmed.chars() {
        if ch.is_ascii_alphanumeric() {
            slug.push(ch);
            prev_dash = false;
        } else if (ch == ' ' || ch == '-' || ch == '_') && !prev_dash && !slug.is_empty() {
            slug.push('-');
            prev_dash = true;
        }
    }

    let slug = slug.trim_end_matches('-').to_string();
    if slug.is_empty() {
        return Err(StudioError::Validation(
            "Project name must contain at least one ASCII letter or digit.".into(),
        ));
    }

    // Reject reserved Windows device names (CON, PRN, AUX, NUL, COM1..9, LPT1..9)
    let upper = slug.to_ascii_uppercase();
    let reserved = [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7",
        "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ];
    if reserved.contains(&upper.as_str()) {
        return Err(StudioError::Validation(format!(
            "Project name '{slug}' is a reserved Windows filename."
        )));
    }

    Ok(slug)
}

/// Writes UTF-8 content atomically (write to sibling `.tmp` -> flush/sync -> replace target).
pub fn atomic_write_string(target: &Path, content: &str) -> StudioResult<()> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }
    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| StudioError::Io("Invalid target file name.".into()))?;
    let tmp_path = target.with_file_name(format!(".{file_name}.{}.tmp", uuid::Uuid::now_v7()));

    {
        let mut file = File::create(&tmp_path)?;
        file.write_all(content.as_bytes())?;
        file.sync_all()?;
    }

    // On Windows, fs::rename fails if destination exists; remove or replace cleanly.
    if target.exists() {
        fs::remove_file(target)?;
    }
    fs::rename(&tmp_path, target)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn allows_valid_nested_relative_paths() {
        let dir = tempdir().unwrap();
        let resolved = resolve_safe_relative_path(dir.path(), "firmware/src/main.cpp").unwrap();
        assert!(resolved.ends_with(Path::new("firmware").join("src").join("main.cpp")));
    }

    #[test]
    fn rejects_traversal_absolute_and_unc_paths() {
        let dir = tempdir().unwrap();
        assert!(resolve_safe_relative_path(dir.path(), "../outside.txt").is_err());
        assert!(resolve_safe_relative_path(dir.path(), "firmware/../../secret.txt").is_err());
        assert!(resolve_safe_relative_path(dir.path(), "C:\\Windows\\System32\\cmd.exe").is_err());
        assert!(resolve_safe_relative_path(dir.path(), "C:/temp/a.txt").is_err());
        assert!(resolve_safe_relative_path(dir.path(), "\\\\server\\share\\file").is_err());
        assert!(resolve_safe_relative_path(dir.path(), "/etc/passwd").is_err());
        assert!(resolve_safe_relative_path(dir.path(), "good\0bad.txt").is_err());
    }

    #[test]
    fn slugifies_and_rejects_reserved_windows_names() {
        assert_eq!(slugify_project_name("Arduino Uno Blink!").unwrap(), "Arduino-Uno-Blink");
        assert!(slugify_project_name("   ").is_err());
        assert!(slugify_project_name("CON").is_err());
        assert!(slugify_project_name("nul").is_err());
    }

    #[test]
    fn atomic_write_creates_and_replaces_file_cleanly() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("project.json");
        atomic_write_string(&path, "{\"v\":1}").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "{\"v\":1}");

        atomic_write_string(&path, "{\"v\":2}").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "{\"v\":2}");
    }
}
