use shroudling_core::{Report, scan, steam};
use std::path::PathBuf;

/// Enshrouded folders found through Steam.
#[tauri::command]
fn find_game() -> Vec<String> {
    steam::find_game()
        .into_iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect()
}

/// Reads the game folder and reports what is installed. Changes nothing.
#[tauri::command]
async fn scan_game(dir: String) -> Result<Report, String> {
    let path = PathBuf::from(&dir);
    if !steam::looks_like_game_dir(&path) {
        return Err(format!("enshrouded.exe was not found in {dir}"));
    }
    tauri::async_runtime::spawn_blocking(move || scan(&path))
        .await
        .map_err(|e| e.to_string())
}

/// Starts Enshrouded through Steam, so Steam's own launch steps still run.
#[tauri::command]
fn launch_game(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let url = format!("steam://rungameid/{}", steam::APP_ID);
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("Could not start Steam: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![find_game, scan_game, launch_game])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
