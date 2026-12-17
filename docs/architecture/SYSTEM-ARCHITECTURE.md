# System Architecture — NEXTGEN Electronics Studio

**Version:** 1.0.0 (Phase 0 Baseline)  
**Target Platform:** Windows 10 / Windows 11 (x86_64), Offline-First Desktop Application

---

## 1. Architectural Goals & Principles

NEXTGEN Electronics Studio is engineered as a modular, local-first desktop engineering suite with clear process, data, and licensing boundaries:

1. **Single Canonical Project & Circuit Model:** All subsystems (3D Laboratory, 2D Circuit Editor, Electrical Validator, Simulation Engine, Firmware IDE, AI Assistant, MCP Server) read and mutate the same versioned schema (`project.json` + `circuit.json`).
2. **Process Isolation:** Untrusted user firmware, C/C++ compilers, and hardware simulators never run inside the main Tauri/WebView2 process. Rust supervises external compiler and simulation worker processes with strict lifecycle, timeout, and path boundaries.
3. **Dependency Inversion & Adapter Pattern:** Simulation engines (`avr8js`, Renode, QEMU, ngspice), firmware toolchains (`arduino-cli`, PlatformIO), and AI providers (Gemini) sit behind typed contracts declaring explicit target and peripheral capabilities.
4. **Honest Capability Reporting:** Every component and board declares `SIMULATABLE`, `PARTIALLY_SIMULATABLE`, `VISUAL_ONLY`, or `UNSUPPORTED`. Visual demonstrations are strictly separated from compiled firmware execution.
5. **Offline-First Reliability:** Zero mandatory cloud login, zero CDN dependencies (Monaco Editor and 3D assets are locally bundled), and portable directory-based user projects indexed by local SQLite.

---

## 2. High-Level System Context & Process Boundaries

```mermaid
flowchart TB
    subgraph UI["Tauri WebView2 Process (React 19 + TypeScript + Vite)"]
        Router["App Shell & Router"]
        Store["Zustand Canonical Workspace Store"]
        Scene3D["3D Laboratory (Three.js / R3F v9)"]
        Editor2D["2D Circuit Editor (@xyflow/react)"]
        IDE["Firmware IDE (Offline Monaco)"]
        SimUI["Simulation Debugger & Serial Monitor"]
        AIUI["Optional AI Assistant Panel"]
    end

    subgraph Core["Tauri Native Host Process (Rust)"]
        IPC["Typed Tauri Commands & Event Bus"]
        ProjSvc["Project Management Service"]
        DB["SQLite Repository (rusqlite + migrations)"]
        Sec["Path Sandbox & Keyring Service"]
        ToolchainMgr["Toolchain Manager Service"]
        SimCoord["Simulation Session Supervisor"]
        Diag["Structured Logger & Diagnostics"]
    end

    subgraph Workers["Isolated Child Processes"]
        ArduinoCLI["arduino-cli (External GPLv3 CLI)"]
        AvrWorker["AVR8 Simulation Worker (Node.js + avr8js MIT)"]
        ExtSim["Future External Simulators (Renode MIT / QEMU GPLv2 / ngspice BSD)"]
    end

    subgraph LocalStorage["Local Filesystem"]
        SQLiteDB["%APPDATA%/NextGenElectronicsStudio/studio.db"]
        ProjectDir["Portable Project Directory (project.json, circuit.json, firmware/)"]
    end

    subgraph External["Optional Local/External Integrations"]
        MCP["Local MCP Server (apps/mcp-server, stdio)"]
        Gemini["Google Gemini API (Optional, HTTPS + User Consent)"]
    end

    UI <-->|"Typed Tauri invoke() / events"| IPC
    IPC --> ProjSvc
    IPC --> ToolchainMgr
    IPC --> SimCoord
    IPC --> Sec
    ProjSvc --> DB
    ProjSvc --> ProjectDir
    DB --> SQLiteDB
    ToolchainMgr -->|"Spawned subprocess (no shell)"| ArduinoCLI
    ArduinoCLI --> ProjectDir
    SimCoord <-->|"NDJSON / JSON-RPC over stdio"| AvrWorker
    SimCoord <-->|"Adapter IPC"| ExtSim
    AIUI -.->|"Opt-in HTTPS"| Gemini
    MCP -->|"Shared schema & validation packages"| ProjectDir
```

---

## 3. Module Decomposition & Responsibilities

| # | Module | Location | Responsibility |
| --- | --- | --- | --- |
| 1 | **Desktop Host** | `apps/desktop/src-tauri/` | Tauri 2 window lifecycle, capability permissions, command handlers, event streaming, OS integration. |
| 2 | **User Interface** | `apps/desktop/src/{app,components,features,stores,services}/` | Engineering IDE layout, navigation across 12 views, Zustand state, theme system, keyboard shortcuts. |
| 3 | **3D Rendering Engine** | `apps/desktop/src/scene3d/` | R3F scene graph, orbit/pan/zoom camera, metric grid snapping, GLB loader, pin markers, 3D wire routing, live simulation visuals. |
| 4 | **Circuit Design Engine** | `packages/circuit-schema/`, `apps/desktop/src/features/circuit/` | Canonical netlist builder, React Flow 2D graph projection, electrical/pin/voltage validation engine. |
| 5 | **Component Registry** | `packages/component-schema/`, `component-library/` | Typed component definitions, pin metadata, electrical specs, 3D asset refs, capability statuses. |
| 6 | **Project Management** | `packages/project-schema/`, `apps/desktop/src-tauri/src/project/` | Portable project CRUD, atomic saves, version metadata, import/export, recent project indexing. |
| 7 | **Local Database Service** | `apps/desktop/src-tauri/src/db/` | SQLite via `rusqlite` (bundled) + `rusqlite_migration`, WAL mode, settings, project index, simulation session history. |
| 8 | **Firmware IDE & Compilation** | `apps/desktop/src/features/firmware/`, `apps/desktop/src-tauri/src/toolchain/` | Offline Monaco editor, multi-file explorer, external `arduino-cli` discovery/compilation, structured error parsing. |
| 9 | **Simulation Core & Adapters** | `simulation/{core,adapters,models,workers}/`, `packages/simulation-protocol/` | Common adapter contract, `avr8js` worker, peripheral models, future Renode/QEMU/ngspice adapters, visual-only mode. |
| 10 | **AI Integration Service** | `apps/desktop/src/features/ai/` | Optional provider abstraction (Gemini via `@google/genai`), diff/proposal preview, user-confirmed apply flow. |
| 11 | **MCP Server** | `apps/mcp-server/` | Standalone local stdio MCP server (`@modelcontextprotocol/sdk`) reusing shared schemas, validators, and component registry. |
| 12 | **Logging & Diagnostics** | `apps/desktop/src-tauri/src/diagnostics/` | Structured JSON/text logs (`tracing`), crash recovery markers, per-project build/sim logs. |
| 13 | **Security & Process Isolation** | `apps/desktop/src-tauri/src/security/` | Canonical path validation, workspace boundary checks, OS keyring secret storage, child process job objects & kill-on-drop. |

---

## 4. End-to-End Data Flow

### 4.1 Circuit Editing & 2D/3D Synchronization

1. User edits a component or wire in either **3D Laboratory** or **2D Circuit Editor**.
2. UI dispatches a typed mutation action to the **Canonical Workspace Store** (`zustand` + undo/redo command history).
3. The **Circuit Validation Engine** (`@nextgen/circuit-schema`) runs synchronously (or in a web worker for large circuits) to produce deterministic `ValidationIssue[]` diagnostics.
4. Both 3D scene components and 2D React Flow nodes/edges subscribe to slices of the exact same `CircuitDocument` state — preventing drift.
5. On Save (or auto-save), the serialized `project.json` and `circuit.json` are sent via Tauri IPC to Rust, which validates the canonical paths and writes atomically (write temp file -> flush -> rename).

### 4.2 Firmware Compilation & Live Hardware Simulation Flow

1. User clicks **Run** (in Firmware Simulation mode).
2. Frontend invokes `validate_circuit` and checks board/component capability compatibility.
3. Rust `ToolchainManager` invokes external `arduino-cli compile --fqbn arduino:avr:uno --output-dir <build_dir> --format json` without shell invocation.
4. Compiler stdout/stderr JSON diagnostics stream to the **Build Output** panel; on failure, simulation does not start.
5. On success, Rust locates the compiled `.hex` / `.elf` artifact and spawns an isolated **Simulation Worker** (`simulation/workers/avr8-worker`) passing an `InitializeSessionRequest` over stdin (containing the canonical circuit netlist, component peripheral bindings, and firmware artifact path).
6. The worker executes AVR8 CPU cycles in deterministic slices, evaluates attached peripheral models (resistor current limit, LED forward voltage/state, push-button input, USART TX/RX), and emits batched `SimulationEvent` frames (max 60 Hz visual updates + immediate serial bytes) over stdout NDJSON.
7. Rust forwards events to the WebView via Tauri events (`sim://state`, `sim://serial`, `sim://gpio`, `sim://status`).
8. The 3D Laboratory updates LED emissive intensity/materials, the GPIO inspector updates pin states, and the Serial Monitor appends UART output in real time.
9. Clicking **Pause**, **Resume**, **Stop**, or **Reset** sends typed control commands over stdin; **Stop** or app exit guarantees Windows Job Object termination of child processes.

---

## 5. Process Isolation & Security Boundaries

- **Windows Job Objects (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`):** Every spawned compiler or simulation worker process is assigned to a Rust-managed Job Object so crashes or abrupt UI closes never leave orphan background processes.
- **No Shell Execution:** All external tools use `std::process::Command` with explicit executable paths and argument arrays — never `cmd.exe /C` or PowerShell string evaluation.
- **Filesystem Confinement:** All project file reads/writes are canonicalized and verified to reside within the active project root or app data directory. Path traversal (`..`, symlink escapes, UNC paths) is rejected.
- **Tauri 2 Capabilities:** Least-privilege capability manifests in `src-tauri/capabilities/default.json`; no broad `fs:allow-all` or `shell:allow-open` permissions.
- **Secret Protection:** Optional Gemini API keys are stored via Windows Credential Manager (`keyring` crate) and never serialized into SQLite, `project.json`, or logs.

---

## 6. Build, Packaging & Release Strategy

- **Development Mode:** `npm run dev` (Vite) paired with `cargo tauri dev` for hot-reloading frontend + Rust backend.
- **Monorepo Build Pipeline:** Shared schema packages (`packages/*`) compile via TypeScript project references before desktop and MCP server builds.
- **Windows Installers:** Tauri 2 native bundler produces:
  - **NSIS (`-setup.exe`)** — per-user install, LZMA compression, WebView2 bootstrapper check.
  - **MSI (`.msi` via WiX Toolset)** — per-machine enterprise/Winget distribution.
- **Offline Assets:** Monaco Editor workers, default component registry JSONs, and bundled GLB models are embedded in the desktop bundle so fresh installations operate offline immediately.
