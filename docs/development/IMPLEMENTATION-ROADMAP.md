# Implementation Roadmap — NEXTGEN Electronics Studio

This roadmap sequences delivery into 9 incremental phases with clear dependency gates and verification criteria.

---

## Phase Dependency Graph

```mermaid
flowchart LR
    P0["Phase 0: Research, Architecture & Docs"] --> P1["Phase 1: Tauri 2 Desktop & SQLite Foundation"]
    P1 --> P2["Phase 2: 3D Electronics Laboratory"]
    P1 --> P3["Phase 3: Component Registry & 2D/3D Circuit Engine"]
    P2 --> P3
    P1 --> P4["Phase 4: Offline Monaco IDE & Arduino CLI"]
    P3 --> P5["Phase 5: Out-of-Process AVR8 Simulation (MVP Gate)"]
    P4 --> P5
    P5 --> P6["Phase 6: Extended Hardware (ESP32, Renode, ngspice)"]
    P3 --> P7["Phase 7: Optional Gemini AI & Local MCP Server"]
    P5 --> P7
    P6 --> P8["Phase 8: Quality, Security, Perf & Windows Installer"]
    P7 --> P8
```

---

## Detailed Phase Breakdown

### Phase 0: Research, Architecture & Preparation *(Current — Complete)*
- Environment audit on Windows 11 x64.
- Stack compatibility & simulation engine licensing verification.
- System architecture, 6 ADRs, database design, and all 17+ technical specifications.
- Monorepo workspace skeleton, shared schema package foundations, `GEMINI.md`, `PROGRESS.md`, and Git initialization.

### Phase 1: Desktop Foundation *(Complexity: Medium)*
- **Prerequisites:** Rust (`rustup`, `stable-x86_64-pc-windows-msvc`) + Visual Studio C++ Build Tools installed.
- Scaffold Tauri 2 + React 19 + TypeScript + Vite 6 + Tailwind 4 + React Router 7 + Zustand 5 in `apps/desktop`.
- Implement Rust SQLite repository (`rusqlite` + `rusqlite_migration`), `path_guard` security module, and portable project CRUD (`project.json`, `circuit.json`, `firmware/src/main.cpp`).
- Build engineering IDE application shell (top toolbar, collapsible sidebars, bottom panel, status bar, dark/light themes, Welcome Dashboard, New Project Wizard, Project/App Settings).
- **Exit Gate:** Create, list, open, edit metadata, save, close, and reopen projects on Windows; `cargo test` + `vitest` pass.

### Phase 2: 3D Electronics Laboratory *(Complexity: High)*
- Integrate Three.js + `@react-three/fiber` v9 + `@react-three/drei` v10.
- Build metric (`1 unit = 1 mm`) workbench grid with `2.54 mm` snapping, OrbitControls, camera presets, and workspace reset.
- Implement component drag-and-drop placement, selection, XZ movement, 90° Y rotation, deletion, undo/redo, and interactive pin markers.
- Build realistic PBR/GLB assemblies for MVP parts (Arduino Uno R3, 830-pt breadboard, 5mm LED, axial resistor with color bands, tactile button, potentiometer) replacing early primitives.
- **Exit Gate:** Smooth 3D placement/manipulation persisted to `circuit.json` and restored accurately on reload.

### Phase 3: Component Registry & Hybrid Circuit Engine *(Complexity: High)*
- Populate canonical `component-library/` definitions with verified pin coordinates, electrical specs, and explicit `capabilityStatus` badges.
- Build netlist resolver (including breadboard internal buses) and standalone electrical validator (`packages/circuit-schema`).
- Integrate `@xyflow/react` 2D Circuit Editor synchronized live with 3D Laboratory via the single canonical Zustand `CircuitDocument`.
- Implement 3D Catmull-Rom jumper wires and interactive pin-to-pin wiring in both 2D and 3D views.
- **Exit Gate:** Wiring in 2D updates 3D instantaneously (and vice versa); validator detects shorts, over-voltage, invalid pins, and missing LED resistors.

### Phase 4: Firmware IDE & Real Compilation *(Complexity: Medium)*
- Bundle `monaco-editor` + `@monaco-editor/react` locally via Vite `?worker` (verified zero network/CDN calls).
- Implement project firmware explorer (`firmware/src`, `include`, `libraries`), multi-tab editing, templates, and Hardware/Toolchain Manager screen.
- Implement Rust `ArduinoCliToolchain` adapter with Windows Job Objects, timeout enforcement, JSON error mapping to Monaco markers, and real Build Output streaming.
- **Exit Gate:** Real `arduino-cli` compilation of Arduino Uno C++ code produces verified `.hex`/`.elf` artifacts and surfaces real syntax errors accurately.

### Phase 5: Firmware Simulation — **MVP Gate** *(Complexity: Very High)*
- Implement `packages/simulation-protocol` NDJSON protocol and Rust `SimulationSupervisor` with Job Object lifecycle & watchdog.
- Build isolated Node.js `avr8js` simulation worker (`simulation/workers/avr8-worker`) executing compiled ATmega328P `.hex` binaries.
- Implement peripheral models: Resistor + LED (Ohm's law current/brightness + over-current warnings), Push Button (interactive 3D click + pullup), Potentiometer (ADC voltage), and USART Serial Monitor (TX/RX).
- Wire live 60 Hz transient visual bridge to 3D Laboratory + GPIO Inspector + Pause/Resume/Stop/Reset controls + explicit Visual vs. Firmware mode banner.
- **Exit Gate:** Full 19-step MVP Definition of Done verified end-to-end with automated integration & E2E tests.

### Phase 6: Extended Hardware & Additional Engines *(Complexity: Very High)*
- Add Arduino Mega, Arduino Nano (`avr8js`), ESP32 DevKit (`QemuEsp32Adapter` external process), Raspberry Pi Pico & STM32 (`RenodeAdapter`), and ngspice analog subcircuit adapter (`NgspiceAdapter`).
- Add Servo (PWM), Buzzer, RGB LED, HC-SR04 Ultrasonic, DHT11/22, LCD 16x2, OLED SSD1306 (I2C), and PlatformIO toolchain option.
- Promote each component from `VISUAL_ONLY` to `SIMULATABLE` only after passing hardware-behavior integration tests.

### Phase 7: Optional AI Assistant & Local MCP Server *(Complexity: Medium-High)*
- Implement `apps/mcp-server` (`@modelcontextprotocol/sdk` + `zod` over stdio) reusing canonical packages with initial 7 tools + permission boundaries.
- Integrate optional Gemini provider (`@google/genai`) with Windows Credential Manager API key storage, diff preview, circuit validation check, and mandatory user confirmation before apply.
- **Exit Gate:** Core app verified 100% functional offline with no AI key; MCP tool integration tests pass.

### Phase 8: Quality, Security, Performance & Windows Release *(Complexity: High)*
- Performance profiling on mid-range Windows GPU/CPU (3D draw calls, worker CPU/memory budgets, large circuit stress test).
- Full security audit (path traversal, subprocess sanitization, Tauri capability lock-down, licensing attribution notices).
- Automated E2E suite, NSIS (`.exe`) and MSI (`.msi`) Windows installer builds, clean-VM install verification, and release documentation.
