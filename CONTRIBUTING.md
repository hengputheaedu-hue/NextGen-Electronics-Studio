# Contributing to NEXTGEN Electronics Studio

Thank you for contributing to NEXTGEN Electronics Studio. All contributors (human and AI agents) must follow these engineering, Git, testing, and documentation standards.

## 1. Branching & Commit Standards

- Keep `main` stable, buildable, and passing all automated checks.
- Develop substantial features on descriptive feature branches (e.g., `feat/phase1-tauri-foundation`, `feat/circuit-validator`, `fix/serial-buffer-overflow`).
- Use clear, scoped Conventional Commits:
  - `feat(circuit): add voltage compatibility validation`
  - `fix(sim-avr8js): flush USART TX buffer on stop`
  - `docs(adr): record SQLite repository architecture`
  - `test(e2e): verify Arduino Uno LED blink GPIO state`
- Review `git status` and `git diff` prior to every commit.
- Never force-push shared branches, commit secrets/API keys, or commit large unoptimized raw 3D source files (`.blend`, uncompressed textures).

## 2. Code Quality Standards

- **TypeScript:** Strict mode (`strict: true`, no implicit `any`), explicit return types on public service APIs, runtime validation via Zod at IPC/file/MCP boundaries.
- **Rust:** Zero `unwrap()` / `expect()` in production command paths; return structured typed errors (`thiserror` + serializable error codes). Run `cargo fmt`, `cargo clippy -- -D warnings`, and `cargo test`.
- **React:** Keep business logic, validation, and I/O out of React components; place state in Zustand stores and external calls in typed service adapters.
- **3D Assets:** Optimize GLB/glTF assets (low draw calls, reasonable triangle budgets, consistent metric scale `1 unit = 1 mm` or `1 unit = 1 cm` per [3D-ENGINE-SPECIFICATION.md](docs/specifications/3D-ENGINE-SPECIFICATION.md)).

## 3. Licensing Rules

- Every new npm crate or Rust dependency must use an OSI-approved permissive license (MIT, Apache-2.0, BSD-2/3-Clause, ISC, Zlib, MPL-2.0 with care).
- Do **not** add GPL/AGPL libraries as compile-time or linked dependencies.
- External GPL executables (`arduino-cli`, `qemu`) may only be invoked out-of-process via stdio/gRPC/IPC.

## 4. Testing & Documentation Synchronization

- Every new schema, validator, Rust command, simulation adapter, or MCP tool requires accompanying unit and/or integration tests.
- Update the relevant specification in `docs/specifications/` and add an ADR in `docs/architecture/adr/` whenever making an architectural decision.
- Update `PROGRESS.md` at the completion of each milestone or phase.
