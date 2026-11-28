//! The loaders Shroudling can install, update and remove, and the plans for doing it.
//! Loaders always come from their official GitHub releases.

use crate::changes::{self, FileState, Plan, Store};
use crate::fingerprint::{self, DllKind};
use crate::github::{self, Release};
use crate::scan::{self, LoadedByGame, LoaderId, ModLoader, Report, loaded_by_game};
use serde::Serialize;
use std::io::{Cursor, Read};
use std::path::Path;

pub enum Download {
    /// The release has the DLL itself.
    Dll(&'static str),
    /// The release has a zip with the DLL inside.
    Zip { asset: &'static str, file: &'static str },
}

pub struct Installable {
    pub id: LoaderId,
    pub name: &'static str,
    /// "owner/name" on GitHub.
    pub repo: &'static str,
    pub download: Download,
    pub kind: DllKind,
    /// File names it can take next to enshrouded.exe, best first.
    pub names: &'static [&'static str],
    /// Mods it starts, so removing it can say what stops working.
    pub starts: ModLoader,
}

pub const INSTALLABLE: &[Installable] = &[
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
];

pub fn installable(id: LoaderId) -> Option<&'static Installable> {
    INSTALLABLE.iter().find(|i| i.id == id)
}

fn need(id: LoaderId) -> Result<&'static Installable, String> {
    installable(id).ok_or_else(|| "Shroudling can't install that loader yet.".to_string())
}

/// "v10.0.5" gives [10, 0, 5]. Trailing zeros are dropped so "1.2.4.0" equals "1.2.4".
fn version_parts(v: &str) -> Option<Vec<u64>> {
    let v = v.trim().trim_start_matches(['v', 'V']);
    let core = v.split(|c: char| !(c.is_ascii_digit() || c == '.')).next()?;
    let mut parts = core
        .split('.')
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

/// Downloads the loader's DLL from a release.
pub fn fetch(item: &Installable, release: &Release) -> Result<Vec<u8>, String> {
    let missing = |n: &str| format!("The latest {} release has no {n}.", item.name);
    match item.download {
        Download::Dll(name) => github::download(release.asset(name).ok_or_else(|| missing(name))?),
        Download::Zip { asset, file } => {
            let zip = github::download(release.asset(asset).ok_or_else(|| missing(asset))?)?;
            from_zip(&zip, file).map_err(|e| format!("{asset}: {e}"))
        }
    }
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
            let mut out = vec![];
            entry
                .by_ref()
                .take(64 * 1024 * 1024)
                .read_to_end(&mut out)
                .map_err(|e| e.to_string())?;
            return Ok(out);
        }
    }
    Err(format!("{file} is not in it."))
}

fn mods_started(report: &Report, item: &Installable) -> usize {
    report.mods.iter().filter(|m| m.loader == item.starts).count()
}

/// Downloads the latest release and plans installing it, or updating the copy already there.
pub fn plan_install(store: &Store, game: &Path, id: LoaderId) -> Result<Plan, String> {
    let item = need(id)?;
    let release = github::latest_release(item.repo)?;
    let bytes = fetch(item, &release)?;
    plan_install_bytes(store, game, &scan::scan(game), item, &release.version(), &bytes)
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
    let info = fingerprint::inspect(bytes);
    if info.kind != item.kind {
        return Err(format!("The download doesn't look like {}, so it wasn't used.", item.name));
    }
    let after = FileState {
        sha256: store.put(bytes)?,
        size: bytes.len() as u64,
        what: Some(format!("{} {version}", item.name)),
    };

    let copies: Vec<&scan::Slot> = report
        .slots
        .iter()
        .filter(|s| s.info.as_ref().is_some_and(|i| i.kind == item.kind))
        .collect();
    let mut notes = vec![];

    if !copies.is_empty() {
        let installed = copies[0].info.as_ref().and_then(|i| i.version.clone());
        let (title, done) = match &installed {
            Some(v) if v == version || !is_newer(version, v) => (
                format!("Reinstall {} {version}", item.name),
                format!("Reinstalled {} {version}", item.name),
            ),
            _ => (
                format!("Update {} to {version}", item.name),
                format!("Updated {} to {version}", item.name),
            ),
        };
        let targets = copies.iter().map(|s| (s.file.clone(), Some(after.clone()))).collect();
        return changes::plan(game, title, done, targets, notes, None);
    }

    let taken = |n: &str| report.slots.iter().any(|s| s.name.eq_ignore_ascii_case(n));
    let name = item.names.iter().find(|n| !taken(n)).copied().unwrap_or(item.names[0]);
    let file = format!("{name}.dll");
    if let Some(s) = report.slots.iter().find(|s| s.name.eq_ignore_ascii_case(name)) {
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
        vec![(file, Some(after))],
        notes,
        None,
    )
}

/// Plans removing every copy of a loader. Its mods stay where they are.
pub fn plan_remove(game: &Path, id: LoaderId) -> Result<Plan, String> {
    plan_remove_from(game, &scan::scan(game), need(id)?)
}

pub fn plan_remove_from(game: &Path, report: &Report, item: &Installable) -> Result<Plan, String> {
    let targets: Vec<(String, Option<FileState>)> = report
        .slots
        .iter()
        .filter(|s| s.info.as_ref().is_some_and(|i| i.kind == item.kind))
        .map(|s| (s.file.clone(), None))
        .collect();
    if targets.is_empty() {
        return Err(format!("{} is not installed.", item.name));
    }
    let mut notes = vec![];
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
    }
}
