# NEXTGEN Electronics Studio

**Professional 3D Electronics Design, Microcontroller Programming & Hardware Simulation Desktop Application for Windows.**

NEXTGEN Electronics Studio is an offline-first Windows desktop engineering environment that combines an interactive 3D electronics laboratory, a synchronized 2D circuit editor, a Monaco-based C/C++ firmware IDE, real toolchain compilation, and genuine out-of-process microcontroller firmware simulation.

> **Current Phase:** Phase 0 (Research, Architecture, Specifications & Repository Preparation) — Complete. See [PROGRESS.md](PROGRESS.md) for live status and [docs/development/IMPLEMENTATION-ROADMAP.md](docs/development/IMPLEMENTATION-ROADMAP.md) for the phase plan.

## Key Capabilities (Planned & Phased)

- **Hybrid 3D + 2D Circuit Design:** Interactive Three.js / React Three Fiber 3D workbench synchronized with a React Flow 2D schematic/wiring editor over a single canonical circuit model.
- **Honest Capability Classification:** Every component and board declares an explicit capability level (`SIMULATABLE`, `PARTIALLY_SIMULATABLE`, `VISUAL_ONLY`, `UNSUPPORTED`). Visual-only demonstrations are never presented as firmware execution.
- **Real Firmware Compilation:** Local C/C++ firmware editing in offline-bundled Monaco Editor, compiled via external `arduino-cli` (and future PlatformIO) subprocesses with authentic compiler diagnostics.
- **Genuine Out-of-Process Simulation:** Adapter-based simulation framework executing real compiled firmware outside the main UI process:
  - **MVP (Arduino Uno / ATmega328P):** `avr8js` (MIT) running inside an isolated Node.js simulation worker managed by Rust.
  - **Extended Hardware (Phase 6):** Renode (MIT, STM32/RP2040), Espressif QEMU (GPLv2 external process, ESP32), and ngspice (BSD, analog circuits).
- **Offline-First Storage:** Local SQLite index (`rusqlite`) paired with portable, versioned project folders (`project.json`, `circuit.json`, `firmware/`).
- **Optional AI & Local MCP Server:** Gemini API (`@google/genai`) assistant and local stdio MCP server (`@modelcontextprotocol/sdk`) operating on the same canonical project model with explicit user confirmation before mutations. Core workflows require zero AI credentials or internet access.

## Repository Layout

```text
nextgen-electronics-studio/
├── apps/
│   ├── desktop/              # Tauri 2 desktop application (React/TS + src-tauri Rust backend)
│   └── mcp-server/           # Local Model Context Protocol server
├── simulation/
│   ├── core/                 # Simulation session orchestrator & shared runner logic
│   ├── adapters/             # Engine adapters (avr8js, renode, qemu, ngspice, visual-only)
│   ├── models/               # Peripheral behavioral models (LED, button, resistor, sensors)
│   └── workers/              # Isolated out-of-process simulation worker entrypoints
├── component-library/        # Canonical JSON component definitions by category
├── packages/
│   ├── project-schema/       # Versioned project.json schema & validators
│   ├── circuit-schema/       # Canonical circuit.json model & electrical validation engine
│   ├── component-schema/     # Component registry metadata & capability schemas
│   └── simulation-protocol/  # Typed IPC protocol between desktop, Rust, and sim workers
├── assets/                   # Optimized GLB/glTF 3D models, textures, and icons
├── docs/                     # Architecture, ADRs, specifications, database, API, roadmap
├── tests/                    # Integration & end-to-end test suites
├── scripts/                  # Build, asset validation, and tooling scripts
├── installer/                # Windows NSIS / MSI packaging assets
├── GEMINI.md                 # Engineering rules and multi-agent coordination guidelines
├── CONTRIBUTING.md           # Contribution, Git, and PR standards
└── PROGRESS.md               # Live cross-session progress tracker
```

## Documentation Index

### Architecture & Decisions
- [System Architecture](docs/architecture/SYSTEM-ARCHITECTURE.md)
- [Architecture Decision Records (ADRs)](docs/architecture/adr/)
- [Database Design](docs/database/DATABASE-DESIGN.md)
- [IPC & Simulation Protocol](docs/api/IPC-AND-SIMULATION-PROTOCOL.md)

### Technical Specifications
- [Product Requirements](docs/specifications/PRODUCT-REQUIREMENTS.md)
- [Project Schema Specification](docs/specifications/PROJECT-SCHEMA.md)
- [Component Library Specification](docs/specifications/COMPONENT-LIBRARY-SPECIFICATION.md)
- [3D Engine Specification](docs/specifications/3D-ENGINE-SPECIFICATION.md)
- [Circuit Engine Specification](docs/specifications/CIRCUIT-ENGINE-SPECIFICATION.md)
- [Firmware Toolchain Specification](docs/specifications/FIRMWARE-TOOLCHAIN-SPECIFICATION.md)
- [Simulation Engine Specification](docs/specifications/SIMULATION-ENGINE-SPECIFICATION.md)
- [MCP Server Specification](docs/specifications/MCP-SPECIFICATION.md)
- [Security Specification](docs/specifications/SECURITY-SPECIFICATION.md)

### Development & Delivery
- [Build & Installation Guide](docs/development/BUILD-AND-INSTALLATION.md)
- [Implementation Roadmap](docs/development/IMPLEMENTATION-ROADMAP.md)
- [Development Task Backlog](docs/development/TASK-BACKLOG.md)
- [Testing Strategy](docs/development/TESTING-STRATEGY.md)
- [Contributing Guide](CONTRIBUTING.md)
- [Project Progress Tracker](PROGRESS.md)

## Prerequisites (Windows 10 / 11 x64)

See [docs/development/BUILD-AND-INSTALLATION.md](docs/development/BUILD-AND-INSTALLATION.md) for verified installation instructions:
- Node.js 20+ (tested with Node 26.14.0 / npm 11.21.3)
- Rust toolchain (`rustup`, `stable-x86_64-pc-windows-msvc`)
- Microsoft Visual Studio C++ Build Tools ("Desktop development with C++") & Windows 10/11 SDK
- Microsoft Edge WebView2 Runtime (pre-installed on Windows 11)
- Arduino CLI (`arduino-cli`) with `arduino:avr` core (required for Phase 4+ real firmware compilation)

## License & Third-Party Compliance

Project source license to be finalized by repository owner prior to public distribution. Third-party toolchain and simulation engine boundaries (MIT, BSD, Apache-2.0, GPLv2/v3 external process isolation) are documented in [ADR-0003](docs/architecture/adr/ADR-0003-simulation-engine-adapter-strategy.md) and [ADR-0005](docs/architecture/adr/ADR-0005-firmware-toolchain-and-gpl-isolation.md).
