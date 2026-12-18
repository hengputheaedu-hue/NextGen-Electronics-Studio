use crate::db::{DatabaseManager, ProjectRecord};
use crate::error::StudioResult;
use crate::project::{
    CreateProjectRequest, LoadedProjectWorkspace, ProjectService, SaveProjectRequest, APP_VERSION,
};
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::path::PathBuf;
use tauri::State;

pub struct AppState {
    pub db: DatabaseManager,
    pub default_projects_dir: PathBuf,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub app_name: &'static str,
    pub version: &'static str,
    pub platform: &'static str,
    pub default_projects_dir: String,
    pub offline_mode: bool,
}

#[tauri::command]
pub fn get_app_info(state: State<'_, AppState>) -> StudioResult<AppInfo> {
    Ok(AppInfo {
        app_name: "NEXTGEN Electronics Studio",
        version: APP_VERSION,
        platform: std::env::consts::OS,
        default_projects_dir: state
            .default_projects_dir
            .to_string_lossy()
            .into_owned(),
        offline_mode: true,
    })
}

#[tauri::command]
pub fn list_projects(state: State<'_, AppState>) -> StudioResult<Vec<ProjectRecord>> {
    state.db.list_projects()
}

#[tauri::command]
pub fn create_project(
    state: State<'_, AppState>,
    request: CreateProjectRequest,
) -> StudioResult<LoadedProjectWorkspace> {
    ProjectService::create_project(&state.db, request)
}

#[tauri::command]
pub fn open_project(
    state: State<'_, AppState>,
    root_path: String,
) -> StudioResult<LoadedProjectWorkspace> {
    ProjectService::open_project(&state.db, &root_path)
}

#[tauri::command]
pub fn save_project(
    state: State<'_, AppState>,
    request: SaveProjectRequest,
) -> StudioResult<LoadedProjectWorkspace> {
    ProjectService::save_project(&state.db, request)
}

#[tauri::command]
pub fn rename_project(
    state: State<'_, AppState>,
    project_id: String,
    new_name: String,
) -> StudioResult<ProjectRecord> {
    ProjectService::rename_project(&state.db, &project_id, &new_name)
}

#[tauri::command]
pub fn duplicate_project(
    state: State<'_, AppState>,
    project_id: String,
    new_name: String,
) -> StudioResult<LoadedProjectWorkspace> {
    ProjectService::duplicate_project(&state.db, &project_id, &new_name)
}

#[tauri::command]
pub fn delete_project(
    state: State<'_, AppState>,
    project_id: String,
    delete_files_on_disk: bool,
) -> StudioResult<()> {
    ProjectService::delete_project(&state.db, &project_id, delete_files_on_disk)
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> StudioResult<HashMap<String, Value>> {
    state.db.get_all_settings()
}

#[tauri::command]
pub fn set_setting(state: State<'_, AppState>, key: String, value: Value) -> StudioResult<()> {
    state.db.set_setting(&key, &value)
}
