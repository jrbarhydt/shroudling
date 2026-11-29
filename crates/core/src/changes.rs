//! Every change to the game folder goes through here: a preview first, a backup of
//! everything it replaces, a log entry, and a way to undo it.
//!
//! A change is a list of files and what each should become: some exact bytes, or nothing.
//! File contents live in a backup store keyed by their SHA-256, so a backup is just a hash
//! and undo is the same operation with "before" and "after" swapped.

use crate::fingerprint::{self, DllKind};
use crate::scan::game_running;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// One version of a file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileState {
    pub sha256: String,
    pub size: u64,
    /// What it is, when we can tell, e.g. "Greeneye Loader 1.2.4".
    pub what: Option<String>,
}

/// One file in a change. No `before` means the file is added, no `after` means it is removed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Step {
    /// Relative to the game folder, e.g. "dbgcore.dll".
    pub path: String,
    pub before: Option<FileState>,
    pub after: Option<FileState>,
}

/// A change that has not happened yet, shown to the user before anything is touched.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub id: String,
    pub game_dir: String,
    /// What the button says, e.g. "Install Greeneye Loader 1.2.4".
    pub title: String,
    /// What the log says afterwards, e.g. "Installed Greeneye Loader 1.2.4".
    pub done: String,
    pub steps: Vec<Step>,
    pub notes: Vec<String>,
    /// The change this one undoes.
    pub undoes: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Status {
    /// Started but never finished (Shroudling closed part way). Undo still works.
    Applying,
    Done,
    /// Something failed part way and every file was put back. Nothing changed.
    RolledBack,
    /// Something failed part way and putting files back failed too. Undo to finish.
    Failed,
}

/// A change that happened, as kept in the log.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    pub id: String,
    pub game_dir: String,
    /// Seconds since 1970.
    pub time: u64,
    pub title: String,
    pub steps: Vec<Step>,
    pub undoes: Option<String>,
    pub status: Status,
    pub error: Option<String>,
}

/// A logged change plus how it stands today.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeView {
    #[serde(flatten)]
    pub change: Change,
    /// A later change undid this one.
    pub undone: bool,
    /// For each step: the file is still exactly what this change left.
    pub unchanged: Vec<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct History {
    /// Where backups are kept.
    pub folder: String,
    /// How much space the backups take.
    pub bytes: u64,
    /// Newest first.
    pub changes: Vec<ChangeView>,
}

/// Where backups and the change log live.
pub struct Store {
    root: PathBuf,
}

fn err(context: &str, e: impl std::fmt::Display) -> String {
    format!("{context}: {e}")
}

/// Writes a file whole or not at all: a temporary file next to it, then a rename over it.
fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".shroudling-tmp");
    let tmp = PathBuf::from(tmp);
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path).inspect_err(|_| {
        let _ = fs::remove_file(&tmp);
    })
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// A new id that sorts by time.
pub fn new_id() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("{nanos:020}")
}

fn same_dir(a: &str, b: &str) -> bool {
    let t = |s: &str| s.trim_end_matches(['\\', '/']).replace('/', "\\");
    t(a).eq_ignore_ascii_case(&t(b))
}

impl Store {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Store { root: root.into() }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    fn blob(&self, sha: &str) -> PathBuf {
        self.root.join("files").join(sha)
    }

    fn change_file(&self, id: &str) -> PathBuf {
        self.root.join("changes").join(format!("{id}.json"))
    }

    pub fn has(&self, sha: &str) -> bool {
        self.blob(sha).is_file()
    }

    /// Keeps a copy of these bytes. Returns their SHA-256.
    pub fn put(&self, bytes: &[u8]) -> Result<String, String> {
        let sha = fingerprint::sha256_hex(bytes);
        if !self.has(&sha) {
            write_atomic(&self.blob(&sha), bytes).map_err(|e| err("Could not save a backup", e))?;
        }
        Ok(sha)
    }

    /// The bytes with this SHA-256, checked.
    pub fn get(&self, sha: &str) -> Result<Vec<u8>, String> {
        let bytes = fs::read(self.blob(sha)).map_err(|e| err("A backup is missing", e))?;
        if fingerprint::sha256_hex(&bytes) != sha {
            return Err("A backup file is damaged.".into());
        }
        Ok(bytes)
    }

    pub fn save(&self, change: &Change) -> Result<(), String> {
        let json = serde_json::to_vec_pretty(change).map_err(|e| err("Could not write the log", e))?;
        write_atomic(&self.change_file(&change.id), &json).map_err(|e| err("Could not write the log", e))
    }

    pub fn load(&self, id: &str) -> Result<Change, String> {
        if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            return Err("That change is not in the log.".into());
        }
        let text = fs::read_to_string(self.change_file(id)).map_err(|_| "That change is not in the log.".to_string())?;
        serde_json::from_str(&text).map_err(|e| err("The log entry is damaged", e))
    }

    /// Every logged change for this game folder, oldest first.
    pub fn changes(&self, game: &Path) -> Vec<Change> {
        let game = game.to_string_lossy();
        let mut out: Vec<Change> = fs::read_dir(self.root.join("changes"))
            .into_iter()
            .flatten()
            .filter_map(|e| e.ok())
            .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
            .filter_map(|e| serde_json::from_slice::<Change>(&fs::read(e.path()).ok()?).ok())
            .filter(|c| same_dir(&c.game_dir, &game))
            .collect();
        out.sort_by(|a, b| a.id.cmp(&b.id));
        out
    }

    /// Bytes used by the backup store.
    pub fn bytes(&self) -> u64 {
        ["files", "changes"]
            .iter()
            .flat_map(|d| fs::read_dir(self.root.join(d)).into_iter().flatten())
            .filter_map(|e| e.ok()?.metadata().ok())
            .map(|m| m.len())
            .sum()
    }
}

/// A relative path inside the game folder, or an error for anything that could leave it.
fn inside(game: &Path, rel: &str) -> Result<PathBuf, String> {
    let p = Path::new(rel);
    let ok = !rel.is_empty() && p.components().all(|c| matches!(c, Component::Normal(_)));
    if !ok {
        return Err(format!("{rel} is not inside the game folder."));
    }
    Ok(game.join(p))
}

/// Every file under `dir` (relative to the game folder), relative to the game folder, sorted.
pub fn files_in(game: &Path, dir: &str) -> Result<Vec<String>, String> {
    let mut out = vec![];
    let mut stack = vec![inside(game, dir)?];
    while let Some(d) = stack.pop() {
        let entries = fs::read_dir(&d).map_err(|e| err(&format!("Could not read {}", d.display()), e))?;
        for e in entries.flatten() {
            let p = e.path();
            if p.is_dir() {
                stack.push(p);
            } else {
                let rel = p.strip_prefix(game).map_err(|_| "A file is outside the game folder.")?;
                out.push(rel.to_string_lossy().replace('/', "\\"));
            }
        }
    }
    out.sort();
    Ok(out)
}

/// What a file is, for showing to people: "Greeneye Loader 1.2.4".
pub fn describe(path: &str, bytes: &[u8]) -> Option<String> {
    let lower = path.to_lowercase();
    if !(lower.ends_with(".dll") || lower.ends_with(".asi")) {
        return None;
    }
    let info = fingerprint::inspect(bytes);
    if info.kind == DllKind::Unknown {
        return None;
    }
    Some(match info.version {
        Some(v) => format!("{} {}", info.kind.label(), v),
        None => info.kind.label().to_string(),
    })
}

/// The file as it is now, with its bytes. `None` when there is no file.
fn read_now(game: &Path, rel: &str) -> Result<Option<(FileState, Vec<u8>)>, String> {
    let path = inside(game, rel)?;
    match fs::read(&path) {
        Ok(bytes) => Ok(Some((
            FileState {
                sha256: fingerprint::sha256_hex(&bytes),
                size: bytes.len() as u64,
                what: describe(rel, &bytes),
            },
            bytes,
        ))),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(err(&format!("Could not read {rel}"), e)),
    }
}

fn sha(s: &Option<FileState>) -> Option<&str> {
    s.as_ref().map(|f| f.sha256.as_str())
}

/// Builds a plan that makes each listed file what it should be. Files that already are are left out.
pub fn plan(
    game: &Path,
    title: impl Into<String>,
    done: impl Into<String>,
    targets: Vec<(String, Option<FileState>)>,
    notes: Vec<String>,
    undoes: Option<String>,
) -> Result<Plan, String> {
    let mut steps: Vec<Step> = vec![];
    for (path, after) in targets {
        if steps.iter().any(|s| s.path.eq_ignore_ascii_case(&path)) {
            continue;
        }
        let before = read_now(game, &path)?.map(|(s, _)| s);
        if sha(&before) != sha(&after) {
            steps.push(Step { path, before, after });
        }
    }
    Ok(Plan {
        id: new_id(),
        game_dir: game.to_string_lossy().to_string(),
        title: title.into(),
        done: done.into(),
        steps,
        notes,
        undoes,
    })
}

/// Makes the file `rel` hold `state` (from the store), or removes it.
fn set_file(store: &Store, game: &Path, rel: &str, state: Option<&FileState>) -> Result<(), String> {
    let path = inside(game, rel)?;
    match state {
        Some(s) => {
            let bytes = store.get(&s.sha256)?;
            write_atomic(&path, &bytes).map_err(|e| err(&format!("Could not write {rel}"), e))
        }
        None => {
            match fs::remove_file(&path) {
                Ok(()) => {}
                Err(e) if e.kind() == io::ErrorKind::NotFound => {}
                Err(e) => return Err(err(&format!("Could not remove {rel}"), e)),
            }
            remove_empty_parents(game, &path);
            Ok(())
        }
    }
}

/// Removes folders left empty by removing a file, up to (not including) the game folder.
/// Undo puts them back, because writing a file makes its folders.
fn remove_empty_parents(game: &Path, file: &Path) {
    let mut dir = file.parent();
    while let Some(d) = dir {
        if d == game || !d.starts_with(game) || fs::remove_dir(d).is_err() {
            break;
        }
        dir = d.parent();
    }
}

/// Carries out a plan. Backs up every file first and logs the change before touching anything.
/// If a step fails, the files already changed are put back.
pub fn apply(store: &Store, game: &Path, plan: &Plan) -> Result<Change, String> {
    if !same_dir(&plan.game_dir, &game.to_string_lossy()) {
        return Err("This preview is for a different game folder.".into());
    }
    if plan.steps.is_empty() {
        return Err("Nothing to change.".into());
    }
    if game_running(game) {
        return Err("Close Enshrouded first. Windows locks its files while it runs.".into());
    }

    // Nothing may have moved since the preview, and every file it replaces is backed up.
    for step in &plan.steps {
        let now = read_now(game, &step.path)?;
        if now.as_ref().map(|(s, _)| s.sha256.as_str()) != sha(&step.before) {
            return Err(format!(
                "{} changed after the preview. Nothing was changed. Look at the preview again.",
                step.path
            ));
        }
        if let Some((_, bytes)) = now {
            store.put(&bytes)?;
        }
        if let Some(after) = &step.after {
            if !store.has(&after.sha256) {
                return Err(format!("The new {} is missing. Nothing was changed.", step.path));
            }
        }
    }

    let mut change = Change {
        id: new_id(),
        game_dir: plan.game_dir.clone(),
        time: now_secs(),
        title: plan.done.clone(),
        steps: plan.steps.clone(),
        undoes: plan.undoes.clone(),
        status: Status::Applying,
        error: None,
    };
    store.save(&change)?;

    for (i, step) in plan.steps.iter().enumerate() {
        if let Err(e) = set_file(store, game, &step.path, step.after.as_ref()) {
            let put_back = plan.steps[..i]
                .iter()
                .rev()
                .map(|s| set_file(store, game, &s.path, s.before.as_ref()))
                .find_map(Result::err);
            let message = match put_back {
                None => {
                    change.status = Status::RolledBack;
                    format!("{e}. Nothing was changed.")
                }
                Some(e2) => {
                    change.status = Status::Failed;
                    format!("{e}. Putting the other files back also failed ({e2}). Undo it in Backups.")
                }
            };
            change.error = Some(message.clone());
            let _ = store.save(&change);
            return Err(message);
        }
    }

    change.status = Status::Done;
    store.save(&change)?;
    Ok(change)
}

/// A plan that puts every file a change touched back the way it was before it.
pub fn plan_undo(store: &Store, game: &Path, id: &str) -> Result<Plan, String> {
    let change = store.load(id)?;
    if !same_dir(&change.game_dir, &game.to_string_lossy()) {
        return Err("That change was made to a different game folder.".into());
    }
    let mut notes = vec![];
    let mut targets = vec![];
    for step in change.steps.iter().rev() {
        if let Some(b) = &step.before {
            if !store.has(&b.sha256) {
                return Err(format!("The backup of {} is missing, so this can't be undone.", step.path));
            }
        }
        let now = read_now(game, &step.path)?.map(|(s, _)| s);
        if change.status == Status::Done && sha(&now) != sha(&step.after) && sha(&now) != sha(&step.before) {
            notes.push(format!(
                "{} has changed since. The file there now is backed up too.",
                step.path
            ));
        }
        targets.push((step.path.clone(), step.before.clone()));
    }
    let title = undo_title(&change.title);
    plan(game, title.clone(), title, targets, notes, Some(change.id))
}

/// "Installed X" gives "Undo: Installed X"; undoing that gives "Redo: Installed X", and so on.
fn undo_title(title: &str) -> String {
    if let Some(t) = title.strip_prefix("Undo: ") {
        format!("Redo: {t}")
    } else if let Some(t) = title.strip_prefix("Redo: ") {
        format!("Undo: {t}")
    } else {
        format!("Undo: {title}")
    }
}

/// A plan that puts every file Shroudling ever touched back the way it was before Shroudling.
pub fn plan_restore_all(store: &Store, game: &Path) -> Result<Plan, String> {
    let mut first: BTreeMap<String, (String, Option<FileState>)> = BTreeMap::new();
    for change in store.changes(game) {
        if change.status == Status::RolledBack {
            continue;
        }
        for step in change.steps {
            first
                .entry(step.path.to_lowercase())
                .or_insert((step.path, step.before));
        }
    }
    for (path, before) in first.values() {
        if let Some(b) = before {
            if !store.has(&b.sha256) {
                return Err(format!("The backup of {path} is missing."));
            }
        }
    }
    plan(
        game,
        "Put the game folder back to how it was before Shroudling",
        "Put the game folder back to before Shroudling",
        first.into_values().collect(),
        vec![],
        None,
    )
}

/// The log for this game folder, newest first, with how each change stands today.
pub fn history(store: &Store, game: &Path) -> History {
    let changes = store.changes(game);

    // Undone, unless the undo was itself undone.
    fn undone(id: &str, all: &[Change], depth: usize) -> bool {
        depth < 64
            && all.iter().any(|u| {
                u.undoes.as_deref() == Some(id) && u.status == Status::Done && !undone(&u.id, all, depth + 1)
            })
    }

    let mut views: Vec<ChangeView> = changes
        .iter()
        .map(|c| ChangeView {
            undone: undone(&c.id, &changes, 0),
            unchanged: c
                .steps
                .iter()
                .map(|s| {
                    read_now(game, &s.path)
                        .ok()
                        .map(|now| sha(&now.map(|(f, _)| f)) == sha(&s.after))
                        .unwrap_or(false)
                })
                .collect(),
            change: c.clone(),
        })
        .collect();
    views.reverse();
    History {
        folder: store.root().to_string_lossy().to_string(),
        bytes: store.bytes(),
        changes: views,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> (PathBuf, Store) {
        let dir = std::env::temp_dir().join(format!("shroudling-changes-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let game = dir.join("game");
        fs::create_dir_all(&game).unwrap();
        fs::write(game.join("enshrouded.exe"), b"MZ").unwrap();
        (game, Store::new(dir.join("backups")))
    }

    fn new_file(store: &Store, bytes: &[u8]) -> Option<FileState> {
        Some(FileState {
            sha256: store.put(bytes).unwrap(),
            size: bytes.len() as u64,
            what: None,
        })
    }

    #[test]
    fn paths_must_stay_inside_the_game_folder() {
        let game = Path::new("C:\\Games\\Enshrouded");
        assert!(inside(game, "dbgcore.dll").is_ok());
        assert!(inside(game, "scripts\\a.asi").is_ok());
        assert!(inside(game, "..\\evil.dll").is_err());
        assert!(inside(game, "C:\\Windows\\evil.dll").is_err());
        assert!(inside(game, "").is_err());
    }

    #[test]
    fn apply_then_undo_puts_everything_back() {
        let (game, store) = temp("undo");
        fs::write(game.join("version.dll"), b"old").unwrap();
        let targets = vec![
            ("version.dll".to_string(), new_file(&store, b"new")),
            ("dbgcore.dll".to_string(), new_file(&store, b"added")),
        ];
        let p = plan(&game, "Install", "Installed", targets, vec![], None).unwrap();
        assert_eq!(p.steps.len(), 2);
        let change = apply(&store, &game, &p).unwrap();
        assert_eq!(change.status, Status::Done);
        assert_eq!(fs::read(game.join("version.dll")).unwrap(), b"new");
        assert_eq!(fs::read(game.join("dbgcore.dll")).unwrap(), b"added");

        let h = history(&store, &game);
        assert_eq!(h.changes.len(), 1);
        assert_eq!(h.changes[0].unchanged, vec![true, true]);

        let u = plan_undo(&store, &game, &change.id).unwrap();
        apply(&store, &game, &u).unwrap();
        assert_eq!(fs::read(game.join("version.dll")).unwrap(), b"old");
        assert!(!game.join("dbgcore.dll").exists());

        let h = history(&store, &game);
        assert_eq!(h.changes.len(), 2);
        assert!(h.changes[1].undone, "the install is marked undone");
        assert!(!h.changes[0].undone);
    }

    #[test]
    fn removing_the_last_files_removes_their_folders_and_undo_brings_them_back() {
        let (game, store) = temp("folders");
        fs::create_dir_all(game.join("old/sub")).unwrap();
        fs::write(game.join("old/a.txt"), b"a").unwrap();
        fs::write(game.join("old/sub/b.txt"), b"b").unwrap();
        let targets = vec![("old\\a.txt".to_string(), None), ("old\\sub\\b.txt".to_string(), None)];
        let p = plan(&game, "Remove", "Removed", targets, vec![], None).unwrap();
        let change = apply(&store, &game, &p).unwrap();
        assert!(!game.join("old").exists());
        assert!(game.join("enshrouded.exe").exists());
        let u = plan_undo(&store, &game, &change.id).unwrap();
        apply(&store, &game, &u).unwrap();
        assert_eq!(fs::read(game.join("old/sub/b.txt")).unwrap(), b"b");
    }

    #[test]
    fn a_file_that_changed_after_the_preview_stops_everything() {
        let (game, store) = temp("stale");
        let p = plan(
            &game,
            "Install",
            "Installed",
            vec![("dbgcore.dll".into(), new_file(&store, b"loader"))],
            vec![],
            None,
        )
        .unwrap();
        fs::write(game.join("dbgcore.dll"), b"someone else").unwrap();
        assert!(apply(&store, &game, &p).unwrap_err().contains("changed after the preview"));
        assert_eq!(fs::read(game.join("dbgcore.dll")).unwrap(), b"someone else");
        assert!(store.changes(&game).is_empty());
    }

    #[test]
    fn a_failed_step_puts_earlier_files_back() {
        let (game, store) = temp("rollback");
        fs::write(game.join("a.dll"), b"a-old").unwrap();
        let p = plan(
            &game,
            "Install",
            "Installed",
            vec![
                ("a.dll".into(), new_file(&store, b"a-new")),
                ("b.dll".into(), new_file(&store, b"b-new")),
            ],
            vec![],
            None,
        )
        .unwrap();
        // Damage the second file's stored bytes, so writing it fails part way.
        let blob = store.blob(&p.steps[1].after.as_ref().unwrap().sha256);
        fs::write(&blob, b"damaged").unwrap();
        let e = apply(&store, &game, &p).unwrap_err();
        assert!(e.contains("Nothing was changed"), "{e}");
        assert_eq!(fs::read(game.join("a.dll")).unwrap(), b"a-old");
        assert!(!game.join("b.dll").exists());
        let logged = store.changes(&game);
        assert_eq!(logged.len(), 1);
        assert_eq!(logged[0].status, Status::RolledBack);
    }

    #[test]
    fn restore_all_goes_back_to_before_the_first_change() {
        let (game, store) = temp("restore");
        fs::write(game.join("version.dll"), b"original").unwrap();
        for v in [b"v1".as_slice(), b"v2"] {
            let p = plan(&game, "Update", "Updated", vec![("version.dll".into(), new_file(&store, v))], vec![], None).unwrap();
            apply(&store, &game, &p).unwrap();
        }
        let p = plan(&game, "Add", "Added", vec![("dbgcore.dll".into(), new_file(&store, b"x"))], vec![], None).unwrap();
        apply(&store, &game, &p).unwrap();

        let r = plan_restore_all(&store, &game).unwrap();
        assert_eq!(r.steps.len(), 2);
        apply(&store, &game, &r).unwrap();
        assert_eq!(fs::read(game.join("version.dll")).unwrap(), b"original");
        assert!(!game.join("dbgcore.dll").exists());
    }

    #[test]
    fn files_already_right_are_left_out() {
        let (game, store) = temp("noop");
        fs::write(game.join("dbgcore.dll"), b"same").unwrap();
        let p = plan(&game, "Install", "Installed", vec![("dbgcore.dll".into(), new_file(&store, b"same"))], vec![], None).unwrap();
        assert!(p.steps.is_empty());
        assert!(apply(&store, &game, &p).is_err());
    }
}
