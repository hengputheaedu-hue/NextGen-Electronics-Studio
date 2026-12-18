use crate::error::{StudioError, StudioResult};
use crate::security::path_guard::{atomic_write_string, resolve_safe_relative_path};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const DETECT_TIMEOUT_SECS: u64 = 15;
const COMPILE_TIMEOUT_SECS: u64 = 120;
const MAX_CAPTURE_BYTES: usize = 4 * 1024 * 1024;
const ALLOWED_SOURCE_EXTENSIONS: [&str; 4] = ["h", "hpp", "cpp", "c"];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolchainStatus {
    pub found: bool,
    pub binary_path: Option<String>,
    pub version: Option<String>,
    pub avr_core_installed: bool,
    pub installed_cores: Vec<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FirmwareFileEntry {
    pub relative_path: String,
    pub name: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CompilerDiagnostic {
    pub file: Option<String>,
    pub line: Option<u32>,
    pub column: Option<u32>,
    pub severity: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompileRequest {
    pub project_root: String,
    pub fqbn: String,
    pub entry_file: String,
    pub build_flags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompileResult {
    pub success: bool,
    pub exit_code: i32,
    pub hex_path: Option<String>,
    pub elf_path: Option<String>,
    pub stdout: String,
    pub stderr: String,
    pub diagnostics: Vec<CompilerDiagnostic>,
    pub flash_bytes: Option<u64>,
    pub ram_bytes: Option<u64>,
    pub duration_ms: u64,
}

struct CommandOutput {
    exit_code: i32,
    stdout: String,
    stderr: String,
    timed_out: bool,
}

fn configure_no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    {
        let _ = cmd;
    }
}

fn read_bounded<R: Read>(mut reader: R, limit: usize) -> Vec<u8> {
    let mut buf = Vec::new();
    let mut chunk = [0u8; 8192];
    loop {
        match reader.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => {
                let remaining = limit.saturating_sub(buf.len());
                if remaining > 0 {
                    let to_copy = n.min(remaining);
                    buf.extend_from_slice(&chunk[..to_copy]);
                }
            }
            Err(_) => break,
        }
    }
    buf
}

fn run_command_with_timeout(mut cmd: Command, timeout: Duration) -> StudioResult<CommandOutput> {
    configure_no_window(&mut cmd);
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = cmd
        .spawn()
        .map_err(|e| StudioError::Io(format!("Failed to launch external process: {e}")))?;

    let stdout_handle = child
        .stdout
        .take()
        .map(|out| thread::spawn(move || read_bounded(out, MAX_CAPTURE_BYTES)));
    let stderr_handle = child
        .stderr
        .take()
        .map(|err| thread::spawn(move || read_bounded(err, MAX_CAPTURE_BYTES)));

    let start = Instant::now();
    let mut timed_out = false;
    let mut exit_code = -1;

    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                exit_code = status.code().unwrap_or(-1);
                break;
            }
            Ok(None) => {
                if start.elapsed() >= timeout {
                    timed_out = true;
                    let _ = child.kill();
                    let _ = child.wait();
                    break;
                }
                thread::sleep(Duration::from_millis(25));
            }
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(StudioError::Io(format!(
                    "Failed while monitoring child process: {e}"
                )));
            }
        }
    }

    let stdout_bytes = stdout_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();
    let stderr_bytes = stderr_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();

    Ok(CommandOutput {
        exit_code,
        stdout: String::from_utf8_lossy(&stdout_bytes).into_owned(),
        stderr: String::from_utf8_lossy(&stderr_bytes).into_owned(),
        timed_out,
    })
}

fn strip_windows_verbatim_prefix(path: &Path) -> PathBuf {
    let raw = path.to_string_lossy();
    if let Some(stripped) = raw.strip_prefix("\\\\?\\") {
        PathBuf::from(stripped)
    } else {
        path.to_path_buf()
    }
}

fn collect_arduino_cli_candidates(custom_path: Option<&str>) -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    let mut seen = HashSet::new();

    let mut push_unique = |path: PathBuf| {
        let key = path.to_string_lossy().to_ascii_lowercase();
        if seen.insert(key) {
            candidates.push(path);
        }
    };

    if let Some(custom) = custom_path {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            push_unique(PathBuf::from(trimmed));
        }
    }

    let binary_name = if cfg!(windows) {
        "arduino-cli.exe"
    } else {
        "arduino-cli"
    };

    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let candidate = dir.join(binary_name);
            if candidate.is_file() {
                push_unique(candidate);
            }
        }
    }

    // Also allow bare executable lookup via OS loader if present in PATH
    push_unique(PathBuf::from("arduino-cli"));

    if cfg!(windows) {
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            let base = PathBuf::from(local_app_data);
            push_unique(
                base.join("Microsoft")
                    .join("WinGet")
                    .join("Links")
                    .join("arduino-cli.exe"),
            );
            push_unique(
                base.join("Programs")
                    .join("Arduino CLI")
                    .join("arduino-cli.exe"),
            );
        }
        push_unique(PathBuf::from(r"C:\Program Files\Arduino CLI\arduino-cli.exe"));
    }

    candidates
}

fn probe_cli_version(binary: &Path) -> Option<String> {
    let mut json_cmd = Command::new(binary);
    json_cmd.args(["version", "--format", "json"]);
    if let Ok(out) = run_command_with_timeout(json_cmd, Duration::from_secs(DETECT_TIMEOUT_SECS)) {
        if !out.timed_out && out.exit_code == 0 {
            if let Ok(parsed) = serde_json::from_str::<Value>(&out.stdout) {
                if let Some(version) = parsed
                    .get("VersionString")
                    .or_else(|| parsed.get("versionString"))
                    .or_else(|| parsed.get("version"))
                    .and_then(Value::as_str)
                {
                    let trimmed = version.trim();
                    if !trimmed.is_empty() {
                        return Some(trimmed.to_string());
                    }
                }
            }
            let fallback_line = out
                .stdout
                .lines()
                .map(str::trim)
                .find(|l| !l.is_empty())
                .map(ToString::to_string);
            if fallback_line.is_some() {
                return fallback_line;
            }
        }
    }

    let mut plain_cmd = Command::new(binary);
    plain_cmd.arg("version");
    if let Ok(out) = run_command_with_timeout(plain_cmd, Duration::from_secs(DETECT_TIMEOUT_SECS)) {
        if !out.timed_out && out.exit_code == 0 {
            let line = out
                .stdout
                .lines()
                .map(str::trim)
                .find(|l| !l.is_empty())
                .unwrap_or("unknown");
            return Some(line.to_string());
        }
    }

    None
}

fn parse_installed_cores_json(raw: &str) -> Vec<String> {
    let mut cores = Vec::new();
    let Ok(parsed) = serde_json::from_str::<Value>(raw) else {
        return cores;
    };

    // arduino-cli v1.x returns {"platforms": [{"id": "arduino:avr", ...}]}
    // arduino-cli v0.3x returns [{"id": "arduino:avr", ...}]
    let entries = parsed
        .as_array()
        .or_else(|| parsed.get("platforms").and_then(Value::as_array));

    if let Some(list) = entries {
        for item in list {
            if let Some(id) = item
                .get("id")
                .or_else(|| item.get("ID"))
                .and_then(Value::as_str)
            {
                let trimmed = id.trim();
                if !trimmed.is_empty() && !cores.iter().any(|existing| existing == trimmed) {
                    cores.push(trimmed.to_string());
                }
            }
        }
    }

    cores
}

fn probe_installed_cores(binary: &Path) -> Vec<String> {
    let mut cmd = Command::new(binary);
    cmd.args(["core", "list", "--format", "json"]);
    if let Ok(out) = run_command_with_timeout(cmd, Duration::from_secs(DETECT_TIMEOUT_SECS)) {
        if !out.timed_out && out.exit_code == 0 {
            let cores = parse_installed_cores_json(&out.stdout);
            if !cores.is_empty() {
                return cores;
            }
        }
    }
    Vec::new()
}

fn resolve_arduino_cli_binary(custom_path: Option<&str>) -> Option<(PathBuf, String)> {
    for candidate in collect_arduino_cli_candidates(custom_path) {
        // Skip non-existent explicit paths so we don't spawn unnecessary failing commands.
        let is_bare_name = candidate.components().count() == 1;
        if !is_bare_name && !candidate.is_file() {
            continue;
        }
        if let Some(version) = probe_cli_version(&candidate) {
            return Some((candidate, version));
        }
    }
    None
}

/// Detects an external GPLv3 `arduino-cli` executable (never linked in-process)
/// and inspects its version and installed board cores.
pub fn detect_arduino_cli(custom_path: Option<&str>) -> ToolchainStatus {
    match resolve_arduino_cli_binary(custom_path) {
        Some((binary_path, version)) => {
            let installed_cores = probe_installed_cores(&binary_path);
            let avr_core_installed = installed_cores
                .iter()
                .any(|core| core.eq_ignore_ascii_case("arduino:avr"));

            let message = if avr_core_installed {
                format!("arduino-cli ({version}) detected with arduino:avr core ready.")
            } else {
                format!(
                    "arduino-cli ({version}) detected, but the 'arduino:avr' core is not installed. Run `arduino-cli core install arduino:avr`."
                )
            };

            let display_path = strip_windows_verbatim_prefix(&binary_path)
                .to_string_lossy()
                .into_owned();

            ToolchainStatus {
                found: true,
                binary_path: Some(display_path),
                version: Some(version),
                avr_core_installed,
                installed_cores,
                message,
            }
        }
        None => ToolchainStatus {
            found: false,
            binary_path: None,
            version: None,
            avr_core_installed: false,
            installed_cores: Vec::new(),
            message: "arduino-cli executable was not found in PATH or standard installation directories."
                .into(),
        },
    }
}

/// Validates an Arduino Fully Qualified Board Name matching
/// `^[a-zA-Z0-9_.-]+:[a-zA-Z0-9_.-]+:[a-zA-Z0-9_.-]+$`.
pub fn validate_fqbn(fqbn: &str) -> StudioResult<()> {
    let parts: Vec<&str> = fqbn.split(':').collect();
    if parts.len() != 3 {
        return Err(StudioError::Validation(format!(
            "Invalid FQBN '{fqbn}': expected three colon-separated segments (package:architecture:board)."
        )));
    }

    for part in parts {
        if part.is_empty()
            || !part
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'-'))
        {
            return Err(StudioError::Validation(format!(
                "Invalid FQBN '{fqbn}': segments may only contain ASCII letters, digits, '_', '.', and '-'."
            )));
        }
    }

    Ok(())
}

/// Validates compiler build flags against a strict prefix and character allowlist
/// to prevent argument injection or shell metacharacter smuggling.
pub fn validate_build_flags(flags: &[String]) -> StudioResult<()> {
    const ALLOWED_PREFIXES: [&str; 5] = ["-D", "-O", "-W", "-f", "-std="];

    for flag in flags {
        if flag.is_empty() {
            return Err(StudioError::Validation(
                "Build flag cannot be empty.".into(),
            ));
        }

        let matched_prefix = ALLOWED_PREFIXES
            .iter()
            .find(|prefix| flag.starts_with(*prefix));
        let Some(prefix) = matched_prefix else {
            return Err(StudioError::Validation(format!(
                "Disallowed build flag '{flag}': only -D, -O, -W, -f, and -std= flags are permitted."
            )));
        };

        if flag.len() == prefix.len() {
            return Err(StudioError::Validation(format!(
                "Incomplete build flag '{flag}': missing value after '{prefix}'."
            )));
        }

        if flag.contains("..") {
            return Err(StudioError::Validation(format!(
                "Build flag '{flag}' contains forbidden '..' sequence."
            )));
        }

        let valid_chars = flag
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'=' | b'+' | b'.'));
        if !valid_chars {
            return Err(StudioError::Validation(format!(
                "Build flag '{flag}' contains disallowed characters."
            )));
        }
    }

    Ok(())
}

fn copy_staging_sources(
    src_dir: &Path,
    staging_root: &Path,
    canonical_entry: &Path,
    relative_sub: &Path,
) -> StudioResult<()> {
    if !src_dir.is_dir() {
        return Ok(());
    }

    for entry_res in fs::read_dir(src_dir)? {
        let entry = entry_res?;
        let file_type = entry.file_type()?;
        let path = entry.path();
        let file_name = entry.file_name();

        if file_type.is_symlink() {
            continue;
        }

        if file_type.is_dir() {
            let next_rel = relative_sub.join(&file_name);
            copy_staging_sources(&path, staging_root, canonical_entry, &next_rel)?;
        } else if file_type.is_file() {
            if let Ok(canon) = fs::canonicalize(&path) {
                if canon == canonical_entry {
                    // Entry file is copied as sketch.ino; skip duplicating it to avoid symbol collisions.
                    continue;
                }
            }

            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.to_ascii_lowercase());
            let Some(ext_str) = ext else {
                continue;
            };
            if !ALLOWED_SOURCE_EXTENSIONS.contains(&ext_str.as_str()) {
                continue;
            }

            let dst_dir = if relative_sub.as_os_str().is_empty() {
                staging_root.to_path_buf()
            } else {
                staging_root.join(relative_sub)
            };
            fs::create_dir_all(&dst_dir)?;
            let dst_file = dst_dir.join(&file_name);
            if dst_file
                .file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.eq_ignore_ascii_case("sketch.ino"))
            {
                continue;
            }
            fs::copy(&path, &dst_file)?;
        }
    }

    Ok(())
}

fn parse_gcc_diagnostic_line(line: &str) -> Option<CompilerDiagnostic> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return None;
    }

    // Match severity marker tokens produced by avr-gcc / g++:
    //   file:line:col: error: message
    //   file:line:col: fatal error: message
    //   file:line:col: warning: message
    //   file:line:col: note: message
    //   file:line: error: message
    const SEVERITY_MARKERS: [(&str, &str); 4] = [
        (": fatal error:", "error"),
        (": error:", "error"),
        (": warning:", "warning"),
        (": note:", "note"),
    ];

    let mut matched: Option<(usize, usize, &str)> = None;
    for (marker, severity) in SEVERITY_MARKERS {
        if let Some(pos) = trimmed.find(marker) {
            if matched.is_none_or(|(best_pos, _, _)| pos < best_pos) {
                matched = Some((pos, marker.len(), severity));
            }
        }
    }

    let (marker_pos, marker_len, severity) = matched?;
    let location = trimmed[..marker_pos].trim();
    let message = trimmed[marker_pos + marker_len..].trim();
    if message.is_empty() {
        return None;
    }

    // Parse trailing :line or :line:col from location while preserving Windows drive letters (C:\...)
    let (file, line_num, col_num) = parse_location_spec(location);

    Some(CompilerDiagnostic {
        file,
        line: line_num,
        column: col_num,
        severity: severity.to_string(),
        message: message.to_string(),
    })
}

fn parse_location_spec(location: &str) -> (Option<String>, Option<u32>, Option<u32>) {
    if location.is_empty() {
        return (None, None, None);
    }

    if let Some((prefix, last)) = location.rsplit_once(':') {
        if let Ok(last_num) = last.trim().parse::<u32>() {
            if let Some((file_part, mid)) = prefix.rsplit_once(':') {
                if let Ok(mid_num) = mid.trim().parse::<u32>() {
                    let clean_file = file_part.trim();
                    return (
                        if clean_file.is_empty() {
                            None
                        } else {
                            Some(clean_file.to_string())
                        },
                        Some(mid_num),
                        Some(last_num),
                    );
                }
            }
            let clean_file = prefix.trim();
            return (
                if clean_file.is_empty() {
                    None
                } else {
                    Some(clean_file.to_string())
                },
                Some(last_num),
                None,
            );
        }
    }

    (Some(location.to_string()), None, None)
}

pub fn parse_gcc_diagnostics(stderr: &str) -> Vec<CompilerDiagnostic> {
    let mut diagnostics = Vec::new();
    for line in stderr.lines() {
        if let Some(diag) = parse_gcc_diagnostic_line(line) {
            if !diagnostics.contains(&diag) {
                diagnostics.push(diag);
            }
        }
    }
    diagnostics
}

fn parse_arduino_cli_json_diagnostics(parsed: &Value) -> Vec<CompilerDiagnostic> {
    let mut diagnostics = Vec::new();
    let items = parsed
        .get("builder_result")
        .and_then(|b| b.get("diagnostics"))
        .and_then(Value::as_array);

    if let Some(list) = items {
        for item in list {
            let severity = item
                .get("severity")
                .and_then(Value::as_str)
                .unwrap_or("error")
                .to_ascii_lowercase();
            let message = item
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("")
                .trim()
                .to_string();
            if message.is_empty() {
                continue;
            }
            let file = item
                .get("file")
                .and_then(Value::as_str)
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            let line = item
                .get("line")
                .and_then(Value::as_u64)
                .and_then(|n| u32::try_from(n).ok())
                .filter(|&n| n > 0);
            let column = item
                .get("column")
                .and_then(Value::as_u64)
                .and_then(|n| u32::try_from(n).ok())
                .filter(|&n| n > 0);

            let diag = CompilerDiagnostic {
                file,
                line,
                column,
                severity,
                message,
            };
            if !diagnostics.contains(&diag) {
                diagnostics.push(diag);
            }
        }
    }

    diagnostics
}

fn extract_memory_usage(parsed: &Value, compiler_out: &str) -> (Option<u64>, Option<u64>) {
    let builder = parsed.get("builder_result");

    let mut flash = builder
        .and_then(|b| b.get("used_flash"))
        .and_then(Value::as_u64);
    let mut ram = builder
        .and_then(|b| b.get("used_ram"))
        .and_then(Value::as_u64);

    // arduino-cli v1.x reports executable_sections_size: [{"name": "text", "size": ...}, ...]
    if let Some(sections) = builder
        .and_then(|b| b.get("executable_sections_size"))
        .and_then(Value::as_array)
    {
        for section in sections {
            let name = section
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("");
            let size = section.get("size").and_then(Value::as_u64);
            if flash.is_none() && (name.eq_ignore_ascii_case("text") || name.eq_ignore_ascii_case("flash")) {
                flash = size;
            } else if ram.is_none() && (name.eq_ignore_ascii_case("data") || name.eq_ignore_ascii_case("ram")) {
                ram = size;
            }
        }
    }

    // Fallback text extraction from standard avr-size summary in compiler_out
    if flash.is_none() {
        flash = extract_bytes_after_phrase(compiler_out, "Sketch uses ");
    }
    if ram.is_none() {
        ram = extract_bytes_after_phrase(compiler_out, "Global variables use ");
    }

    (flash, ram)
}

fn extract_bytes_after_phrase(text: &str, phrase: &str) -> Option<u64> {
    let idx = text.find(phrase)?;
    let rest = &text[idx + phrase.len()..];
    let digits: String = rest
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == ',')
        .filter(char::is_ascii_digit)
        .collect();
    digits.parse::<u64>().ok()
}

fn locate_build_artifacts(out_dir: &Path) -> (Option<String>, Option<String>) {
    let Ok(entries) = fs::read_dir(out_dir) else {
        return (None, None);
    };

    let mut hex_candidates = Vec::new();
    let mut elf_candidates = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if name.ends_with(".hex") {
            hex_candidates.push((name, path));
        } else if name.ends_with(".elf") {
            elf_candidates.push((name, path));
        }
    }

    // Prefer non-bootloader .ino.hex for avr8js execution
    hex_candidates.sort_by(|a, b| a.0.cmp(&b.0));
    let hex_path = hex_candidates
        .iter()
        .find(|(name, _)| !name.contains("with_bootloader"))
        .or_else(|| hex_candidates.first())
        .map(|(_, p)| strip_windows_verbatim_prefix(p).to_string_lossy().into_owned());

    elf_candidates.sort_by(|a, b| a.0.cmp(&b.0));
    let elf_path = elf_candidates
        .first()
        .map(|(_, p)| strip_windows_verbatim_prefix(p).to_string_lossy().into_owned());

    (hex_path, elf_path)
}

/// Compiles project firmware using external `arduino-cli` in an isolated staging
/// directory under `<project_root>/.build/` with a 120-second hard timeout.
pub fn compile_firmware(
    req: CompileRequest,
    custom_cli_path: Option<&str>,
) -> StudioResult<CompileResult> {
    let start = Instant::now();

    let project_root = PathBuf::from(&req.project_root);
    if !project_root.is_dir() {
        return Err(StudioError::ProjectNotFound(req.project_root.clone()));
    }

    validate_fqbn(&req.fqbn)?;
    validate_build_flags(&req.build_flags)?;

    let entry_path = resolve_safe_relative_path(&project_root, &req.entry_file)?;
    if !entry_path.is_file() {
        return Err(StudioError::Validation(format!(
            "Firmware entry file does not exist: {}",
            req.entry_file
        )));
    }
    let canonical_entry = fs::canonicalize(&entry_path)?;

    let (cli_binary, _) = resolve_arduino_cli_binary(custom_cli_path).ok_or_else(|| {
        StudioError::Validation(
            "arduino-cli executable was not found. Install arduino-cli or configure its path in Settings."
                .into(),
        )
    })?;

    // Resolve staging directories strictly within project_root
    let sketch_dir = strip_windows_verbatim_prefix(&resolve_safe_relative_path(
        &project_root,
        ".build/sketch",
    )?);
    let out_dir = strip_windows_verbatim_prefix(&resolve_safe_relative_path(
        &project_root,
        ".build/out",
    )?);
    let cache_dir = strip_windows_verbatim_prefix(&resolve_safe_relative_path(
        &project_root,
        ".build/cache",
    )?);

    // Prepare clean staging and output directories (preserve .build/cache for fast rebuilds)
    if sketch_dir.exists() {
        fs::remove_dir_all(&sketch_dir)?;
    }
    if out_dir.exists() {
        fs::remove_dir_all(&out_dir)?;
    }
    fs::create_dir_all(&sketch_dir)?;
    fs::create_dir_all(&out_dir)?;
    fs::create_dir_all(&cache_dir)?;

    // Copy entry file as sketch.ino without mutating user firmware/ directory
    fs::copy(&canonical_entry, sketch_dir.join("sketch.ino"))?;

    // Copy auxiliary .h/.hpp/.cpp/.c sources from firmware/src and firmware/include
    if let Ok(fw_src) = resolve_safe_relative_path(&project_root, "firmware/src") {
        copy_staging_sources(&fw_src, &sketch_dir, &canonical_entry, Path::new(""))?;
    }
    if let Ok(fw_inc) = resolve_safe_relative_path(&project_root, "firmware/include") {
        copy_staging_sources(&fw_inc, &sketch_dir, &canonical_entry, Path::new(""))?;
    }

    let mut cmd = Command::new(&cli_binary);
    cmd.arg("compile")
        .arg("--fqbn")
        .arg(&req.fqbn)
        .arg("--output-dir")
        .arg(&out_dir)
        .arg("--build-path")
        .arg(&cache_dir)
        .arg("--format")
        .arg("json")
        .arg("--warnings")
        .arg("all");

    if !req.build_flags.is_empty() {
        let joined = req.build_flags.join(" ");
        cmd.arg("--build-property")
            .arg(format!("compiler.cpp.extra_flags={joined}"))
            .arg("--build-property")
            .arg(format!("compiler.c.extra_flags={joined}"));
    }

    cmd.arg(&sketch_dir);

    let output = run_command_with_timeout(cmd, Duration::from_secs(COMPILE_TIMEOUT_SECS))?;
    let duration_ms = start.elapsed().as_millis() as u64;

    if output.timed_out {
        return Ok(CompileResult {
            success: false,
            exit_code: -1,
            hex_path: None,
            elf_path: None,
            stdout: output.stdout,
            stderr: format!(
                "Compilation timed out after {COMPILE_TIMEOUT_SECS} seconds and was terminated.\n{}",
                output.stderr
            ),
            diagnostics: vec![CompilerDiagnostic {
                file: Some(req.entry_file),
                line: None,
                column: None,
                severity: "error".into(),
                message: format!(
                    "arduino-cli compilation exceeded the {COMPILE_TIMEOUT_SECS}s timeout."
                ),
            }],
            flash_bytes: None,
            ram_bytes: None,
            duration_ms,
        });
    }

    let parsed_json = serde_json::from_str::<Value>(&output.stdout).ok();

    let compiler_out = parsed_json
        .as_ref()
        .and_then(|v| {
            v.get("compiler_out")
                .or_else(|| v.get("builder_result").and_then(|b| b.get("compiler_out")))
                .and_then(Value::as_str)
        })
        .map(ToString::to_string)
        .unwrap_or_else(|| output.stdout.clone());

    let mut compiler_err = parsed_json
        .as_ref()
        .and_then(|v| {
            v.get("compiler_err")
                .or_else(|| v.get("builder_result").and_then(|b| b.get("compiler_err")))
                .and_then(Value::as_str)
        })
        .map(ToString::to_string)
        .unwrap_or_else(|| output.stderr.clone());

    if let Some(top_err) = parsed_json
        .as_ref()
        .and_then(|v| v.get("error").and_then(Value::as_str))
    {
        if !top_err.trim().is_empty() && !compiler_err.contains(top_err) {
            if !compiler_err.is_empty() {
                compiler_err.push('\n');
            }
            compiler_err.push_str(top_err);
        }
    }

    let mut diagnostics = parsed_json
        .as_ref()
        .map(parse_arduino_cli_json_diagnostics)
        .unwrap_or_default();

    for diag in parse_gcc_diagnostics(&compiler_err) {
        if !diagnostics.contains(&diag) {
            diagnostics.push(diag);
        }
    }
    if output.stderr != compiler_err {
        for diag in parse_gcc_diagnostics(&output.stderr) {
            if !diagnostics.contains(&diag) {
                diagnostics.push(diag);
            }
        }
    }

    let (flash_bytes, ram_bytes) = parsed_json
        .as_ref()
        .map(|v| extract_memory_usage(v, &compiler_out))
        .unwrap_or_else(|| {
            (
                extract_bytes_after_phrase(&compiler_out, "Sketch uses "),
                extract_bytes_after_phrase(&compiler_out, "Global variables use "),
            )
        });

    let json_success = parsed_json
        .as_ref()
        .and_then(|v| v.get("success").and_then(Value::as_bool));
    let success = output.exit_code == 0 && json_success.unwrap_or(true);

    let (hex_path, elf_path) = if success {
        locate_build_artifacts(&out_dir)
    } else {
        (None, None)
    };

    Ok(CompileResult {
        success,
        exit_code: output.exit_code,
        hex_path,
        elf_path,
        stdout: compiler_out,
        stderr: compiler_err,
        diagnostics,
        flash_bytes,
        ram_bytes,
        duration_ms,
    })
}

fn resolve_safe_firmware_file(project_root: &Path, relative_path: &str) -> StudioResult<PathBuf> {
    let resolved = resolve_safe_relative_path(project_root, relative_path)?;
    let firmware_root = resolve_safe_relative_path(project_root, "firmware")?;

    if resolved == firmware_root || !resolved.starts_with(&firmware_root) {
        return Err(StudioError::PathViolation(format!(
            "Firmware operation must stay strictly inside 'firmware/': {relative_path}"
        )));
    }

    Ok(resolved)
}

fn collect_firmware_entries(
    dir: &Path,
    canonical_root: &Path,
    entries: &mut Vec<FirmwareFileEntry>,
) -> StudioResult<()> {
    if !dir.is_dir() {
        return Ok(());
    }

    for item in fs::read_dir(dir)? {
        let item = item?;
        let file_type = item.file_type()?;
        let path = item.path();

        if file_type.is_symlink() {
            continue;
        }

        if file_type.is_dir() {
            collect_firmware_entries(&path, canonical_root, entries)?;
        } else if file_type.is_file() {
            let meta = item.metadata()?;
            let rel = path.strip_prefix(canonical_root).map_err(|_| {
                StudioError::PathViolation("Firmware file escaped project root.".into())
            })?;
            let relative_path = rel
                .components()
                .map(|c| c.as_os_str().to_string_lossy().into_owned())
                .collect::<Vec<_>>()
                .join("/");
            let name = item.file_name().to_string_lossy().into_owned();
            entries.push(FirmwareFileEntry {
                relative_path,
                name,
                size_bytes: meta.len(),
            });
        }
    }

    Ok(())
}

/// Lists all files strictly inside `<project_root>/firmware/` sorted by relative POSIX path.
pub fn list_firmware_files(project_root: &Path) -> StudioResult<Vec<FirmwareFileEntry>> {
    if !project_root.is_dir() {
        return Err(StudioError::ProjectNotFound(
            project_root.to_string_lossy().into_owned(),
        ));
    }
    let canonical_root = fs::canonicalize(project_root)?;
    let firmware_dir = resolve_safe_relative_path(project_root, "firmware")?;

    let mut entries = Vec::new();
    collect_firmware_entries(&firmware_dir, &canonical_root, &mut entries)?;
    entries.sort_by(|a, b| a.relative_path.cmp(&b.relative_path));
    Ok(entries)
}

/// Reads a UTF-8 firmware file strictly confined inside `<project_root>/firmware/`.
pub fn read_firmware_file(project_root: &Path, relative_path: &str) -> StudioResult<String> {
    let target = resolve_safe_firmware_file(project_root, relative_path)?;
    if !target.is_file() {
        return Err(StudioError::Io(format!(
            "Firmware file not found: {relative_path}"
        )));
    }
    Ok(fs::read_to_string(&target)?)
}

/// Atomically writes UTF-8 content to a firmware file strictly confined inside `<project_root>/firmware/`.
pub fn write_firmware_file(
    project_root: &Path,
    relative_path: &str,
    content: &str,
) -> StudioResult<()> {
    let target = resolve_safe_firmware_file(project_root, relative_path)?;
    atomic_write_string(&target, content)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn validates_fqbn_strictly() {
        assert!(validate_fqbn("arduino:avr:uno").is_ok());
        assert!(validate_fqbn("esp32:esp32:esp32s3").is_ok());
        assert!(validate_fqbn("ST.Micro:stm32_core:nucleo-f446re").is_ok());

        assert!(validate_fqbn("").is_err());
        assert!(validate_fqbn("arduino:avr").is_err());
        assert!(validate_fqbn("arduino:avr:uno:extra").is_err());
        assert!(validate_fqbn("arduino::uno").is_err());
        assert!(validate_fqbn("arduino:avr:uno;whoami").is_err());
        assert!(validate_fqbn("arduino:avr:uno && calc").is_err());
        assert!(validate_fqbn("arduino:avr:uno/bad").is_err());
    }

    #[test]
    fn sanitizes_build_flags_against_allowlist() {
        let allowed = vec![
            "-DF_CPU=16000000L".into(),
            "-DDEBUG".into(),
            "-Os".into(),
            "-O2".into(),
            "-Wall".into(),
            "-Wno-unused-variable".into(),
            "-fno-exceptions".into(),
            "-std=gnu++17".into(),
        ];
        assert!(validate_build_flags(&allowed).is_ok());

        for bad in [
            "",
            "-I/etc/passwd",
            "--specs=evil",
            "-D",
            "-std=",
            "-DFOO=1;rm -rf /",
            "-DFOO=$(calc)",
            "-DFOO=`id`",
            "-DFOO=1 && echo hi",
            "-DFOO=1|bar",
            "-DFOO=\"quoted\"",
            "-DFOO=a b",
            "-DFOO=../secret",
        ] {
            assert!(
                validate_build_flags(&[bad.to_string()]).is_err(),
                "expected flag '{bad}' to be rejected"
            );
        }
    }

    #[test]
    fn parses_gcc_diagnostics_for_windows_and_posix_paths() {
        let stderr = r#"
In file included from C:\Users\KON\proj\.build\sketch\sketch.ino:1:0:
C:\Users\KON\proj\.build\sketch\sketch.ino:12:5: error: 'pinMod' was not declared in this scope
     pinMod(13, OUTPUT);
     ^~~~~~
C:\Users\KON\proj\.build\sketch\sketch.ino:15:9: warning: unused variable 'x' [-Wunused-variable]
/tmp/sketch/helper.cpp:8: fatal error: missing.h: No such file or directory
C:\Users\KON\proj\.build\sketch\sketch.ino:12:5: note: suggested alternative: 'pinMode'
"#;
        let diags = parse_gcc_diagnostics(stderr);
        assert_eq!(diags.len(), 4);

        assert_eq!(
            diags[0],
            CompilerDiagnostic {
                file: Some(r"C:\Users\KON\proj\.build\sketch\sketch.ino".into()),
                line: Some(12),
                column: Some(5),
                severity: "error".into(),
                message: "'pinMod' was not declared in this scope".into(),
            }
        );
        assert_eq!(diags[1].severity, "warning");
        assert_eq!(diags[1].line, Some(15));
        assert_eq!(diags[1].column, Some(9));

        assert_eq!(diags[2].file.as_deref(), Some("/tmp/sketch/helper.cpp"));
        assert_eq!(diags[2].line, Some(8));
        assert_eq!(diags[2].column, None);
        assert_eq!(diags[2].severity, "error");

        assert_eq!(diags[3].severity, "note");
    }

    #[test]
    fn parses_installed_cores_v0_and_v1_json_shapes() {
        let v1_json = r#"{"platforms":[{"id":"arduino:avr","installed":"1.8.6"},{"id":"esp32:esp32","installed":"3.0.0"}]}"#;
        assert_eq!(
            parse_installed_cores_json(v1_json),
            vec!["arduino:avr".to_string(), "esp32:esp32".to_string()]
        );

        let v0_json = r#"[{"ID":"arduino:avr","Installed":"1.8.6"}]"#;
        assert_eq!(
            parse_installed_cores_json(v0_json),
            vec!["arduino:avr".to_string()]
        );
    }

    #[test]
    fn confines_firmware_file_helpers_strictly_to_firmware_dir() {
        let dir = tempdir().unwrap();
        fs::create_dir_all(dir.path().join("firmware/src")).unwrap();
        fs::create_dir_all(dir.path().join("firmware/include")).unwrap();
        fs::write(dir.path().join("project.json"), r#"{"secret":true}"#).unwrap();

        write_firmware_file(dir.path(), "firmware/src/main.cpp", "void setup() {}").unwrap();
        write_firmware_file(dir.path(), "firmware/include/pins.h", "#define LED_PIN 13").unwrap();

        assert_eq!(
            read_firmware_file(dir.path(), "firmware/src/main.cpp").unwrap(),
            "void setup() {}"
        );

        let files = list_firmware_files(dir.path()).unwrap();
        assert_eq!(files.len(), 2);
        assert_eq!(files[0].relative_path, "firmware/include/pins.h");
        assert_eq!(files[1].relative_path, "firmware/src/main.cpp");

        // Must reject files outside firmware/ even if inside project_root
        assert!(read_firmware_file(dir.path(), "project.json").is_err());
        assert!(write_firmware_file(dir.path(), "project.json", "hacked").is_err());
        assert!(read_firmware_file(dir.path(), "firmware/../project.json").is_err());
        assert!(write_firmware_file(dir.path(), "../outside.cpp", "bad").is_err());
        assert!(read_firmware_file(dir.path(), "firmware").is_err());
    }
}
