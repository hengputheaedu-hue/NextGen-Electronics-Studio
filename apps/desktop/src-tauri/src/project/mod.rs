use crate::db::{DatabaseManager, ProjectRecord};
use crate::error::{StudioError, StudioResult};
use crate::security::path_guard::{
    atomic_write_string, resolve_safe_relative_path, slugify_project_name,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

const DEFAULT_ARDUINO_UNO_MAIN_CPP: &str = r#"#include <Arduino.h>

void setup() {
    pinMode(13, OUTPUT);
    Serial.begin(9600);
}

void loop() {
    digitalWrite(13, HIGH);
    Serial.println("LED ON");
    delay(1000);
    digitalWrite(13, LOW);
    Serial.println("LED OFF");
    delay(1000);
}
"#;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoardConfiguration {
    pub component_id: String,
    pub fqbn: String,
    pub architecture: String,
    pub mcu: String,
    pub clock_hz: u64,
    pub logic_voltage: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FirmwareConfiguration {
    pub toolchain: String,
    pub entry_file: String,
    pub source_files: Vec<String>,
    pub include_dirs: Vec<String>,
    pub libraries: Vec<String>,
    pub build_flags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SimulationCapabilitiesSummary {
    pub firmware_execution: bool,
    pub gpio: bool,
    pub uart_serial: bool,
    pub pwm: bool,
    pub adc: bool,
    pub analog_spice: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SimulationConfiguration {
    pub default_mode: String,
    pub preferred_engine: String,
    pub capabilities: SimulationCapabilitiesSummary,
    pub serial_baud_rate: u32,
    pub config_file: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDocument {
    pub schema_version: String,
    pub project_id: String,
    pub name: String,
    pub description: String,
    pub created_at: String,
    pub updated_at: String,
    pub app_version: String,
    pub board: BoardConfiguration,
    pub firmware: FirmwareConfiguration,
    pub simulation: SimulationConfiguration,
    pub circuit_file: String,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateProjectRequest {
    pub name: String,
    pub description: String,
    pub parent_dir: String,
    pub board: BoardConfiguration,
    pub preferred_engine: String,
    pub firmware_execution_supported: bool,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedProjectWorkspace {
    pub root_path: String,
    pub project: ProjectDocument,
    pub circuit: Value,
    pub firmware_entry_content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveProjectRequest {
    pub root_path: String,
    pub project: ProjectDocument,
    pub circuit: Value,
    pub firmware_entry_content: String,
}

pub struct ProjectService;

impl ProjectService {
    pub fn create_project(
        db: &DatabaseManager,
        req: CreateProjectRequest,
    ) -> StudioResult<LoadedProjectWorkspace> {
        let slug = slugify_project_name(&req.name)?;
        let parent = PathBuf::from(&req.parent_dir);
        fs::create_dir_all(&parent)?;
        let project_root = parent.join(&slug);
        if project_root.exists() {
            return Err(StudioError::ProjectAlreadyExists(
                project_root.to_string_lossy().into_owned(),
            ));
        }

        // Create portable directory structure
        for sub in [
            "firmware/src",
            "firmware/include",
            "firmware/libraries",
            "assets/custom-models",
            "simulation",
            "documentation",
            "logs",
        ] {
            fs::create_dir_all(project_root.join(sub))?;
        }

        let now = Utc::now().to_rfc3339();
        let project_id = uuid::Uuid::now_v7().to_string();
        let is_avr = req.board.architecture.eq_ignore_ascii_case("avr");

        let project = ProjectDocument {
            schema_version: "1.0.0".into(),
            project_id: project_id.clone(),
            name: req.name.trim().to_string(),
            description: req.description.trim().to_string(),
            created_at: now.clone(),
            updated_at: now.clone(),
            app_version: APP_VERSION.into(),
            board: req.board.clone(),
            firmware: FirmwareConfiguration {
                toolchain: "arduino-cli".into(),
                entry_file: "firmware/src/main.cpp".into(),
                source_files: vec!["firmware/src/main.cpp".into()],
                include_dirs: vec!["firmware/include".into()],
                libraries: vec![],
                build_flags: vec![],
            },
            simulation: SimulationConfiguration {
                default_mode: if req.firmware_execution_supported {
                    "firmware".into()
                } else {
                    "visual".into()
                },
                preferred_engine: req.preferred_engine,
                capabilities: SimulationCapabilitiesSummary {
                    firmware_execution: req.firmware_execution_supported,
                    gpio: req.firmware_execution_supported,
                    uart_serial: req.firmware_execution_supported,
                    pwm: is_avr && req.firmware_execution_supported,
                    adc: is_avr && req.firmware_execution_supported,
                    analog_spice: false,
                },
                serial_baud_rate: 9600,
                config_file: "simulation/configuration.json".into(),
            },
            circuit_file: "circuit.json".into(),
            tags: req.tags,
        };

        let circuit = serde_json::json!({
            "schemaVersion": "1.0.0",
            "units": "mm",
            "components": [
                {
                    "instanceId": "mcu-1",
                    "componentId": req.board.component_id,
                    "label": "U1",
                    "transform3d": { "position": [0, 0, 0], "rotation": [0, 0, 0] },
                    "position2d": { "x": 160, "y": 180 },
                    "properties": {},
                    "locked": false
                }
            ],
            "connections": []
        });

        let sim_config = serde_json::json!({
            "schemaVersion": "1.0.0",
            "serialBaudRate": 9600,
            "virtualClockScale": 1.0,
            "stimuli": []
        });

        let notes = format!(
            "# {}\n\nCreated with NEXTGEN Electronics Studio v{}.\n\n- Target Board: `{}` (`{}`)\n",
            project.name, APP_VERSION, project.board.component_id, project.board.fqbn
        );

        let project_json = serde_json::to_string_pretty(&project)?;
        let circuit_json = serde_json::to_string_pretty(&circuit)?;
        let sim_config_json = serde_json::to_string_pretty(&sim_config)?;

        atomic_write_string(&project_root.join("project.json"), &project_json)?;
        atomic_write_string(&project_root.join("circuit.json"), &circuit_json)?;
        atomic_write_string(
            &project_root.join("firmware/src/main.cpp"),
            DEFAULT_ARDUINO_UNO_MAIN_CPP,
        )?;
        atomic_write_string(
            &project_root.join("simulation/configuration.json"),
            &sim_config_json,
        )?;
        atomic_write_string(&project_root.join("documentation/notes.md"), &notes)?;

        let canonical_root = fs::canonicalize(&project_root)?;
        let root_str = normalize_display_path(&canonical_root);

        db.upsert_project(&ProjectRecord {
            id: project.project_id.clone(),
            name: project.name.clone(),
            description: project.description.clone(),
            root_path: root_str.clone(),
            board_component_id: project.board.component_id.clone(),
            schema_version: project.schema_version.clone(),
            created_at: project.created_at.clone(),
            updated_at: project.updated_at.clone(),
            last_opened_at: Some(now),
            pinned: false,
        })?;
        db.record_project_version(
            &project.project_id,
            "v1",
            Some("Initial project created"),
            &compute_snapshot_hash(&project_json, &circuit_json),
        )?;

        Ok(LoadedProjectWorkspace {
            root_path: root_str,
            project,
            circuit,
            firmware_entry_content: DEFAULT_ARDUINO_UNO_MAIN_CPP.into(),
        })
    }

    pub fn open_project(
        db: &DatabaseManager,
        project_root_str: &str,
    ) -> StudioResult<LoadedProjectWorkspace> {
        let root = PathBuf::from(project_root_str);
        if !root.is_dir() {
            return Err(StudioError::ProjectNotFound(project_root_str.into()));
        }

        let project_file = resolve_safe_relative_path(&root, "project.json")?;
        if !project_file.is_file() {
            return Err(StudioError::ProjectNotFound(format!(
                "No project.json found in {project_root_str}"
            )));
        }

        let project_raw = fs::read_to_string(&project_file)?;
        let project: ProjectDocument = serde_json::from_str(&project_raw)?;

        let circuit_file = resolve_safe_relative_path(&root, &project.circuit_file)?;
        let circuit_raw = fs::read_to_string(&circuit_file)?;
        let circuit: Value = serde_json::from_str(&circuit_raw)?;

        let firmware_file = resolve_safe_relative_path(&root, &project.firmware.entry_file)?;
        let firmware_entry_content = if firmware_file.is_file() {
            fs::read_to_string(&firmware_file)?
        } else {
            String::new()
        };

        let canonical_root = fs::canonicalize(&root)?;
        let normalized_root = normalize_display_path(&canonical_root);
        let now = Utc::now().to_rfc3339();

        db.upsert_project(&ProjectRecord {
            id: project.project_id.clone(),
            name: project.name.clone(),
            description: project.description.clone(),
            root_path: normalized_root.clone(),
            board_component_id: project.board.component_id.clone(),
            schema_version: project.schema_version.clone(),
            created_at: project.created_at.clone(),
            updated_at: project.updated_at.clone(),
            last_opened_at: Some(now),
            pinned: false,
        })?;

        Ok(LoadedProjectWorkspace {
            root_path: normalized_root,
            project,
            circuit,
            firmware_entry_content,
        })
    }

    pub fn save_project(
        db: &DatabaseManager,
        mut req: SaveProjectRequest,
    ) -> StudioResult<LoadedProjectWorkspace> {
        let root = PathBuf::from(&req.root_path);
        if !root.is_dir() {
            return Err(StudioError::ProjectNotFound(req.root_path.clone()));
        }

        let project_file = resolve_safe_relative_path(&root, "project.json")?;
        let circuit_file = resolve_safe_relative_path(&root, &req.project.circuit_file)?;
        let firmware_file = resolve_safe_relative_path(&root, &req.project.firmware.entry_file)?;

        let now = Utc::now().to_rfc3339();
        req.project.updated_at = now.clone();

        let project_json = serde_json::to_string_pretty(&req.project)?;
        let circuit_json = serde_json::to_string_pretty(&req.circuit)?;

        atomic_write_string(&project_file, &project_json)?;
        atomic_write_string(&circuit_file, &circuit_json)?;
        atomic_write_string(&firmware_file, &req.firmware_entry_content)?;

        let canonical_root = fs::canonicalize(&root)?;
        let normalized_root = normalize_display_path(&canonical_root);

        db.upsert_project(&ProjectRecord {
            id: req.project.project_id.clone(),
            name: req.project.name.clone(),
            description: req.project.description.clone(),
            root_path: normalized_root.clone(),
            board_component_id: req.project.board.component_id.clone(),
            schema_version: req.project.schema_version.clone(),
            created_at: req.project.created_at.clone(),
            updated_at: req.project.updated_at.clone(),
            last_opened_at: Some(now),
            pinned: false,
        })?;

        Ok(LoadedProjectWorkspace {
            root_path: normalized_root,
            project: req.project,
            circuit: req.circuit,
            firmware_entry_content: req.firmware_entry_content,
        })
    }

    pub fn rename_project(
        db: &DatabaseManager,
        project_id: &str,
        new_name: &str,
    ) -> StudioResult<ProjectRecord> {
        let trimmed = new_name.trim();
        if trimmed.is_empty() {
            return Err(StudioError::Validation("New project name cannot be empty.".into()));
        }
        let existing = db
            .get_project_by_id(project_id)?
            .ok_or_else(|| StudioError::ProjectNotFound(project_id.into()))?;

        let root = PathBuf::from(&existing.root_path);
        let project_file = resolve_safe_relative_path(&root, "project.json")?;
        let mut doc: ProjectDocument = serde_json::from_str(&fs::read_to_string(&project_file)?)?;

        let now = Utc::now().to_rfc3339();
        doc.name = trimmed.to_string();
        doc.updated_at = now.clone();
        atomic_write_string(&project_file, &serde_json::to_string_pretty(&doc)?)?;

        let updated = ProjectRecord {
            name: trimmed.to_string(),
            updated_at: now,
            ..existing
        };
        db.upsert_project(&updated)?;
        Ok(updated)
    }

    pub fn duplicate_project(
        db: &DatabaseManager,
        project_id: &str,
        new_name: &str,
    ) -> StudioResult<LoadedProjectWorkspace> {
        let existing = db
            .get_project_by_id(project_id)?
            .ok_or_else(|| StudioError::ProjectNotFound(project_id.into()))?;
        let src_root = PathBuf::from(&existing.root_path);
        if !src_root.is_dir() {
            return Err(StudioError::ProjectNotFound(existing.root_path));
        }

        let parent = src_root.parent().ok_or_else(|| {
            StudioError::Io("Source project has no parent directory.".into())
        })?;
        let slug = slugify_project_name(new_name)?;
        let dst_root = parent.join(&slug);
        if dst_root.exists() {
            return Err(StudioError::ProjectAlreadyExists(
                dst_root.to_string_lossy().into_owned(),
            ));
        }

        copy_dir_recursive(&src_root, &dst_root)?;

        let project_file = resolve_safe_relative_path(&dst_root, "project.json")?;
        let mut doc: ProjectDocument = serde_json::from_str(&fs::read_to_string(&project_file)?)?;
        let now = Utc::now().to_rfc3339();
        doc.project_id = uuid::Uuid::now_v7().to_string();
        doc.name = new_name.trim().to_string();
        doc.created_at = now.clone();
        doc.updated_at = now;
        atomic_write_string(&project_file, &serde_json::to_string_pretty(&doc)?)?;

        Self::open_project(db, &dst_root.to_string_lossy())
    }

    pub fn delete_project(
        db: &DatabaseManager,
        project_id: &str,
        delete_files_on_disk: bool,
    ) -> StudioResult<()> {
        let existing = db
            .get_project_by_id(project_id)?
            .ok_or_else(|| StudioError::ProjectNotFound(project_id.into()))?;

        if delete_files_on_disk {
            let root = PathBuf::from(&existing.root_path);
            if root.is_dir() {
                // Safety guard: only delete directories verified to contain a studio project.json.
                let marker = resolve_safe_relative_path(&root, "project.json")?;
                if !marker.is_file() {
                    return Err(StudioError::PathViolation(
                        "Refusing to delete directory without project.json marker.".into(),
                    ));
                }
                fs::remove_dir_all(&root)?;
            }
        }

        db.delete_project_index(project_id)?;
        Ok(())
    }
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> StudioResult<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        let dst_path = dst.join(entry.file_name());
        if file_type.is_dir() {
            copy_dir_recursive(&entry.path(), &dst_path)?;
        } else if file_type.is_file() {
            fs::copy(entry.path(), dst_path)?;
        }
    }
    Ok(())
}

fn compute_snapshot_hash(project_json: &str, circuit_json: &str) -> String {
    let mut hasher = DefaultHasher::new();
    project_json.hash(&mut hasher);
    circuit_json.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

/// Strips Windows `\\?\` extended-length prefix from canonicalized paths for clean display.
fn normalize_display_path(path: &Path) -> String {
    let s = path.to_string_lossy().into_owned();
    s.strip_prefix("\\\\?\\").unwrap_or(&s).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn sample_uno_board() -> BoardConfiguration {
        BoardConfiguration {
            component_id: "mcu.arduino.uno_r3".into(),
            fqbn: "arduino:avr:uno".into(),
            architecture: "avr".into(),
            mcu: "atmega328p".into(),
            clock_hz: 16_000_000,
            logic_voltage: 5.0,
        }
    }

    #[test]
    fn full_portable_project_lifecycle_roundtrip() {
        let db = DatabaseManager::open_in_memory().unwrap();
        let workspace_dir = tempdir().unwrap();

        // 1. Create
        let created = ProjectService::create_project(
            &db,
            CreateProjectRequest {
                name: "Uno Blink Lab".into(),
                description: "MVP LED test".into(),
                parent_dir: workspace_dir.path().to_string_lossy().into_owned(),
                board: sample_uno_board(),
                preferred_engine: "avr8js".into(),
                firmware_execution_supported: true,
                tags: vec!["arduino".into(), "mvp".into()],
            },
        )
        .unwrap();

        let root = PathBuf::from(&created.root_path);
        assert!(root.join("project.json").is_file());
        assert!(root.join("circuit.json").is_file());
        assert!(root.join("firmware/src/main.cpp").is_file());
        assert!(root.join("simulation/configuration.json").is_file());

        // 2. Modify & Save
        let mut updated_proj = created.project.clone();
        updated_proj.description = "Updated description".into();
        let saved = ProjectService::save_project(
            &db,
            SaveProjectRequest {
                root_path: created.root_path.clone(),
                project: updated_proj,
                circuit: created.circuit.clone(),
                firmware_entry_content: "// custom firmware\nvoid setup() {}\nvoid loop() {}\n"
                    .into(),
            },
        )
        .unwrap();
        assert_eq!(saved.project.description, "Updated description");

        // 3. Reopen
        let reopened = ProjectService::open_project(&db, &created.root_path).unwrap();
        assert_eq!(reopened.project.description, "Updated description");
        assert!(reopened.firmware_entry_content.contains("custom firmware"));

        // 4. Rename
        let renamed = ProjectService::rename_project(
            &db,
            &created.project.project_id,
            "Uno Blink Lab Renamed",
        )
        .unwrap();
        assert_eq!(renamed.name, "Uno Blink Lab Renamed");

        // 5. Duplicate
        let dup = ProjectService::duplicate_project(
            &db,
            &created.project.project_id,
            "Uno Blink Lab Copy",
        )
        .unwrap();
        assert_ne!(dup.project.project_id, created.project.project_id);
        assert_eq!(dup.project.name, "Uno Blink Lab Copy");
        assert_eq!(db.list_projects().unwrap().len(), 2);

        // 6. Delete (with disk cleanup)
        ProjectService::delete_project(&db, &dup.project.project_id, true).unwrap();
        assert!(!PathBuf::from(&dup.root_path).exists());
        assert_eq!(db.list_projects().unwrap().len(), 1);
    }
}
