//! Turns findings into plans. Each fix is an ordinary change, so it gets the same preview,
//! backups and undo as installing a loader.

use crate::changes::{self, FileState, Plan, Store};
use crate::install;
use crate::scan::{self, LoaderId, ModEntry, ModLoader, Report};
use serde::Deserialize;
use std::fs;
use std::path::Path;

/// Which finding to fix, as the scan reported it.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FixKey {
    pub code: String,
    pub subject: Option<String>,
}

/// Vortex marks folders it manages with this file. A copy made by Shroudling is not Vortex's.
const VORTEX_MARKER: &str = "__folder_managed_by_vortex";

/// Part of a plan: what one fix does.
struct Piece {
    title: String,
    targets: Vec<(String, Option<FileState>)>,
    notes: Vec<String>,
}

impl From<Plan> for Piece {
    fn from(p: Plan) -> Self {
        Piece {
            title: p.title,
            targets: p.steps.into_iter().map(|s| (s.path, s.after)).collect(),
            notes: p.notes,
        }
    }
}

/// Every file under `dir`, relative to `game`, skipping Vortex's marker.
fn files_under(game: &Path, dir: &Path) -> Result<Vec<String>, String> {
    let mut out = vec![];
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        let entries = fs::read_dir(&d).map_err(|e| format!("Could not read {}: {e}", d.display()))?;
        for e in entries.flatten() {
            let p = e.path();
            if p.is_dir() {
                stack.push(p);
            } else if p.file_name().is_some_and(|n| n != VORTEX_MARKER) {
                let rel = p.strip_prefix(game).map_err(|_| "A mod file is outside the game folder.")?;
                out.push(rel.to_string_lossy().replace('/', "\\"));
            }
        }
    }
    out.sort();
    Ok(out)
}

/// Targets that make `to` hold a copy of every file in `from` (both relative to the game folder).
/// Files only in `to` are left alone, so a mod's own settings survive.
fn copy_targets(store: &Store, game: &Path, from: &str, to: &str) -> Result<Vec<(String, Option<FileState>)>, String> {
    let mut targets = vec![];
    for rel in files_under(game, &game.join(from))? {
        let bytes = fs::read(game.join(&rel)).map_err(|e| format!("Could not read {rel}: {e}"))?;
        let inner = rel[from.len()..].trim_start_matches('\\');
        let dest = format!("{to}\\{inner}");
        let what = changes::describe(&dest, &bytes);
        targets.push((
            dest,
            Some(FileState { sha256: store.put(&bytes)?, size: bytes.len() as u64, what }),
        ));
    }
    if targets.is_empty() {
        return Err(format!("{from} is empty."));
    }
    Ok(targets)
}

fn mod_at<'a>(report: &'a Report, path: &str) -> Result<&'a ModEntry, String> {
    report
        .mods
        .iter()
        .find(|m| m.path.eq_ignore_ascii_case(path))
        .ok_or_else(|| format!("{path} is no longer there. Look again."))
}

/// The folder name a mod path ends in: "mods\radiance" gives "radiance".
fn last(path: &str) -> &str {
    path.rsplit('\\').next().unwrap_or(path)
}

fn piece(store: &Store, game: &Path, report: &Report, key: &FixKey) -> Result<Piece, String> {
    let subject = || key.subject.as_deref().ok_or("This fix needs to know which mod.".to_string());
    match key.code.as_str() {
        "greeneye-missing" => Ok(install::plan_install(store, game, LoaderId::Greeneye)?.into()),
        "asi-without-ual" => Ok(install::plan_install(store, game, LoaderId::Ual)?.into()),

        // A Greeneye mod sitting where ShroudForge reads: put a copy where the Greeneye Loader reads.
        // The original stays, because Vortex manages it.
        "greeneye-mod-misplaced" => {
            let m = mod_at(report, subject()?)?;
            let to = format!("greeneye\\{}", last(&m.path));
            Ok(Piece {
                title: format!("Copy {} into the greeneye folder", m.name),
                targets: copy_targets(store, game, &m.path, &to)?,
                notes: vec![format!("{} stays where it is, so Vortex still manages it.", m.path)],
            })
        }

        // A copy that drifted from the Vortex original: copy the original over it again.
        "copy-outdated" => {
            let copy = mod_at(report, subject()?)?;
            let source = report
                .mods
                .iter()
                .find(|m| {
                    m.vortex_managed
                        && m.id.eq_ignore_ascii_case(&copy.id)
                        && matches!(m.loader, ModLoader::ShroudForge | ModLoader::VortexChain)
                })
                .ok_or("Vortex's copy is no longer there. Look again.")?;
            let targets = if copy.loader == ModLoader::Asi {
                // chain_<mod>_<proxy>.dll -> <mod>.asi: the same file under the name UAL loads.
                let bytes = fs::read(game.join(&source.path)).map_err(|e| format!("Could not read {}: {e}", source.path))?;
                let what = changes::describe(&copy.path, &bytes);
                vec![(
                    copy.path.clone(),
                    Some(FileState { sha256: store.put(&bytes)?, size: bytes.len() as u64, what }),
                )]
            } else {
                copy_targets(store, game, &source.path, &copy.path)?
            };
            Ok(Piece {
                title: format!("Refresh {} from Vortex", copy.path),
                targets,
                notes: vec![],
            })
        }

        _ => Err("Shroudling can't fix this one for you yet.".into()),
    }
}

/// One plan that fixes all of these findings.
pub fn plan_fixes(store: &Store, game: &Path, keys: &[FixKey]) -> Result<Plan, String> {
    let report = scan::scan(game);
    let mut pieces = vec![];
    for key in keys {
        let found = report.findings.iter().any(|f| f.fixable && f.code == key.code && f.subject == key.subject);
        if !found {
            if keys.len() == 1 {
                return Err("That's already fixed, or it changed. Look again.".into());
            }
            continue;
        }
        pieces.push(piece(store, game, &report, key)?);
    }
    let (title, done) = match pieces.as_slice() {
        [] => return Err("Nothing here can be fixed automatically.".into()),
        [one] => (one.title.clone(), done_title(&one.title)),
        many => (format!("Fix {} problems", many.len()), format!("Fixed {} problems", many.len())),
    };
    let notes = pieces.iter().flat_map(|p| p.notes.clone()).collect();
    let targets = pieces.into_iter().flat_map(|p| p.targets).collect();
    changes::plan(game, title, done, targets, notes, None)
}

/// "Copy X into the greeneye folder" gives "Copied X into the greeneye folder".
fn done_title(title: &str) -> String {
    for (now, past) in [("Install ", "Installed "), ("Copy ", "Copied "), ("Refresh ", "Refreshed "), ("Update ", "Updated ")] {
        if let Some(rest) = title.strip_prefix(now) {
            return format!("{past}{rest}");
        }
    }
    title.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn past_tense_titles() {
        assert_eq!(done_title("Copy Radiance into the greeneye folder"), "Copied Radiance into the greeneye folder");
        assert_eq!(done_title("Install Greeneye Loader 1.2.4"), "Installed Greeneye Loader 1.2.4");
        assert_eq!(last("mods\\radiance"), "radiance");
    }
}

#[cfg(test)]
mod copy_tests {
    use super::*;

    #[test]
    fn copies_a_mod_folder_without_the_vortex_marker() {
        let dir = std::env::temp_dir().join(format!("shroudling-fix-copy-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let game = dir.join("game");
        fs::create_dir_all(game.join("mods/radiance/assets")).unwrap();
        fs::write(game.join("mods/radiance/mod.json"), b"{}").unwrap();
        fs::write(game.join("mods/radiance/assets/a.txt"), b"a").unwrap();
        fs::write(game.join("mods/radiance").join(VORTEX_MARKER), b"").unwrap();
        let store = Store::new(dir.join("backups"));
        let t = copy_targets(&store, &game, r"mods\radiance", r"greeneye\radiance").unwrap();
        let paths: Vec<&str> = t.iter().map(|(p, _)| p.as_str()).collect();
        assert_eq!(paths, [r"greeneye\radiance\assets\a.txt", r"greeneye\radiance\mod.json"]);
    }
}
