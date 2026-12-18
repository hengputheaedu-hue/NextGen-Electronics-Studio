use crate::ai::{self, AiAssistRequest, AiAssistResponse, AiKeyStatus};
use crate::db::{DatabaseManager, ProjectRecord};
use crate::error::StudioResult;
use crate::project::{
    CreateProjectRequest, LoadedProjectWorkspace, ProjectService, SaveProjectRequest, APP_VERSION,
};
use crate::security::keyring_store;
use crate::simulation::{SimulationSupervisor, StartSimulationRequest};
use crate::toolchain::{
    self, CompileRequest, CompileResult, FirmwareFileEntry, ToolchainStatus,
};
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::path::PathBuf;
use tauri::{AppHandle, State};

pub struct AppState {
    pub db: DatabaseManager,
    pub default_projects_dir: PathBuf,
    pub sim: SimulationSupervisor,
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

#[tauri::command]
pub fn detect_toolchain(state: State<'_, AppState>) -> StudioResult<ToolchainStatus> {
    let settings = state.db.get_all_settings().unwrap_or_default();
    let custom_path = settings
        .get("arduinoCliPath")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty());
    Ok(toolchain::detect_arduino_cli(custom_path))
}

#[tauri::command]
pub async fn compile_firmware(
    state: State<'_, AppState>,
    request: CompileRequest,
) -> StudioResult<CompileResult> {
    let settings = state.db.get_all_settings().unwrap_or_default();
    let custom_path = settings
        .get("arduinoCliPath")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .map(String::from);

    tauri::async_runtime::spawn_blocking(move || {
        toolchain::compile_firmware(request, custom_path.as_deref())
    })
    .await
    .map_err(|e| crate::error::StudioError::Io(format!("Compile worker join error: {e}")))?
}

#[tauri::command]
pub fn list_firmware_files(project_root: String) -> StudioResult<Vec<FirmwareFileEntry>> {
    toolchain::list_firmware_files(&PathBuf::from(project_root))
}

#[tauri::command]
pub fn read_firmware_file(project_root: String, relative_path: String) -> StudioResult<String> {
    toolchain::read_firmware_file(&PathBuf::from(project_root), &relative_path)
}

#[tauri::command]
pub fn write_firmware_file(
    project_root: String,
    relative_path: String,
    content: String,
) -> StudioResult<()> {
    toolchain::write_firmware_file(&PathBuf::from(project_root), &relative_path, &content)
}

#[tauri::command]
pub fn start_simulation(
    app: AppHandle,
    state: State<'_, AppState>,
    request: StartSimulationRequest,
) -> StudioResult<()> {
    state.sim.start(app, request)
}

#[tauri::command]
pub fn simulation_control(state: State<'_, AppState>, cmd_type: String) -> StudioResult<()> {
    state.sim.send_control(&cmd_type)
}

#[tauri::command]
pub fn simulation_serial_rx(state: State<'_, AppState>, data: String) -> StudioResult<()> {
    state.sim.send_serial_rx(&data)
}

#[tauri::command]
pub fn simulation_inject_input(
    state: State<'_, AppState>,
    instance_id: String,
    input_type: String,
    value: Value,
) -> StudioResult<()> {
    state.sim.inject_input(&instance_id, &input_type, value)
}

#[tauri::command]
pub fn stop_simulation(state: State<'_, AppState>) -> StudioResult<()> {
    state.sim.stop()
}

#[tauri::command]
pub fn get_ai_status() -> StudioResult<AiKeyStatus> {
    ai::get_ai_status()
}

#[tauri::command]
pub fn set_ai_api_key(api_key: String) -> StudioResult<()> {
    keyring_store::set_gemini_api_key(&api_key)
}

#[tauri::command]
pub fn delete_ai_api_key() -> StudioResult<()> {
    keyring_store::delete_gemini_api_key()
}

#[tauri::command]
pub async fn request_ai_assistance(request: AiAssistRequest) -> StudioResult<AiAssistResponse> {
    ai::request_gemini_assistance(request).await
}
