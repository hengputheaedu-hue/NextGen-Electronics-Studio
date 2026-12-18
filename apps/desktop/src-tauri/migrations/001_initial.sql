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
    id TEXT PRIMARY KEY,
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
    pin_id TEXT NOT NULL,
    label TEXT NOT NULL,
    pin_type TEXT NOT NULL,
    voltage_nominal REAL,
    voltage_max REAL,
    max_current_ma REAL,
    position_3d_json TEXT NOT NULL,
    position_2d_json TEXT NOT NULL,
    UNIQUE(component_id, pin_id)
);

CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    root_path TEXT NOT NULL UNIQUE,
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
    component_id TEXT NOT NULL,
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
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_projects_last_opened ON projects(last_opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_sim_sessions_project ON simulation_sessions(project_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_sim_events_session ON simulation_events(session_id, sim_time_us);
