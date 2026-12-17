# GEMINI.md — Engineering Rules & Agent Coordination

This document defines the mandatory technical standards, architectural invariants, and multi-agent operating rules for **NEXTGEN Electronics Studio**.

## 1. Core Engineering Invariants

1. **Single Canonical Data Model:** `packages/project-schema` and `packages/circuit-schema` define the sole source of truth for projects, components, pins, 3D transforms, and electrical connections. Never create divergent circuit models in the 3D scene, 2D editor, Rust backend, simulation worker, or MCP server.
2. **Honest Simulation Semantics:** Every component and microcontroller MUST expose an explicit `capabilityStatus`: `SIMULATABLE`, `PARTIALLY_SIMULATABLE`, `VISUAL_ONLY`, or `UNSUPPORTED`. Never present visual animation as compiled firmware execution, and never mock compiler success in production paths.
3. **Offline-First Desktop Execution:** Core project creation, 2D/3D editing, Monaco editing (bundled locally via Vite workers, zero CDN), local compilation, and Arduino Uno firmware simulation MUST function with zero internet connectivity and zero AI credentials.
4. **Process Isolation & Security:**
   - Never execute untrusted firmware, compilers (`arduino-cli`), or simulation engines inside the main Tauri UI or webview thread.
   - All external tools run as managed child processes with explicit timeouts, memory/output bounds, sanitized arguments (no `cmd.exe /c` shell interpolation), and canonicalized path confinement.
   - Never hardcode or commit API keys; store optional Gemini keys only in Windows Credential Manager (OS keyring).
5. **Licensing Boundary Compliance:**
   - **Permissive core dependencies only** inside the compiled application binary (MIT, Apache-2.0, BSD, ISC, Zlib).
   - **GPLv2 / GPLv3 tools** (`arduino-cli`, `qemu-system-*`, `simavr`) MUST only be invoked as completely separate external executables over stdio/IPC — never statically/dynamically linked or imported as libraries.
6. **Separation of Concerns:** Keep electrical validation, file persistence, SQLite queries, compiler orchestration, and simulation stepping outside React components.

## 2. Technology Baseline

| Layer | Approved Choice | Notes |
| --- | --- | --- |
| Desktop Shell | Tauri 2 (Rust) | Windows 10/11 x64 primary target; NSIS + MSI bundles |
| Frontend | React 19, TypeScript 5, Vite 6, React Router 7, Zustand 5, Tailwind CSS 4 | Strict TypeScript (`strict: true`) |
| 3D Engine | Three.js, `@react-three/fiber` v9, `@react-three/drei` v10 | Match R3F v9 to React 19 |
| 2D Circuit Editor | `@xyflow/react` v12+ | Driven by canonical `CircuitModel` |
| Firmware Editor | `monaco-editor` + `@monaco-editor/react` | Offline Vite `?worker` bundling only |
| Local Database | `rusqlite` (bundled SQLite) + `rusqlite_migration` | Rust repository layer; WAL mode |
| Firmware Toolchain | External `arduino-cli` subprocess (MVP); PlatformIO (Phase 6) | Real compiler diagnostics |
| MVP Simulator | `avr8js` (MIT) in isolated Node.js worker process | Real ATmega328P `.hex` execution |
| Extended Simulators | Renode (MIT), Espressif QEMU (GPLv2 external), ngspice (BSD) | Phase 6 adapters |
| Optional AI & MCP | `@google/genai`, `@modelcontextprotocol/sdk` + `zod` (stdio) | Confirmation required before project mutations |
| Monorepo Tooling | npm workspaces + Cargo workspace | Zero extra global package managers required |

## 3. Multi-Agent Coordination Rules

When delegating work across specialized agents (Architect, Desktop/Rust, Frontend, 3D Engineer, Circuit Engineer, Simulation Engineer, AI/MCP Engineer, QA Engineer):

1. **Contract-First Sequencing:** Shared schemas (`packages/*`) and Rust/IPC contracts MUST be finalized and committed before parallel implementation begins.
2. **Disjoint File Ownership:** Assign non-overlapping directories per agent to avoid merge conflicts:
   - Architect: `docs/`, `packages/`
   - Desktop/Rust: `apps/desktop/src-tauri/`
   - Frontend: `apps/desktop/src/{app,components,features,stores,services}/`
   - 3D Engineer: `apps/desktop/src/scene3d/`, `assets/`
   - Circuit Engineer: `packages/circuit-schema/`, `packages/component-schema/`, `component-library/`
   - Simulation Engineer: `simulation/`
   - AI/MCP Engineer: `apps/mcp-server/`, `apps/desktop/src/features/ai/`
   - QA Engineer: `tests/` and module test suites
3. **Mandatory Handoff Report:** Every agent completion report MUST list: files changed, architectural decisions or assumptions, exact tests run with real pass/fail output, and remaining blockers.
4. **No Silent Architecture Drift:** Agents must not invent undocumented APIs, change approved ADRs without Architect review, or skip failing tests.

## 4. Verification & Git Rules

- Never claim a test passed unless executed directly in the current session.
- Never replace real functionality with mocks in production code paths.
- Inspect `git status` and `git diff` before every commit; never force-push or push to a remote without explicit user permission.
- Keep `PROGRESS.md` updated at the end of every phase or significant milestone.
