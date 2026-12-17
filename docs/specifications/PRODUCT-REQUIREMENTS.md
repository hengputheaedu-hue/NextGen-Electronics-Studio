# Product Requirements Document (PRD) — NEXTGEN Electronics Studio

**Version:** 1.0.0  
**Target Release:** Windows 10 / 11 Desktop Application (x64)

---

## 1. Product Vision

NEXTGEN Electronics Studio is an offline-first, professional Windows desktop engineering application combining:

1. Interactive **3D Electronics Laboratory** (component assembly, realistic GLB models, wiring, live hardware observation).
2. Synchronized **2D Circuit & Wiring Editor** sharing a single canonical electrical model.
3. **Firmware IDE** (Monaco Editor, multi-file C/C++ projects, real toolchain compilation, serial monitor).
4. **Genuine Hardware Simulation Platform** executing real compiled microcontroller firmware in isolated worker processes.
5. **Optional AI & MCP Integration** grounded in the canonical project model, with explicit user confirmation before modifications.

## 2. Target Users

- **Electronics & Embedded Engineering Students:** Learning circuits, GPIO, PWM, UART, and microcontroller programming visually with real firmware behavior.
- **Educators & Labs:** Running repeatable, offline classroom hardware laboratories on Windows desktops without mandatory cloud accounts.
- **Makers & Embedded Developers:** Prototyping Arduino/ESP32/ARM circuits, testing firmware logic, and inspecting serial/GPIO behavior before physical assembly.

## 3. Core Functional Requirements

### 3.1 Project Management
- Create, open, save, save-as, rename, duplicate, delete (with confirmation), import, and export portable projects.
- Maintain recent projects list and project version metadata.
- Never bind user projects to absolute installation paths.

### 3.2 Component Library & Capability Transparency
- Categorized component registry: Microcontrollers, Sensors, Displays, Actuators, Passive Components, Breadboards & Power.
- Explicit capability badges on every component and board:
  - `SIMULATABLE`: Backed by real compiled firmware execution and verified peripheral model.
  - `PARTIALLY_SIMULATABLE`: Core digital/electrical subset simulated; limitations explicitly documented.
  - `VISUAL_ONLY`: 3D placement and animation only; no electrical/firmware simulation claims.
  - `UNSUPPORTED`: Listed for reference/roadmap only; cannot run in firmware simulation.

### 3.3 3D Electronics Laboratory & 2D Circuit Designer
- Interactive 3D workspace: orbit/pan/zoom camera, snapping grid, drag-and-drop placement, select/move/rotate/delete, pin highlighting, wire creation, undo/redo, reset view.
- Progressive replacement of early primitives with optimized realistic GLB/glTF hardware models.
- 2D React Flow circuit view synchronized live with the 3D scene via the canonical circuit model.
- Independent electrical validation engine detecting invalid pins, incompatible voltage domains, floating/missing ground or power, short circuits, and missing current-limiting resistors (warning).

### 3.4 Firmware IDE & Real Compilation
- Local offline Monaco Editor with C/C++ syntax highlighting, multi-file explorer, templates, compile button, build diagnostics, serial monitor, and debug output.
- Real compilation via external `arduino-cli` for Arduino Uno (`arduino:avr:uno`) in MVP, expanding to Mega, Nano, ESP32, RP2040, and STM32 in Phase 6.
- Real compiler errors mapped to file/line/column diagnostics; compilation success is never faked.

### 3.5 Simulation Modes & Controls
- **Firmware Simulation Mode (Primary):** Validate circuit -> compile real firmware -> launch isolated worker -> execute compiled binary -> stream GPIO, peripheral, and UART serial events to 3D scene and monitors.
- **Visual Simulation Mode (Explicitly Labeled):** Interactive visual demonstrations and manual state toggling without claiming firmware execution.
- Simulation transport controls: **Run**, **Pause**, **Resume**, **Stop**, **Reset**, plus live GPIO state table and Serial Monitor (TX/RX).

### 3.6 Desktop UI Screens (12 Integrated Views)
1. Welcome / Project Dashboard
2. New Project Wizard
3. 3D Electronics Laboratory
4. 2D Circuit Designer
5. Firmware Editor
6. Simulation Debugger
7. Component Library Manager
8. AI Assistant (optional)
9. Project Settings
10. Application Settings
11. Hardware / Toolchain Manager
12. About & Documentation

### 3.7 Optional AI Assistant & Local MCP Server
- Gemini API integration (`@google/genai`) disabled gracefully when no API key is configured.
- AI explains circuits/errors and proposes code or wiring changes; changes are previewed, validated, and confirmed by the user before applying.
- Standalone local stdio MCP server exposing read-only and controlled mutating tools over the canonical project model without shell execution.

## 4. Non-Functional Requirements

- **Offline-First:** 100% of core features (design, compile, simulate, save) work offline once local toolchains are installed.
- **Responsiveness:** Compilation and simulation execute asynchronously outside the UI thread; UI remains responsive at 60 FPS target on mid-range Windows hardware.
- **Security:** Path sandboxing, no shell injection, OS keyring for API keys, clean child-process termination on stop/crash.
- **Portability & Data Safety:** Atomic file writes, SQLite WAL mode + backups, schema migrations with forward compatibility.

## 5. MVP Definition of Done

The MVP is complete **only** when the full 19-step end-to-end Windows workflow succeeds:
1. Install on Windows -> 2. Launch desktop app -> 3. Create project -> 4. Select Arduino Uno -> 5. Open 3D laboratory -> 6. Add breadboard -> 7. Add LED -> 8. Add resistor -> 9. Connect components -> 10. Validate circuit -> 11. Write C++ firmware -> 12. Compile real firmware via `arduino-cli` -> 13. Execute compiled `.hex` in isolated `avr8js` worker -> 14. Observe LED responding to firmware-controlled GPIO pin 13 -> 15. View real UART serial output (`LED ON` / `LED OFF`) -> 16. Pause, resume, stop, and reset simulation -> 17. Save project -> 18. Close app -> 19. Reopen project with full state intact.
