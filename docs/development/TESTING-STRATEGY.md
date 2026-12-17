# Testing Strategy — NEXTGEN Electronics Studio

**Goal:** Continuously verify real application behavior — electrical logic, persistence, compilation, firmware execution, 3D/2D sync, and security — never reporting unexecuted or mocked pass results.

---

## 1. Test Pyramid & Tooling

| Layer | Scope | Tooling | Execution Cadence |
| --- | --- | --- | --- |
| **Unit Tests (TypeScript)** | `project-schema`, `circuit-schema` (netlist + validator), `component-schema`, `simulation-protocol`, Zustand store commands, peripheral math models (LED/resistor/button/potentiometer). | **Vitest** | Every commit / phase gate |
| **Unit Tests (Rust)** | SQLite migrations & repositories (`rusqlite` in-memory/temp DB), `path_guard` traversal prevention, project CRUD atomic writes, compiler diagnostic parser, Job Object cleanup. | **`cargo test`** | Every commit / phase gate |
| **Integration Tests** | Real `arduino-cli` compilation of Blink firmware -> `.hex` verification; isolated `avr8js` worker spawning -> real ATmega328P `.hex` execution verifying pin 13 toggles HIGH/LOW and USART emits `"LED ON"` / `"LED OFF"`; MCP server stdio tool calls. | **Vitest + Node child_process / `cargo test --test '*'` ** | Phase 4, 5, 7 gates & CI |
| **UI Component & Workflow Tests** | Project dashboard creation, 2D/3D synchronization, pin wiring, Monaco editing, simulation controls, save/reopen state round-trip. | **Vitest + React Testing Library** (+ Playwright/WebDriverIO Tauri E2E in Phase 8) | Phase 1–8 gates |
| **End-to-End (E2E) MVP Test** | Full 19-step MVP verification (Section 22 of PRD): Create Arduino Uno project -> breadboard + LED + resistor -> wire -> validate -> write C++ -> real compile -> real `avr8js` sim -> assert LED brightness matches pin 13 & serial output matches -> pause/resume/stop/reset -> save -> reopen. | Automated E2E harness + Windows manual installer verification | Phase 5 & Phase 8 Release Gate |

---

## 2. Authenticity & Non-Mocking Rules

1. **No Fake Compilers or Simulators in Integration/E2E Tests:** Integration tests for Phase 4 and Phase 5 MUST compile real C++ firmware via `arduino-cli` and execute the resulting `.hex` binary inside the real `avr8js` worker process.
2. **Explicit Environment Preconditions:** If an external binary (`arduino-cli`) is absent on a developer machine, the integration test MUST clearly report `SKIPPED (missing arduino-cli)` or fail the release gate — never silently stub a green pass.
3. **Security Regression Suite:** Every path traversal vector (`../`, `..\\`, absolute paths, symlink escapes, UNC paths) and malformed JSON payload MUST have dedicated Rust unit tests asserting rejection.

---

## 3. Phase Verification Gates

Before marking any phase complete in `PROGRESS.md`, run and record exact outputs of:
- `npm run typecheck`
- `npm run test` (Vitest)
- `cargo test` (in `apps/desktop/src-tauri`, once Phase 1 Rust toolchain is active)
- `cargo clippy -- -D warnings`
- Phase-specific integration / E2E verification commands.
