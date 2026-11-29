//! The loaders Shroudling can install, update and remove, and the plans for doing it.
//! Loaders always come from their official GitHub releases.

use crate::changes::{self, FileState, Plan, Store};
use crate::fingerprint::{self, DllKind};
use crate::github::{self, Release};
use crate::scan::{self, LoadedByGame, LoaderId, ModLoader, Report, Slot, loaded_by_game};
use serde::Serialize;
use serde_json::Value;
use std::cell::RefCell;
use std::collections::HashMap;
use std::fs;
use std::io::{Cursor, Read};
use std::path::Path;

pub enum Download {
    /// The release has the DLL itself.
    Dll(&'static str),
    /// The release has a DLL for each file name it can take: "dbghelp.dll", "dinput8.dll".
    PerName,
    /// The release has a zip with the DLL inside.
    Zip { asset: &'static str, file: &'static str },
    /// The release has a zip whose contents go next to enshrouded.exe. Its file name starts with this.
    Package(&'static str),
    /// Kiln's runtime zip, with its own list of files (kiln.rs). Its file name starts with this.
    Runtime(&'static str),
}

pub struct Installable {
    pub id: LoaderId,
    pub name: &'static str,
    /// "owner/name" on GitHub.
    pub repo: &'static str,
    pub download: Download,
    pub kind: DllKind,
    /// File names it can take next to enshrouded.exe, best first. A package takes all of them.
    pub names: &'static [&'static str],
    /// Mods it starts, so removing it can say what stops working.
    pub starts: ModLoader,
}

pub const INSTALLABLE: &[Installable] = &[
    Installable {
        id: LoaderId::ShroudForge,
        name: "ShroudForge",
        repo: "bonsaibauer/shroudforge",
        download: Download::Package("shroudforge-"),
        kind: DllKind::ShroudForge,
        names: &["winmm", "dbghelp", "dinput8"],
        starts: ModLoader::ShroudForge,
    },
    Installable {
        id: LoaderId::Eml,
        name: "EML",
        repo: "Brabb3l/kfc-parser",
        download: Download::PerName,
        kind: DllKind::Eml,
        names: &["dbghelp", "dinput8"],
        starts: ModLoader::ShroudForge,
    },
    Installable {
        id: LoaderId::Greeneye,
        name: "Greeneye Loader",
        repo: "Greeneye0/greeneye-loader-enshrouded",
        download: Download::Dll("dbgcore.dll"),
        kind: DllKind::Greeneye,
        names: &["dbgcore"],
        starts: ModLoader::Greeneye,
    },
    Installable {
        id: LoaderId::Ual,
        name: "Ultimate ASI Loader",
        repo: "ThirteenAG/Ultimate-ASI-Loader",
        download: Download::Zip {
            asset: "Ultimate-ASI-Loader-NoPDB_x64.zip",
            file: "dinput8.dll",
        },
        kind: DllKind::Ual,
        // The x64 names UAL answers to that the game might load, most reliable first.
        names: &[
            "dinput8", "winmm", "version", "winhttp", "wininet", "dsound", "dxgi", "d3d11", "d3d12",
            "xinput1_3", "xinput1_4",
        ],
        starts: ModLoader::Asi,
    },
    Installable {
        id: LoaderId::Kiln,
        name: "Kiln",
        repo: "frostdev-ops/kiln",
        download: Download::Runtime("kiln-runtime-"),
        kind: DllKind::Kiln,
        names: &["dinput8"],
        starts: ModLoader::Kiln,
    },
];

pub fn installable(id: LoaderId) -> Option<&'static Installable> {
    INSTALLABLE.iter().find(|i| i.id == id)
}

fn need(id: LoaderId) -> Result<&'static Installable, String> {
    installable(id).ok_or_else(|| "Shroudling can't install that loader yet.".to_string())
}

/// Every number in a version, in order: "v10.0.5" gives [10, 0, 5], "0.2.0-dev.31.31" gives [0, 2, 0, 31, 31],
/// "1.7.9 (build 42)" gives [1, 7, 9, 42]. Trailing zeros are dropped so "1.2.4.0" equals "1.2.4".
/// A version that doesn't start with a number is unreadable.
fn version_parts(v: &str) -> Option<Vec<u64>> {
    let v = v.trim().trim_start_matches(['v', 'V']);
    if !v.starts_with(|c: char| c.is_ascii_digit()) {
        return None;
    }
    let mut parts = v
        .split(|c: char| !c.is_ascii_digit())
        .filter(|p| !p.is_empty())
        .map(|p| p.parse::<u64>().ok())
        .collect::<Option<Vec<_>>>()?;
    while parts.last() == Some(&0) {
        parts.pop();
    }
    Some(parts)
}

/// True when `latest` is a newer version than `installed`. Unreadable versions are never newer.
pub fn is_newer(latest: &str, installed: &str) -> bool {
    match (version_parts(latest), version_parts(installed)) {
        (Some(a), Some(b)) => a > b,
        _ => false,
    }
}

/// The latest release of a loader Shroudling can install.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Offer {
    pub id: LoaderId,
    pub name: String,
    pub latest: Option<String>,
    /// Why the latest version is unknown.
    pub error: Option<String>,
}

/// Asks GitHub for the latest version of each installable loader.
pub fn offers() -> Vec<Offer> {
    INSTALLABLE
        .iter()
        .map(|i| {
            let (latest, error) = match github::latest_release(i.repo) {
                Ok(r) => (Some(r.version()), None),
                Err(e) => (None, Some(e)),
            };
            Offer { id: i.id, name: i.name.into(), latest, error }
        })
        .collect()
}

/// Downloads the loader's DLL for the file name `name` from a release.
pub fn fetch(item: &Installable, release: &Release, name: &str) -> Result<Vec<u8>, String> {
    let missing = |n: &str| format!("The latest {} release has no {n}.", item.name);
    match item.download {
        Download::Dll(file) => github::download(release.asset(file).ok_or_else(|| missing(file))?),
        Download::PerName => {
            let file = format!("{name}.dll");
            github::download(release.asset(&file).ok_or_else(|| missing(&file))?)
        }
        Download::Zip { asset, file } => {
            let zip = github::download(release.asset(asset).ok_or_else(|| missing(asset))?)?;
            from_zip(&zip, file).map_err(|e| format!("{asset}: {e}"))
        }
        Download::Package(_) | Download::Runtime(_) => Err(format!("{} comes as a whole package.", item.name)),
    }
}

/// Downloads a package loader's zip (ShroudForge, Kiln) from a release.
pub fn fetch_package(item: &Installable, release: &Release) -> Result<Vec<u8>, String> {
    let (Download::Package(prefix) | Download::Runtime(prefix)) = item.download else {
        return Err(format!("{} is not a package.", item.name));
    };
    let asset = release
        .asset_like(prefix, ".zip")
        .ok_or_else(|| format!("The latest {} release has no zip to download.", item.name))?;
    github::download(asset)
}

const MAX_FILE: u64 = 64 * 1024 * 1024;

fn read_entry(entry: &mut zip::read::ZipFile<'_, Cursor<&[u8]>>) -> Result<Vec<u8>, String> {
    let mut out = vec![];
    entry.by_ref().take(MAX_FILE).read_to_end(&mut out).map_err(|e| e.to_string())?;
    Ok(out)
}

/// Reads one file out of a zip, by name, wherever it sits inside.
pub fn from_zip(zip: &[u8], file: &str) -> Result<Vec<u8>, String> {
    let mut archive = zip::ZipArchive::new(Cursor::new(zip)).map_err(|e| e.to_string())?;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let matches = entry
            .enclosed_name()
            .and_then(|p| p.file_name().map(|n| n.to_string_lossy().eq_ignore_ascii_case(file)))
            .unwrap_or(false);
        if entry.is_file() && matches {
            return read_entry(&mut entry);
        }
    }
    Err(format!("{file} is not in it."))
}

/// Every file in a zip, as (path with backslashes, bytes). Paths that could leave the folder are refused.
pub fn unzip(zip: &[u8]) -> Result<Vec<(String, Vec<u8>)>, String> {
    let mut archive = zip::ZipArchive::new(Cursor::new(zip)).map_err(|e| e.to_string())?;
    let mut out = vec![];
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        if !entry.is_file() {
            continue;
        }
        let path = entry
            .enclosed_name()
            .ok_or("A file in the zip would land outside the game folder.")?;
        let rel = path.to_string_lossy().replace('/', "\\");
        out.push((rel, read_entry(&mut entry)?));
    }
    Ok(out)
}

fn mods_started(report: &Report, item: &Installable) -> usize {
    report.mods.iter().filter(|m| m.loader == item.starts).count()
}

fn state(store: &Store, rel: &str, bytes: &[u8], what: Option<String>) -> Result<FileState, String> {
    Ok(FileState {
        sha256: store.put(bytes)?,
        size: bytes.len() as u64,
        what: what.or_else(|| changes::describe(rel, bytes)),
    })
}

fn slot<'a>(report: &'a Report, name: &str) -> Option<&'a Slot> {
    report.slots.iter().find(|s| s.name.eq_ignore_ascii_case(name))
}

fn slot_kind(report: &Report, name: &str) -> Option<DllKind> {
    slot(report, name).and_then(|s| s.info.as_ref()).map(|i| i.kind)
}

/// A free file name Ultimate ASI Loader answers to and the game loads on its own, if there is one.
/// Names in `also_taken` count as taken.
pub fn reliable_ual_name(report: &Report, also_taken: &[&str]) -> Option<&'static str> {
    need(LoaderId::Ual).ok()?.names.iter().copied().find(|n| {
        loaded_by_game(n) != LoadedByGame::Uncertain
            && slot(report, n).is_none()
            && !also_taken.iter().any(|t| t.eq_ignore_ascii_case(n))
    })
}

/// Where Ultimate ASI Loader can move so it surely loads: a free name the game loads on its own, or,
/// with Kiln on dinput8.dll, the name Kiln starts it under.
pub fn ual_move_to(report: &Report) -> Option<&'static str> {
    reliable_ual_name(report, &[]).or_else(|| crate::kiln::ual_spot(report))
}

/// Targets that move a loader from one file name to another. Its .ini comes along when it has one.
pub fn move_targets(store: &Store, game: &Path, from: &str, to: &str) -> Result<Vec<(String, Option<FileState>)>, String> {
    let mut targets = vec![];
    for ext in ["dll", "ini"] {
        let (old, new) = (format!("{from}.{ext}"), format!("{to}.{ext}"));
        let bytes = match fs::read(game.join(&old)) {
            Ok(b) => b,
            Err(_) if ext == "ini" => continue,
            Err(e) => return Err(format!("Could not read {old}: {e}")),
        };
        if ext == "ini" && game.join(&new).exists() {
            continue;
        }
        let after = state(store, &new, &bytes, None)?;
        targets.push((new, Some(after)));
        targets.push((old, None));
    }
    Ok(targets)
}

/// Downloads the latest release and plans installing it, or updating the copy already there.
pub fn plan_install(store: &Store, game: &Path, id: LoaderId) -> Result<Plan, String> {
    let item = need(id)?;
    let release = github::latest_release(item.repo)?;
    let report = scan::scan(game);
    match item.download {
        Download::Package(_) => {
            let zip = fetch_package(item, &release)?;
            return plan_package(store, game, &report, item, &release.version(), &zip);
        }
        Download::Runtime(_) => {
            let zip = fetch_package(item, &release)?;
            return crate::kiln::plan_install(store, game, &report, item, &release.version(), &zip);
        }
        _ => {}
    }
    // Several copies of the same download only need it once.
    let cache: RefCell<HashMap<String, Vec<u8>>> = RefCell::default();
    let get = |name: &str| -> Result<Vec<u8>, String> {
        let key = match item.download {
            Download::PerName => name.to_lowercase(),
            _ => String::new(),
        };
        if let Some(b) = cache.borrow().get(&key) {
            return Ok(b.clone());
        }
        let bytes = fetch(item, &release, name)?;
        cache.borrow_mut().insert(key, bytes.clone());
        Ok(bytes)
    };
    plan_dlls(store, game, &report, item, &release.version(), &get)
}

/// Plans putting these loader bytes in place. Updates every copy already installed,
/// or picks a free file name for a new install.
pub fn plan_install_bytes(
    store: &Store,
    game: &Path,
    report: &Report,
    item: &Installable,
    version: &str,
    bytes: &[u8],
) -> Result<Plan, String> {
    plan_dlls(store, game, report, item, version, &|_| Ok(bytes.to_vec()))
}

/// For a loader that is installed but not working: putting it in again repairs it.
pub(crate) fn repair_titles(item: &Installable, version: &str) -> (String, String) {
    (format!("Repair {} {version}", item.name), format!("Repaired {} {version}", item.name))
}

pub(crate) fn update_titles(item: &Installable, installed: Option<&str>, version: &str) -> (String, String) {
    match installed {
        Some(v) if v == version || !is_newer(version, v) => (
            format!("Reinstall {} {version}", item.name),
            format!("Reinstalled {} {version}", item.name),
        ),
        _ => (
            format!("Update {} to {version}", item.name),
            format!("Updated {} to {version}", item.name),
        ),
    }
}

/// `get(name)` gives the loader's DLL for the file name `name`.
fn plan_dlls(
    store: &Store,
    game: &Path,
    report: &Report,
    item: &Installable,
    version: &str,
    get: &dyn Fn(&str) -> Result<Vec<u8>, String>,
) -> Result<Plan, String> {
    let checked = |name: &str| -> Result<FileState, String> {
        let bytes = get(name)?;
        if fingerprint::inspect(&bytes).kind != item.kind {
            return Err(format!("The download doesn't look like {}, so it wasn't used.", item.name));
        }
        state(store, &format!("{name}.dll"), &bytes, Some(format!("{} {version}", item.name)))
    };

    let copies: Vec<&Slot> = report
        .slots
        .iter()
        .filter(|s| s.info.as_ref().is_some_and(|i| i.kind == item.kind))
        .collect();

    if !copies.is_empty() {
        let installed = copies[0].info.as_ref().and_then(|i| i.version.as_deref());
        let (title, done) = update_titles(item, installed, version);
        let mut targets = vec![];
        for s in &copies {
            targets.push((s.file.clone(), Some(checked(&s.name)?)));
        }
        return changes::plan(game, title, done, targets, vec![], None);
    }

    let sf_installed = report.loaders.iter().any(|l| l.id == LoaderId::ShroudForge && l.installed);
    if item.id == LoaderId::Eml && sf_installed {
        return Err(
            "ShroudForge already loads the mods folder, so EML isn't needed. Remove ShroudForge first if you want EML on its own."
                .into(),
        );
    }
    let mut notes = vec![];
    let name = match item.names.iter().find(|n| slot(report, n).is_none()) {
        Some(n) => *n,
        None if slot_kind(report, item.names[0]) == Some(DllKind::ShroudForge) => {
            let files: Vec<String> = item.names.iter().map(|n| format!("{n}.dll")).collect();
            return Err(format!(
                "ShroudForge uses {}, the names {} needs. Remove ShroudForge first if you want {} on its own.",
                files.join(" and "),
                item.name,
                item.name
            ));
        }
        None => item.names[0],
    };
    let file = format!("{name}.dll");
    if let Some(s) = slot(report, name) {
        let what = s.info.as_ref().map(|i| i.kind.label()).unwrap_or("another file");
        notes.push(format!(
            "{file} is {what} now. {} needs this name, so it takes its place.",
            item.name
        ));
    }
    if loaded_by_game(name) == LoadedByGame::Uncertain {
        let sf = report
            .loaders
            .iter()
            .any(|l| l.id == LoaderId::ShroudForge && l.complete);
        notes.push(if sf {
            format!("{file} only loads because ShroudForge is installed. Without ShroudForge, {} stops loading.", item.name)
        } else {
            format!("The game may not load {file} on its own, so {} may not start.", item.name)
        });
    }
    changes::plan(
        game,
        format!("Install {} {version}", item.name),
        format!("Installed {} {version}", item.name),
        vec![(file, Some(checked(name)?))],
        notes,
        None,
    )
}

/// ShroudForge's own list of the files it installed, from shroudforge\version.json.
fn managed_paths(game: &Path) -> Vec<String> {
    let Ok(text) = fs::read_to_string(game.join("shroudforge").join("version.json")) else {
        return vec![];
    };
    let Ok(json) = serde_json::from_str::<Value>(text.trim_start_matches('\u{feff}')) else {
        return vec![];
    };
    json.get("managedPaths")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(|p| p.replace('/', "\\"))
        .collect()
}

/// Plans putting a whole loader package (ShroudForge's zip) next to enshrouded.exe,
/// or updating the one already there.
pub fn plan_package(
    store: &Store,
    game: &Path,
    report: &Report,
    item: &Installable,
    version: &str,
    zip: &[u8],
) -> Result<Plan, String> {
    let files = unzip(zip).map_err(|e| format!("The {} download is damaged ({e}).", item.name))?;
    let is_root_dll = |rel: &str| item.names.iter().any(|n| rel.eq_ignore_ascii_case(&format!("{n}.dll")));
    let looks_right = item.names.iter().all(|n| {
        files
            .iter()
            .any(|(rel, b)| rel.eq_ignore_ascii_case(&format!("{n}.dll")) && fingerprint::inspect(b).kind == item.kind)
    });
    if !looks_right {
        return Err(format!("The download doesn't look like {}, so it wasn't used.", item.name));
    }

    let loader = report.loaders.iter().find(|l| l.id == item.id);
    let installed = loader.is_some_and(|l| l.installed);
    let mut notes = vec![];
    let mut targets = vec![];

    // Another loader on one of the names it needs: move Ultimate ASI Loader aside, replace anything else.
    let mut moved_to: Vec<&str> = vec![];
    for name in item.names {
        let Some(s) = slot(report, name) else { continue };
        let kind = s.info.as_ref().map(|i| i.kind);
        if kind == Some(item.kind) {
            continue;
        }
        // With ShroudForge installed, UAL loads under any of its names.
        let ual_to = need(LoaderId::Ual)?.names.iter().copied().find(|n| {
            slot(report, n).is_none() && !item.names.contains(n) && !moved_to.contains(n)
        });
        match (kind, ual_to) {
            (Some(DllKind::Ual), Some(to)) => {
                targets.extend(move_targets(store, game, name, to)?);
                moved_to.push(to);
                notes.push(format!(
                    "Ultimate ASI Loader moves from {name}.dll to {to}.dll, so both keep working."
                ));
            }
            _ => {
                let what = kind.map(|k| k.label()).unwrap_or("another file");
                notes.push(format!(
                    "{} is {what} now. {} needs this name, so it takes its place.",
                    s.file, item.name
                ));
            }
        }
    }
    // The move above wrote the old name's removal; the package's file for that name must win.
    targets.retain(|(rel, after)| !(after.is_none() && is_root_dll(rel)));

    for (rel, bytes) in &files {
        // Settings: which mods are on (extended.mod.json) and approvals (shroudforge\config). Keep the user's.
        let lower = rel.to_lowercase();
        let setting = lower.ends_with("extended.mod.json") || lower.starts_with("shroudforge\\config\\");
        if setting && game.join(rel).exists() {
            continue;
        }
        let what = is_root_dll(rel).then(|| format!("{} {version}", item.name));
        targets.push((rel.clone(), Some(state(store, rel, bytes, what)?)));
    }

    // Files the installed version had that this one doesn't.
    for old in managed_paths(game) {
        if !files.iter().any(|(rel, _)| rel.eq_ignore_ascii_case(&old)) && !is_root_dll(&old) {
            targets.push((old, None));
        }
    }

    let (title, done) = if installed {
        notes.push(format!("{}'s settings, and which mods are on, stay as they are.", item.name));
        match loader {
            Some(l) if !l.complete => repair_titles(item, version),
            _ => update_titles(item, loader.and_then(|l| l.version.as_deref()), version),
        }
    } else {
        (
            format!("Install {} {version}", item.name),
            format!("Installed {} {version}", item.name),
        )
    };
    changes::plan(game, title, done, targets, notes, None)
}

/// Plans removing every copy of a loader. Its mods stay where they are.
pub fn plan_remove(store: &Store, game: &Path, id: LoaderId) -> Result<Plan, String> {
    plan_remove_from(store, game, &scan::scan(game), need(id)?)
}

pub fn plan_remove_from(store: &Store, game: &Path, report: &Report, item: &Installable) -> Result<Plan, String> {
    if let Download::Runtime(_) = item.download {
        return crate::kiln::plan_remove(store, game, report);
    }
    let mut targets: Vec<(String, Option<FileState>)> = report
        .slots
        .iter()
        .filter(|s| s.info.as_ref().is_some_and(|i| i.kind == item.kind))
        .map(|s| (s.file.clone(), None))
        .collect();
    let mut notes = vec![];
    if let Download::Package(_) = item.download {
        let folder = item.name.to_lowercase();
        if game.join(&folder).is_dir() {
            targets.extend(changes::files_in(game, &folder)?.into_iter().map(|f| (f, None)));
            notes.push(format!(
                "Everything in the {folder} folder goes too, including its settings. It's all backed up."
            ));
        }
    }
    if targets.is_empty() {
        return Err(format!("{} is not installed.", item.name));
    }
    match mods_started(report, item) {
        0 => {}
        1 => notes.push("1 mod needs it and will stop loading. The mod stays where it is.".into()),
        n => notes.push(format!("{n} mods need it and will stop loading. They stay where they are.")),
    }
    changes::plan(
        game,
        format!("Remove {}", item.name),
        format!("Removed {}", item.name),
        targets,
        notes,
        None,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_versions() {
        assert!(is_newer("10.0.5", "10.0.4"));
        assert!(is_newer("v10.1.0", "10.0.5"));
        assert!(!is_newer("1.2.4", "1.2.4.0"));
        assert!(!is_newer("1.2.3", "1.2.4"));
        assert!(is_newer("1.10", "1.9"));
        assert!(!is_newer("nightly", "1.0"));
        assert!(!is_newer("1.0", "1.7.9 (build 42095151546)"));
        assert!(is_newer("1.8.0 (build 1)", "1.7.9 (build 42095151546)"));
    }

    #[test]
    fn reads_a_file_out_of_a_zip() {
        use std::io::Write;
        let mut buf = Cursor::new(vec![]);
        {
            let mut w = zip::ZipWriter::new(&mut buf);
            let opts = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated);
            w.start_file("readme.txt", opts).unwrap();
            w.write_all(b"hi").unwrap();
            w.start_file("x64/dinput8.dll", opts).unwrap();
            w.write_all(b"loader bytes").unwrap();
            w.finish().unwrap();
        }
        let zip = buf.into_inner();
        assert_eq!(from_zip(&zip, "DINPUT8.dll").unwrap(), b"loader bytes");
        assert!(from_zip(&zip, "winmm.dll").is_err());
        let all = unzip(&zip).unwrap();
        assert_eq!(all[1].0, "x64\\dinput8.dll");
    }
}
