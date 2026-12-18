use crate::error::{StudioError, StudioResult};
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use rusqlite_migration::{Migrations, M};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

const MIGRATION_001: &str = include_str!("../../migrations/001_initial.sql");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRecord {
    pub id: String,
    pub name: String,
    pub description: String,
    pub root_path: String,
    pub board_component_id: String,
    pub schema_version: String,
    pub created_at: String,
    pub updated_at: String,
    pub last_opened_at: Option<String>,
    pub pinned: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectVersionRecord {
    pub id: i64,
    pub project_id: String,
    pub version_label: String,
    pub summary: Option<String>,
    pub snapshot_hash: String,
    pub created_at: String,
}

pub struct DatabaseManager {
    conn: Mutex<Connection>,
    db_path: Option<PathBuf>,
}

impl DatabaseManager {
    pub fn open_file(db_path: &Path) -> StudioResult<Self> {
        if let Some(parent) = db_path.parent() {
            fs::create_dir_all(parent)?;
        }

        let mut conn = Connection::open(db_path)?;
        Self::configure_pragmas(&conn)?;

        let migrations = Self::migrations();
        let current_version: i64 = conn.query_row("PRAGMA user_version;", [], |row| row.get(0))?;
        if db_path.exists() && current_version > 0 && (current_version as usize) < 1 {
            Self::backup_database(&conn, db_path)?;
        }

        migrations
            .to_latest(&mut conn)
            .map_err(|e| StudioError::Database(format!("Migration failed: {e}")))?;

        Self::verify_integrity(&conn)?;
        Self::seed_default_categories(&conn)?;

        Ok(Self {
            conn: Mutex::new(conn),
            db_path: Some(db_path.to_path_buf()),
        })
    }

    #[cfg(test)]
    pub fn open_in_memory() -> StudioResult<Self> {
        let mut conn = Connection::open_in_memory()?;
        Self::configure_pragmas(&conn)?;
        Self::migrations()
            .to_latest(&mut conn)
            .map_err(|e| StudioError::Database(format!("Migration failed: {e}")))?;
        Self::seed_default_categories(&conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
            db_path: None,
        })
    }

    fn migrations() -> Migrations<'static> {
        Migrations::new(vec![M::up(MIGRATION_001)])
    }

    fn configure_pragmas(conn: &Connection) -> StudioResult<()> {
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.busy_timeout(Duration::from_secs(5))?;
        Ok(())
    }

    fn verify_integrity(conn: &Connection) -> StudioResult<()> {
        let result: String = conn.query_row("PRAGMA quick_check;", [], |row| row.get(0))?;
        if result.eq_ignore_ascii_case("ok") {
            Ok(())
        } else {
            Err(StudioError::Database(format!(
                "SQLite quick_check failed: {result}"
            )))
        }
    }

    pub fn backup_now(&self) -> StudioResult<Option<PathBuf>> {
        let Some(ref path) = self.db_path else {
            return Ok(None);
        };
        let conn = self.lock_conn()?;
        let backup_path = Self::backup_database(&conn, path)?;
        Ok(Some(backup_path))
    }

    fn backup_database(conn: &Connection, db_path: &Path) -> StudioResult<PathBuf> {
        let ts = Utc::now().format("%Y%m%dT%H%M%SZ");
        let backup_path = db_path.with_extension(format!("db.bak.{ts}"));
        let mut dst = Connection::open(&backup_path)?;
        {
            let backup = rusqlite::backup::Backup::new(conn, &mut dst)?;
            backup.run_to_completion(5, Duration::from_millis(25), None)?;
        }
        Ok(backup_path)
    }

    fn seed_default_categories(conn: &Connection) -> StudioResult<()> {
        let categories = [
            ("microcontrollers", "Microcontrollers", 1, "cpu"),
            ("breadboards", "Breadboards & Power", 2, "grid"),
            ("actuators", "Actuators & LEDs", 3, "lightbulb"),
            ("passive-components", "Passive Components", 4, "circuit-board"),
            ("sensors", "Sensors", 5, "radar"),
            ("displays", "Displays", 6, "monitor"),
        ];
        for (id, name, sort_order, icon) in categories {
            conn.execute(
                "INSERT OR IGNORE INTO component_categories (id, name, sort_order, icon) VALUES (?1, ?2, ?3, ?4)",
                params![id, name, sort_order, icon],
            )?;
        }
        Ok(())
    }

    fn lock_conn(&self) -> StudioResult<std::sync::MutexGuard<'_, Connection>> {
        self.conn
            .lock()
            .map_err(|_| StudioError::Database("SQLite connection mutex poisoned.".into()))
    }

    pub fn upsert_project(&self, record: &ProjectRecord) -> StudioResult<()> {
        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT INTO projects (
                id, name, description, root_path, board_component_id, schema_version,
                created_at, updated_at, last_opened_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                description = excluded.description,
                root_path = excluded.root_path,
                board_component_id = excluded.board_component_id,
                schema_version = excluded.schema_version,
                updated_at = excluded.updated_at,
                last_opened_at = COALESCE(excluded.last_opened_at, projects.last_opened_at)",
            params![
                record.id,
                record.name,
                record.description,
                record.root_path,
                record.board_component_id,
                record.schema_version,
                record.created_at,
                record.updated_at,
                record.last_opened_at,
            ],
        )?;

        if let Some(ref opened) = record.last_opened_at {
            conn.execute(
                "INSERT INTO recent_projects (project_id, last_opened_at, pinned)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(project_id) DO UPDATE SET last_opened_at = excluded.last_opened_at",
                params![record.id, opened, if record.pinned { 1 } else { 0 }],
            )?;
        }
        Ok(())
    }

    pub fn record_project_version(
        &self,
        project_id: &str,
        version_label: &str,
        summary: Option<&str>,
        snapshot_hash: &str,
    ) -> StudioResult<()> {
        let conn = self.lock_conn()?;
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO project_versions (project_id, version_label, summary, snapshot_hash, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![project_id, version_label, summary, snapshot_hash, now],
        )?;
        Ok(())
    }

    pub fn list_projects(&self) -> StudioResult<Vec<ProjectRecord>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT p.id, p.name, p.description, p.root_path, p.board_component_id,
                    p.schema_version, p.created_at, p.updated_at, p.last_opened_at,
                    COALESCE(r.pinned, 0) AS pinned
             FROM projects p
             LEFT JOIN recent_projects r ON r.project_id = p.id
             ORDER BY pinned DESC, COALESCE(p.last_opened_at, p.updated_at) DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(ProjectRecord {
                id: row.get(0)?,
                name: row.get(1)?,
                description: row.get(2)?,
                root_path: row.get(3)?,
                board_component_id: row.get(4)?,
                schema_version: row.get(5)?,
                created_at: row.get(6)?,
                updated_at: row.get(7)?,
                last_opened_at: row.get(8)?,
                pinned: row.get::<_, i64>(9)? != 0,
            })
        })?;

        let mut results = Vec::new();
        for row in rows {
            results.push(row?);
        }
        Ok(results)
    }

    pub fn get_project_by_id(&self, project_id: &str) -> StudioResult<Option<ProjectRecord>> {
        let conn = self.lock_conn()?;
        let row = conn
            .query_row(
                "SELECT p.id, p.name, p.description, p.root_path, p.board_component_id,
                        p.schema_version, p.created_at, p.updated_at, p.last_opened_at,
                        COALESCE(r.pinned, 0) AS pinned
                 FROM projects p
                 LEFT JOIN recent_projects r ON r.project_id = p.id
                 WHERE p.id = ?1",
                params![project_id],
                |row| {
                    Ok(ProjectRecord {
                        id: row.get(0)?,
                        name: row.get(1)?,
                        description: row.get(2)?,
                        root_path: row.get(3)?,
                        board_component_id: row.get(4)?,
                        schema_version: row.get(5)?,
                        created_at: row.get(6)?,
                        updated_at: row.get(7)?,
                        last_opened_at: row.get(8)?,
                        pinned: row.get::<_, i64>(9)? != 0,
                    })
                },
            )
            .optional()?;
        Ok(row)
    }

    pub fn delete_project_index(&self, project_id: &str) -> StudioResult<bool> {
        let conn = self.lock_conn()?;
        let affected = conn.execute("DELETE FROM projects WHERE id = ?1", params![project_id])?;
        Ok(affected > 0)
    }

    pub fn get_all_settings(&self) -> StudioResult<HashMap<String, serde_json::Value>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare("SELECT key, value_json FROM user_settings")?;
        let rows = stmt.query_map([], |row| {
            let key: String = row.get(0)?;
            let raw: String = row.get(1)?;
            Ok((key, raw))
        })?;
        let mut map = HashMap::new();
        for item in rows {
            let (key, raw) = item?;
            let val: serde_json::Value = serde_json::from_str(&raw)?;
            map.insert(key, val);
        }
        Ok(map)
    }

    pub fn set_setting(&self, key: &str, value: &serde_json::Value) -> StudioResult<()> {
        if key.trim().is_empty() {
            return Err(StudioError::Validation("Setting key cannot be empty.".into()));
        }
        let conn = self.lock_conn()?;
        let now = Utc::now().to_rfc3339();
        let raw = serde_json::to_string(value)?;
        conn.execute(
            "INSERT INTO user_settings (key, value_json, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
            params![key, raw, now],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tempfile::tempdir;

    #[test]
    fn runs_migrations_and_persists_projects_and_settings() {
        let db = DatabaseManager::open_in_memory().unwrap();
        let now = Utc::now().to_rfc3339();
        let rec = ProjectRecord {
            id: "proj-1".into(),
            name: "Blink Test".into(),
            description: "Uno LED".into(),
            root_path: "C:/Projects/Blink-Test".into(),
            board_component_id: "mcu.arduino.uno_r3".into(),
            schema_version: "1.0.0".into(),
            created_at: now.clone(),
            updated_at: now.clone(),
            last_opened_at: Some(now),
            pinned: false,
        };
        db.upsert_project(&rec).unwrap();

        let list = db.list_projects().unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].name, "Blink Test");

        db.set_setting("theme", &json!("dark")).unwrap();
        let settings = db.get_all_settings().unwrap();
        assert_eq!(settings.get("theme"), Some(&json!("dark")));

        assert!(db.delete_project_index("proj-1").unwrap());
        assert!(db.list_projects().unwrap().is_empty());
    }

    #[test]
    fn file_database_creates_wal_and_online_backup() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("studio.db");
        let db = DatabaseManager::open_file(&db_path).unwrap();
        db.set_setting("gridSnapMm", &json!(2.54)).unwrap();

        let backup = db.backup_now().unwrap().unwrap();
        assert!(backup.exists());
    }
}
