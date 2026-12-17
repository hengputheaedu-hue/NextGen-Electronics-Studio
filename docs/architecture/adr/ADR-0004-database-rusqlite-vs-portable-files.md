# ADR-0004: Local Database (`rusqlite`) vs. Portable Project Directories

- **Status:** Accepted
- **Date:** 2026-12-18

## Context
Tauri 2 supports both `tauri-plugin-sql` (SQLx with direct frontend SQL queries) and native Rust `rusqlite` with `rusqlite_migration`. Additionally, user electronics projects must remain portable folders independent of installation paths.

## Decision
1. Use **`rusqlite` (with `bundled` SQLite) + `rusqlite_migration`** exclusively inside the Rust backend (`apps/desktop/src-tauri/src/db/`) behind typed Repository/Service traits exposed as Tauri commands. Frontend code never executes raw SQL.
2. Store **portable user data** (`project.json`, `circuit.json`, `firmware/`, `simulation/configuration.json`) in the project directory on disk using atomic writes.
3. Store **application-local index & runtime metadata** (recent projects, project metadata cache, hydrated component catalog, simulation session history, user settings) in `%APPDATA%\NextGenElectronicsStudio\studio.db` (WAL mode + pre-migration online backups).
4. Never store large 3D GLB binaries or API secrets inside SQLite (GLBs live on disk; secrets live in Windows Credential Manager).

## Consequences
- **Positive:** Enforces strict separation between UI and persistence, guarantees portable user projects, gives full access to SQLite WAL/backup/integrity PRAGMAs, and avoids SQLx async complexity for local embedded SQLite.
- **Negative:** Requires writing typed Rust Tauri commands for repository operations (acceptable and desirable for type safety and security).
