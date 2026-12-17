# Database Design — NEXTGEN Electronics Studio

**Engine:** SQLite 3 (bundled via Rust `rusqlite` crate)  
**Migrations:** `rusqlite_migration` (versioned via `PRAGMA user_version`)  
**Location:** `%APPDATA%\NextGenElectronicsStudio\studio.db`  
**Journal Mode:** `WAL` (Write-Ahead Logging), `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`

---

## 1. Storage Boundary: SQLite vs. Portable Project Files

To preserve full project portability while providing fast desktop search, indexing, recent history, and simulation telemetry, data is split cleanly across two persistence layers:

| Data Domain | Canonical Owner | SQLite Role |
| --- | --- | --- |
| Project definition (`project.json`) | Portable project directory | Indexed metadata cache (`projects`, `recent_projects`, `project_versions`) |
| Circuit graph (`circuit.json`) | Portable project directory | Optional synchronized snapshot/index (`project_components`, `circuit_connections`) for cross-project search & diagnostics |
| Firmware source files (`firmware/src/*`) | Portable project directory | File index & build metadata (`firmware_files`) — source text remains on disk |
| Component registry (`component-library/*.json`) | Bundled + custom JSON files | Hydrated relational catalog (`component_categories`, `component_definitions`, `component_pins`) for instant filtering |
| 3D GLB/glTF & Texture Assets | `assets/models/` & project `assets/` | Relative path references only — **never** stored as large BLOBs in SQLite |
| Simulation Sessions & Event Logs | SQLite | Authoritative history (`simulation_sessions`, `simulation_events`) with bounded retention |
| User Preferences & Toolchain Paths | SQLite | Authoritative (`user_settings`) |
| API Keys / Secrets | Windows Credential Manager (`keyring`) | **Never stored in SQLite** |

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    component_categories ||--o{ component_definitions : contains
    component_definitions ||--o{ component_pins : defines
    projects ||--o{ project_versions : tracks
    projects ||--o{ recent_projects : references
    projects ||--o{ project_components : indexes
    component_definitions ||--o{ project_components : instantiates
    projects ||--o{ circuit_connections : indexes
    projects ||--o{ firmware_files : indexes
    projects ||--o{ simulation_sessions : executes
    simulation_sessions ||--o{ simulation_events : emits
```

---

## 3. Initial Relational Schema (`001_initial.sql`)

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS user_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS component_categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    icon TEXT
);

CREATE TABLE IF NOT EXISTS component_definitions (
    id TEXT PRIMARY KEY,                 -- e.g. 'mcu.arduino.uno_r3'
    category_id TEXT NOT NULL REFERENCES component_categories(id),
    name TEXT NOT NULL,
    manufacturer TEXT,
    model_number TEXT,
    description TEXT NOT NULL,
    capability_status TEXT NOT NULL CHECK (
        capability_status IN ('SIMULATABLE', 'PARTIALLY_SIMULATABLE', 'VISUAL_ONLY', 'UNSUPPORTED')
    ),
    supported_engines_json TEXT NOT NULL DEFAULT '[]',
    electrical_props_json TEXT NOT NULL DEFAULT '{}',
    default_config_json TEXT NOT NULL DEFAULT '{}',
    model_3d_path TEXT,
    icon_path TEXT,
    docs_markdown TEXT,
    sim_model_ref TEXT,
    schema_version TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS component_pins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    component_id TEXT NOT NULL REFERENCES component_definitions(id) ON DELETE CASCADE,
    pin_id TEXT NOT NULL,                -- e.g. 'D13', 'GND_1', 'ANODE'
    label TEXT NOT NULL,
    pin_type TEXT NOT NULL,              -- 'digital', 'analog', 'pwm', 'power', 'ground', 'uart', 'i2c', 'spi', 'passive'
    voltage_nominal REAL,
    voltage_max REAL,
    max_current_ma REAL,
    position_3d_json TEXT NOT NULL,      -- [x, y, z] local mm offset
    position_2d_json TEXT NOT NULL,      -- {x, y, side}
    UNIQUE(component_id, pin_id)
);

CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,                 -- UUIDv7 matching project.json projectId
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    root_path TEXT NOT NULL UNIQUE,      -- Local directory path (machine-local index only)
    board_component_id TEXT NOT NULL,
    schema_version TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_opened_at TEXT
);

CREATE TABLE IF NOT EXISTS project_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    version_label TEXT NOT NULL,
    summary TEXT,
    snapshot_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recent_projects (
    project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    last_opened_at TEXT NOT NULL,
    pinned INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS project_components (
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    instance_id TEXT NOT NULL,
    component_id TEXT NOT NULL REFERENCES component_definitions(id),
    label TEXT NOT NULL,
    properties_json TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (project_id, instance_id)
);

CREATE TABLE IF NOT EXISTS circuit_connections (
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    connection_id TEXT NOT NULL,
    from_instance_id TEXT NOT NULL,
    from_pin_id TEXT NOT NULL,
    to_instance_id TEXT NOT NULL,
    to_pin_id TEXT NOT NULL,
    net_name TEXT,
    signal_type TEXT NOT NULL,
    PRIMARY KEY (project_id, connection_id)
);

CREATE TABLE IF NOT EXISTS firmware_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    relative_path TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'cpp',
    content_hash TEXT,
    updated_at TEXT NOT NULL,
    UNIQUE(project_id, relative_path)
);

CREATE TABLE IF NOT EXISTS simulation_sessions (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    mode TEXT NOT NULL CHECK (mode IN ('firmware', 'visual')),
    engine_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('running', 'paused', 'stopped', 'completed', 'error')),
    started_at TEXT NOT NULL,
    ended_at TEXT,
    summary_json TEXT
);

CREATE TABLE IF NOT EXISTS simulation_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES simulation_sessions(id) ON DELETE CASCADE,
    sim_time_us INTEGER NOT NULL,
    event_type TEXT NOT NULL,            -- 'gpio', 'serial', 'peripheral', 'warning', 'error'
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_projects_last_opened ON projects(last_opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_sim_sessions_project ON simulation_sessions(project_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_sim_events_session ON simulation_events(session_id, sim_time_us);
```

---

## 4. Repository Architecture, Integrity & Backups

- **Repository Layer (`apps/desktop/src-tauri/src/db/`):**
  - `DatabaseManager` owns a `Mutex<Connection>` (or `r2d2_sqlite` pool if concurrent reads grow) wrapped behind typed repositories: `ProjectRepository`, `ComponentRepository`, `SettingsRepository`, `SimulationLogRepository`.
  - Frontend React code never sends raw SQL strings; all persistence flows through strongly typed Tauri commands.
- **Integrity & Recovery:**
  - Startup runs `PRAGMA quick_check;` and applies pending `rusqlite_migration` migrations transactionally.
  - Prior to any migration upgrade, `DatabaseManager` creates a timestamped copy using SQLite's online backup API (`studio.db.bak.<timestamp>`), retaining the last 5 backups.
- **Retention & Pruning:**
  - `simulation_events` is capped (default: latest 20 sessions / 50,000 events) to prevent unbounded database growth during high-frequency GPIO toggling.
