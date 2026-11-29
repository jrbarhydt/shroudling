use shroudling_core::changes::{self, Change, History, Plan, Store};
use shroudling_core::fixes::{self, FixKey};
use shroudling_core::install::{self, Offer};
use shroudling_core::scan::LoaderId;
use shroudling_core::{Report, scan, steam};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::Manager;

/// Plans the user has been shown but not yet confirmed, by id.
#[derive(Default)]
struct Plans(Mutex<HashMap<String, Plan>>);

fn game_dir(dir: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(dir);
    if !steam::looks_like_game_dir(&path) {
        return Err(format!("enshrouded.exe was not found in {dir}"));
    }
    Ok(path)
}

fn store(app: &tauri::AppHandle) -> Result<Store, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Could not find a folder for backups: {e}"))?;
    Ok(Store::new(dir.join("backups")))
}

/// Runs slow work (disk, network) off the main thread.
async fn background<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| e.to_string())?
}

/// Keeps a plan so `apply_plan` can carry out exactly what was shown.
fn remember(plans: &Plans, plan: Plan) -> Plan {
    plans.0.lock().unwrap().insert(plan.id.clone(), plan.clone());
    plan
}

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
    let path = game_dir(&dir)?;
    background(move || Ok(scan(&path))).await
}

/// Whether the game is running. Cheap, so the window can ask every few seconds.
#[tauri::command]
fn game_running(dir: String) -> bool {
    game_dir(&dir).is_ok_and(|p| shroudling_core::scan::game_running(&p))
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

/// The latest version of each loader Shroudling can install. Asks GitHub.
#[tauri::command]
async fn loader_offers() -> Result<Vec<Offer>, String> {
    background(|| Ok(install::offers())).await
}

/// Previews installing (or updating) a loader. Downloads it, but changes nothing in the game folder.
#[tauri::command]
async fn plan_install(app: tauri::AppHandle, plans: tauri::State<'_, Plans>, dir: String, id: LoaderId) -> Result<Plan, String> {
    let (path, store) = (game_dir(&dir)?, store(&app)?);
    let plan = background(move || install::plan_install(&store, &path, id)).await?;
    Ok(remember(&plans, plan))
}

/// Previews removing a loader. Changes nothing.
#[tauri::command]
async fn plan_remove(app: tauri::AppHandle, plans: tauri::State<'_, Plans>, dir: String, id: LoaderId) -> Result<Plan, String> {
    let (path, store) = (game_dir(&dir)?, store(&app)?);
    let plan = background(move || install::plan_remove(&store, &path, id)).await?;
    Ok(remember(&plans, plan))
}

/// Previews fixing some of the scan's findings in one change. May download a loader. Changes nothing.
#[tauri::command]
async fn plan_fixes(
    app: tauri::AppHandle,
    plans: tauri::State<'_, Plans>,
    dir: String,
    keys: Vec<FixKey>,
) -> Result<Plan, String> {
    let (path, store) = (game_dir(&dir)?, store(&app)?);
    let plan = background(move || fixes::plan_fixes(&store, &path, &keys)).await?;
    Ok(remember(&plans, plan))
}

/// Previews undoing a logged change. Changes nothing.
#[tauri::command]
async fn plan_undo(app: tauri::AppHandle, plans: tauri::State<'_, Plans>, dir: String, change_id: String) -> Result<Plan, String> {
    let (path, store) = (game_dir(&dir)?, store(&app)?);
    let plan = background(move || changes::plan_undo(&store, &path, &change_id)).await?;
    Ok(remember(&plans, plan))
}

/// Previews putting the game folder back to before Shroudling. Changes nothing.
#[tauri::command]
async fn plan_restore_all(app: tauri::AppHandle, plans: tauri::State<'_, Plans>, dir: String) -> Result<Plan, String> {
    let (path, store) = (game_dir(&dir)?, store(&app)?);
    let plan = background(move || changes::plan_restore_all(&store, &path)).await?;
    Ok(remember(&plans, plan))
}

/// Carries out a plan the user saw and confirmed, backing up everything it replaces.
#[tauri::command]
async fn apply_plan(app: tauri::AppHandle, plans: tauri::State<'_, Plans>, plan_id: String) -> Result<Change, String> {
    let plan = plans
        .0
        .lock()
        .unwrap()
        .remove(&plan_id)
        .ok_or("That preview has expired. Try again.")?;
    let path = game_dir(&plan.game_dir)?;
    let store = store(&app)?;
    background(move || changes::apply(&store, &path, &plan)).await
}

/// Every change Shroudling made to this game folder, newest first.
#[tauri::command]
async fn change_history(app: tauri::AppHandle, dir: String) -> Result<History, String> {
    let (path, store) = (game_dir(&dir)?, store(&app)?);
    background(move || Ok(changes::history(&store, &path))).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(Plans::default())
        .invoke_handler(tauri::generate_handler![
            find_game,
            scan_game,
            game_running,
            launch_game,
            loader_offers,
            plan_install,
            plan_remove,
            plan_fixes,
            plan_undo,
            plan_restore_all,
            apply_plan,
            change_history
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
