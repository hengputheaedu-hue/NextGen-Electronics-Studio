# Development Task Backlog — NEXTGEN Electronics Studio

Tracks concrete engineering work items organized by phase, owner role, and dependencies.

---

## Phase 0: Research, Architecture & Preparation
- [x] `P0-01` Inspect Windows OS, disk space, Git, Node/npm, Rust, MSVC Build Tools, WebView2, toolchains, and workspace.
- [x] `P0-02` Verify Tauri 2, React 19, R3F v9, Drei v10, React Flow, offline Monaco, `rusqlite`, `@modelcontextprotocol/sdk`, and `@google/genai` compatibility.
- [x] `P0-03` Evaluate simulation engines (`avr8js`, Renode, QEMU, ngspice, simavr, Wokwi) and document licensing boundaries.
- [x] `P0-04` Author System Architecture, Database Design, IPC Protocol, 6 ADRs, and all 9 Technical Specifications.
- [x] `P0-05` Create repository directory layout, root npm workspaces configuration, shared schema starter packages, `.gitignore`, `GEMINI.md`, and `PROGRESS.md`.
- [x] `P0-06` Initialize local Git repository and commit verified Phase 0 baseline.

## Phase 1: Desktop Foundation *(Complete)*
- [x] `P1-01` [Desktop/Rust] Initialize Tauri 2 project in `apps/desktop` (`src-tauri` + Vite/React 19/TS/Tailwind 4).
- [x] `P1-02` [Desktop/Rust] Implement `security/path_guard.rs` and unit tests for path traversal/symlink rejection.
- [x] `P1-03` [Desktop/Rust] Implement SQLite `DatabaseManager` (`rusqlite` + `rusqlite_migration`, `001_initial.sql`, WAL, pre-migration backup).
- [x] `P1-04` [Desktop/Rust] Implement `ProjectService` (create, open, save, save-as, rename, duplicate, delete, list recent, atomic writes).
- [x] `P1-05` [Frontend] Implement Engineering IDE layout shell (top toolbar, sidebars, bottom panel, status bar, dark/light theme, keyboard shortcuts).
- [x] `P1-06` [Frontend] Implement Welcome Dashboard, New Project Wizard, Project Settings, Application Settings, and About views.
- [x] `P1-07` [QA] Verify project CRUD persistence + `cargo test` + Vitest suite on Windows.

## Phase 2: 3D Electronics Laboratory *(Complete)*
- [x] `P2-01` [3D] Configure R3F v9 `<Canvas>`, studio lighting, OrbitControls, camera presets, and `2.54 mm` snapping workbench grid.
- [x] `P2-02` [3D] Build procedural/GLB models for MVP hardware (Arduino Uno R3, 830-pt breadboard, 5mm LED, resistor with color bands, tactile button, potentiometer).
- [x] `P2-03` [3D] Implement drag-and-drop placement, selection, XZ drag movement, 90° Y rotation, deletion, and undo/redo history.
- [x] `P2-04` [3D] Implement pin anchor markers, hover tooltips, and live 3D jumper wire rendering.

## Phase 3: Component Registry & Hybrid Circuit Engine *(Complete)*
- [x] `P3-01` [Circuit] Populate `component-library/` JSON catalog for MVP components + initial Phase 6 `VISUAL_ONLY` catalog entries.
- [x] `P3-02` [Circuit] Implement `buildNetlist()` (with breadboard bus merging) and `validateCircuit()` in `packages/circuit-schema`.
- [x] `P3-03` [Frontend/Circuit] Build `@xyflow/react` 2D Circuit Editor synchronized live with 3D Laboratory via canonical Zustand store.
- [x] `P3-04` [Frontend] Build Right Sidebar Property/Pin/Electrical Inspector and Component Library Manager view.
- [x] `P3-05` [QA] Comprehensive unit tests for all electrical validation rules and 2D/3D synchronization.

## Phase 4: Firmware IDE & Real Compilation *(Complete)*
- [x] `P4-01` [Frontend] Configure offline `monaco-editor` + `@monaco-editor/react` with Vite `?worker` bundling (zero CDN).
- [x] `P4-02` [Frontend] Build firmware file explorer, multi-tab code editor, starter templates, Build Output, and Serial Monitor panels.
- [x] `P4-03` [Desktop/Rust] Implement `ToolchainManager` + `ArduinoCliToolchain` (detection, isolated subprocess, timeout, JSON/GCC error parser).
- [x] `P4-04` [Frontend] Build Hardware / Toolchain Manager screen showing detected `arduino-cli` and installed cores.
- [x] `P4-05` [QA] Real `arduino-cli` integration test compiling valid and invalid Arduino Uno sketches.

## Phase 5: Firmware Simulation — **MVP Gate** *(Complete)*
- [x] `P5-01` [Sim] Implement `packages/simulation-protocol` Zod validators and TypeScript/Rust message contracts.
- [x] `P5-02` [Desktop/Rust] Implement `SimulationSupervisor` managing isolated worker child processes via NDJSON stdio + `Drop` cleanup.
- [x] `P5-03` [Sim] Build `simulation/workers/src/` executing real compiled ATmega328P `.hex` via `avr8js`.
- [x] `P5-04` [Sim] Implement peripheral models: Resistor + LED (Ohm's law + over-current), Tactile Push Button, 10k Potentiometer (ADC), and USART0 Serial.
- [x] `P5-05` [3D/Frontend] Wire live 3D visual bridge (LED illumination, Uno Pin 13 `L` LED, button/potentiometer), GPIO Inspector, Simulation Debugger view, and explicit Visual vs. Firmware mode badge.
- [x] `P5-06` [QA] Execute real zero-mock end-to-end MVP test (`tests/mvp-e2e.test.mjs`) verifying real GPIO-controlled LED + real serial output + lifecycle controls.

## Phase 6: Extended Hardware & Additional Engines *(Complete)*
- [x] `P6-01` [Sim] Add Arduino Nano/Mega adapter declarations + SG90 Servo PWM, Piezo Buzzer, RGB LED, and HC-SR04 Ultrasonic acoustic peripheral models + 3D assemblies.
- [x] `P6-02` [Sim] Implement `QemuEsp32Adapter` (external GPLv2 process) with strict argv builder and honest binary detection.
- [x] `P6-03` [Sim] Implement `RenodeAdapter` (MIT external process) with `.resc` generation for Raspberry Pi Pico (RP2040) and STM32.
- [x] `P6-04` [Sim] Implement `NgspiceAdapter` (BSD external process) + SPICE netlist generator + pure-JS MNA DC resistive solver.

## Phase 7: Optional AI Assistant & Local MCP Server *(Complete)*
- [x] `P7-01` [AI/MCP] Build `apps/mcp-server` over local stdio with all 7 Zod-validated tools (`list_boards` through `generate_code`) reusing `@nextgen/*` with strict path/write guards.
- [x] `P7-02` [Desktop/Rust] Integrate Windows Credential Manager (`keyring`) for optional Gemini API key storage (never exposed to WebView).
- [x] `P7-03` [AI/MCP] Implement optional Gemini assistant (`ai/mod.rs` + `AiAssistantWorkspace.tsx`) with side-by-side/unified diff preview, network consent, and mandatory user confirmation.

## Phase 8: Quality, Security, Performance & Release *(Complete)*
- [x] `P8-01` [QA/3D] Bundle standalone `avr8-worker.mjs` (`96.9 KiB`), chunk `three-vendor` + `monaco-core`, verify 48/48 Vitest + 25/25 Rust + zero-mock E2E MVP tests.
- [x] `P8-02` [Security] Add `THIRD-PARTY-NOTICES.md`, verify `cargo clippy --all-targets -- -D warnings` (0 warnings), keyring secret isolation, and path confinement.
- [x] `P8-03` [Desktop/Rust] Build signed `v1.0.0` Windows NSIS installer (`-setup.exe`), Ed25519 `.sig`, and `latest.json` updater manifest.
