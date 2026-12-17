# Security Specification — NEXTGEN Electronics Studio

**Version:** 1.0.0  
**Scope:** Windows Desktop Host, Local Storage, Child Processes, AI Provider, MCP Server

---

## 1. Threat Model

As a local engineering desktop application that compiles and simulates user-supplied (or imported) C/C++ firmware and opens third-party project bundles, NEXTGEN Electronics Studio defends against:

1. **Malicious Project Archives (Path Traversal / Zip Slip):** Crafted `project.json` or imported `.zip` containing `../` paths or symlinks attempting to overwrite system or user files outside the project folder.
2. **Command Injection via Toolchain Arguments:** Crafted project names, filenames, or build flags attempting shell injection when invoking `arduino-cli` or simulation engines.
3. **Host Compromise via Untrusted Firmware:** Malicious or buggy embedded firmware causing infinite loops, excessive memory consumption, or attempting host OS access.
4. **Secret Exposure:** Accidental leakage of optional Gemini API keys into `project.json`, SQLite, git repositories, crash dumps, or telemetry logs.
5. **Orphan / Runaway Background Processes:** Crashed compiler or simulation workers exhausting CPU/RAM after the desktop app closes.

---

## 2. Mandatory Security Controls

### 2.1 Filesystem Path Sandboxing (`src-tauri/src/security/path_guard.rs`)
- Every path received over Tauri IPC or MCP is validated through `resolve_safe_path(root, relative)`:
  - Rejects absolute paths, Windows drive letters (`C:`), UNC paths (`\\server\share`), NUL bytes, and `..` parent traversal segments.
  - Canonicalizes both `root` and target parent directory and asserts `canonical_target.starts_with(canonical_root)` (blocking symlink escapes).
- Project import validates every archive entry path and imposes total uncompressed size and file-count limits.

### 2.2 Subprocess Hardening
- **Zero Shell Execution:** All external tools (`arduino-cli`, `node`, `renode`, `qemu`, `ngspice`) are spawned via `std::process::Command::new(verified_executable_path)` with explicit argument vectors — never `cmd /C` or PowerShell.
- **Allowlisted Flags:** User-supplied `buildFlags` are validated against an allowlist of safe compiler flags (e.g. `-D...`, `-O...`, `-Wall`); shell metacharacters and arbitrary tool path overrides are rejected.
- **Resource & Lifecycle Enforcement:**
  - All child processes run inside Windows Job Objects with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`.
  - Compilers have strict execution timeouts (`120s` default) and bounded stdout/stderr ring buffers (`2 MB`).
  - Simulation workers run with memory caps (e.g. Node `--max-old-space-size=256`), no network privileges required, and heartbeat watchdog monitoring.

### 2.3 Secret Management
- Optional AI API keys are stored exclusively in **Windows Credential Manager** via Rust `keyring` crate (`service = "NEXTGEN-Electronics-Studio"`).
- Keys are never returned in plaintext to logs or serialized into SQLite or project files.
- All external network requests (optional Gemini API calls, optional user-initiated toolchain downloads) require explicit user opt-in and clearly indicate when external data leaves the machine.

### 2.4 Safe Deserialization & IPC
- All JSON files (`project.json`, `circuit.json`, component definitions) and IPC messages are parsed strictly via `serde` (Rust, with explicit struct types and `deny_unknown_fields` on sensitive configs) and `zod` (TypeScript) — never `eval()`, `new Function()`, or dynamic code loading from project files.
- Tauri 2 capabilities (`src-tauri/capabilities/default.json`) follow least privilege: WebView cannot directly spawn processes or access arbitrary filesystem paths; all native actions pass through audited Rust commands.

### 2.5 Data Integrity & Crash Recovery
- Atomic file writes (`write to .tmp -> sync_all -> rename`) prevent half-written `project.json` or `circuit.json` on power loss or crash.
- SQLite runs in WAL mode with pre-migration online backups.
- Unsaved firmware/circuit edits optionally checkpoint to a project-local recovery file cleared upon clean save.
