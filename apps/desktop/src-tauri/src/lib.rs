pub mod ai;
pub mod commands;
pub mod db;
pub mod error;
pub mod project;
pub mod security;
pub mod simulation;
pub mod toolchain;

use commands::AppState;
use db::DatabaseManager;
use simulation::SimulationSupervisor;
use std::fs;
use std::path::PathBuf;
use tauri::Manager;
use tracing_subscriber::EnvFilter;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::from_default_env())
        .try_init();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from(".nextgen-studio"));
            fs::create_dir_all(&app_data_dir)?;

            let db_path = app_data_dir.join("studio.db");
            let db = DatabaseManager::open_file(&db_path)
                .map_err(|e| std::io::Error::other(e.to_string()))?;

            let default_projects_dir = app
                .path()
                .document_dir()
                .unwrap_or_else(|_| app_data_dir.clone())
                .join("NEXTGEN-Electronics-Projects");
            let _ = fs::create_dir_all(&default_projects_dir);

            app.manage(AppState {
                db,
                default_projects_dir,
                sim: SimulationSupervisor::new(),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_app_info,
            commands::list_projects,
            commands::create_project,
            commands::open_project,
            commands::save_project,
            commands::rename_project,
            commands::duplicate_project,
            commands::delete_project,
            commands::get_settings,
            commands::set_setting,
            commands::detect_toolchain,
            commands::compile_firmware,
            commands::list_firmware_files,
            commands::read_firmware_file,
            commands::write_firmware_file,
            commands::start_simulation,
            commands::simulation_control,
            commands::simulation_serial_rx,
            commands::simulation_inject_input,
            commands::stop_simulation,
            commands::get_ai_status,
            commands::set_ai_api_key,
            commands::delete_ai_api_key,
            commands::request_ai_assistance,
        ])
        .run(tauri::generate_context!())
        .expect("error while running NEXTGEN Electronics Studio");
}
