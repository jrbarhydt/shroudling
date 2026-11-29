//! Installs and removes Kiln's runtime, following the rules of Kiln's own installer (kiln-manage):
//! - only the parts a game client uses (the manifest's default components for the "client" side);
//! - `kiln\kiln.json` (config) only when it is missing;
//! - an existing `dinput8.dll`: ShroudForge's is replaced (its dbghelp.dll, winmm.dll and shroudforge\ stay, and
//!   Kiln runs ShroudForge mods with them); Ultimate ASI Loader moves to `xinput9_1_0.dll`; any other loader moves to
//!   `kiln\chain\`. Both are listed in `kiln\chain.ini`, so Kiln's proxy loads them.
//!
//! Every file goes through changes.rs, so it gets the same preview, backups and undo as everything else.

use crate::changes::{self, FileState, Plan, Store};
use crate::fingerprint::{self, DllKind};
use crate::install::{Installable, repair_titles, update_titles};
use crate::scan::{LoaderId, ModLoader, Report};
use serde::Deserialize;
use std::collections::BTreeMap;
use std::fs;
use std::io::{Cursor, Read};
use std::path::Path;

/// The name Kiln's installer gives Ultimate ASI Loader when it takes dinput8.dll.
pub const UAL_NAME: &str = "xinput9_1_0.dll";
const CHAIN_INI: &str = "kiln\\chain.ini";
const VORTEX_MARKER: &str = "__folder_managed_by_vortex";

#[derive(Deserialize)]
struct Manifest {
    components: BTreeMap<String, Component>,
    files: Vec<ManifestFile>,
    #[serde(default)]
    builds: Builds,
}

#[derive(Deserialize)]
struct Component {
    sides: Vec<String>,
    default: bool,
    #[serde(default)]
    requires: Vec<String>,
}

#[derive(Deserialize)]
struct ManifestFile {
    path: String,
    sha256: String,
    size: u64,
    component: String,
    #[serde(default)]
    config: bool,
}

#[derive(Deserialize, Default)]
struct Builds {
    #[serde(default)]
    client: Vec<Build>,
}

#[derive(Deserialize)]
struct Build {
    sha256: String,
}

/// The client's default components, with what they require.
fn client_components(m: &Manifest) -> Vec<String> {
    let mut out: Vec<String> = m
        .components
        .iter()
        .filter(|(_, c)| c.default && c.sides.iter().any(|s| s == "client"))
        .map(|(name, _)| name.clone())
        .collect();
    let mut i = 0;
    while i < out.len() {
        for r in m.components.get(&out[i]).map(|c| c.requires.clone()).unwrap_or_default() {
            if !out.contains(&r) {
                out.push(r);
            }
        }
        i += 1;
    }
    out
}

/// The [chain] lines of a chain.ini.
pub fn chain_lines(text: &str) -> Vec<String> {
    let mut inside = false;
    let mut out = vec![];
    for line in text.lines().map(str::trim) {
        if line.starts_with('[') {
            inside = line.eq_ignore_ascii_case("[chain]");
        } else if inside && !line.is_empty() && !line.starts_with(';') && !line.starts_with('#') {
            out.push(line.to_string());
        }
    }
    out
}

/// chain.ini with `line` added to its [chain] section (made when missing). Everything else stays.
pub fn add_chain_line(text: &str, line: &str) -> String {
    if chain_lines(text).iter().any(|l| l.eq_ignore_ascii_case(line)) {
        return text.to_string();
    }
    let mut lines: Vec<String> = text.lines().map(str::to_string).collect();
    match lines.iter().position(|l| l.trim().eq_ignore_ascii_case("[chain]")) {
        Some(at) => {
            // After the section's last non-empty line.
            let mut end = at + 1;
            while end < lines.len() && !lines[end].trim().starts_with('[') {
                end += 1;
            }
            while end > at + 1 && lines[end - 1].trim().is_empty() {
                end -= 1;
            }
            lines.insert(end, line.to_string());
        }
        None => {
            if lines.last().is_some_and(|l| !l.trim().is_empty()) {
                lines.push(String::new());
            }
            lines.push("[chain]".into());
            lines.push(line.into());
        }
    }
    lines.join("\r\n") + "\r\n"
}

fn state(store: &Store, rel: &str, bytes: &[u8], what: Option<String>) -> Result<FileState, String> {
    Ok(FileState {
        sha256: store.put(bytes)?,
        size: bytes.len() as u64,
        what: what.or_else(|| changes::describe(rel, bytes)),
    })
}

fn read(game: &Path, rel: &str) -> Result<Vec<u8>, String> {
    fs::read(game.join(rel)).map_err(|e| format!("Could not read {rel}: {e}"))
}

fn proxy_kind(report: &Report) -> Option<DllKind> {
    report
        .slots
        .iter()
        .find(|s| s.name.eq_ignore_ascii_case("dinput8"))
        .map(|s| s.info.as_ref().map(|i| i.kind).unwrap_or(DllKind::Unknown))
}

/// With Kiln on dinput8.dll, the name Ultimate ASI Loader can move to so Kiln starts it, if that name is free.
pub fn ual_spot(report: &Report) -> Option<&'static str> {
    let name = UAL_NAME.trim_end_matches(".dll");
    let free = !report.slots.iter().any(|s| s.name.eq_ignore_ascii_case(name));
    (proxy_kind(report) == Some(DllKind::Kiln) && free).then_some(name)
}

/// The kiln\chain.ini change that makes Kiln start `line` (a path relative to kiln\).
pub fn chain_target(store: &Store, game: &Path, line: &str) -> Result<(String, Option<FileState>), String> {
    let text = add_chain_line(&fs::read_to_string(game.join(CHAIN_INI)).unwrap_or_default(), line);
    Ok((CHAIN_INI.into(), Some(state(store, CHAIN_INI, text.as_bytes(), None)?)))
}

/// A free `kiln\chain\<word>-dinput8.dll`, as Kiln's installer names them.
fn chain_slot(game: &Path, word: &str) -> String {
    (1..)
        .map(|i| match i {
            1 => format!("kiln\\chain\\{word}-dinput8.dll"),
            _ => format!("kiln\\chain\\{word}-dinput8-{i}.dll"),
        })
        .find(|rel| !game.join(rel).exists())
        .unwrap()
}

/// Plans installing (or updating) Kiln's runtime from its release zip.
pub fn plan_install(
    store: &Store,
    game: &Path,
    report: &Report,
    item: &Installable,
    version: &str,
    zip: &[u8],
) -> Result<Plan, String> {
    let damaged = |e: String| format!("The Kiln download is damaged ({e}).");
    let mut archive = zip::ZipArchive::new(Cursor::new(zip)).map_err(|e| damaged(e.to_string()))?;
    let manifest: Manifest = {
        let mut text = String::new();
        archive
            .by_name("kiln-runtime.json")
            .map_err(|_| "The download doesn't look like Kiln, so it wasn't used.".to_string())?
            .read_to_string(&mut text)
            .map_err(|e| damaged(e.to_string()))?;
        serde_json::from_str(&text).map_err(|e| damaged(e.to_string()))?
    };
    let parts = client_components(&manifest);

    let mut targets: Vec<(String, Option<FileState>)> = vec![];
    let mut notes = vec![];
    let mut chain_add: Vec<String> = vec![];

    // What is on dinput8.dll now decides what happens to it.
    match proxy_kind(report) {
        None | Some(DllKind::Kiln) => {}
        Some(DllKind::ShroudForge) => notes.push(
            "ShroudForge's dinput8.dll is replaced by Kiln's. ShroudForge's other files stay, and Kiln runs your ShroudForge mods."
                .into(),
        ),
        Some(DllKind::Ual) if !game.join(UAL_NAME).exists() => {
            let bytes = read(game, "dinput8.dll")?;
            targets.push((UAL_NAME.into(), Some(state(store, UAL_NAME, &bytes, None)?)));
            chain_add.push(format!("..\\{UAL_NAME}"));
            notes.push(format!("Ultimate ASI Loader moves from dinput8.dll to {UAL_NAME}, and Kiln starts it from there."));
        }
        Some(kind) => {
            let word = if kind == DllKind::Eml { "eml" } else { "unknown" };
            let rel = chain_slot(game, word);
            let bytes = read(game, "dinput8.dll")?;
            targets.push((rel.clone(), Some(state(store, &rel, &bytes, None)?)));
            chain_add.push(rel["kiln\\".len()..].to_string());
            let what = if kind == DllKind::Unknown { "The dinput8.dll there now" } else { kind.label() };
            notes.push(format!("{what} moves to {rel}, and Kiln starts it from there."));
        }
    }

    for f in manifest.files.iter().filter(|f| parts.contains(&f.component)) {
        let rel = f.path.replace('/', "\\");
        if f.config && game.join(&rel).exists() {
            continue; // Kiln's settings: keep the player's.
        }
        let mut entry = archive.by_name(&f.path).map_err(|_| damaged(format!("{} is missing", f.path)))?;
        let mut bytes = Vec::with_capacity(f.size as usize);
        entry.read_to_end(&mut bytes).map_err(|e| damaged(e.to_string()))?;
        drop(entry);
        if rel == "dinput8.dll" && fingerprint::inspect(&bytes).kind != DllKind::Kiln {
            return Err("The download doesn't look like Kiln, so it wasn't used.".into());
        }
        let what = (rel == "dinput8.dll").then(|| format!("Kiln {version}"));
        let after = state(store, &rel, &bytes, what)?;
        if after.sha256 != f.sha256 || after.size != f.size {
            return Err(damaged(format!("{} doesn't match Kiln's list", f.path)));
        }
        targets.push((rel, Some(after)));
    }
    let proxy_ok = targets
        .iter()
        .any(|(rel, after)| rel == "dinput8.dll" && after.is_some());
    if !proxy_ok {
        return Err("The download doesn't look like Kiln, so it wasn't used.".into());
    }

    if !chain_add.is_empty() {
        let mut text = fs::read_to_string(game.join(CHAIN_INI)).unwrap_or_default();
        for line in &chain_add {
            text = add_chain_line(&text, line);
        }
        targets.push((CHAIN_INI.into(), Some(state(store, CHAIN_INI, text.as_bytes(), None)?)));
    }

    // Kiln keeps its hooks and C# mods off on a game version it hasn't checked.
    if let Ok(exe) = fs::read(game.join("enshrouded.exe")) {
        let sha = fingerprint::sha256_hex(&exe);
        let known = manifest.builds.client.iter().any(|b| b.sha256.eq_ignore_ascii_case(&sha));
        if !known && !manifest.builds.client.is_empty() {
            notes.push("This Kiln doesn't know your game version yet, so its hooks and C# mods stay off until Kiln updates.".into());
        }
    }

    let loader = report.loaders.iter().find(|l| l.id == LoaderId::Kiln);
    let (title, done) = if loader.is_some_and(|l| l.installed) {
        notes.push("Kiln's settings stay as they are.".into());
        match loader {
            Some(l) if !l.complete => repair_titles(item, version),
            _ => update_titles(item, loader.and_then(|l| l.version.as_deref()), version),
        }
    } else {
        notes.push("Kiln is a pre-release. If something doesn't work, undo this in Backups to go back.".into());
        (format!("Install Kiln {version}"), format!("Installed Kiln {version}"))
    };
    changes::plan(game, title, done, targets, notes, None)
}

/// Plans removing Kiln: its dinput8.dll and its folder, except the mods in kiln\mods.
/// A loader Kiln moved aside goes back to dinput8.dll.
pub fn plan_remove(store: &Store, game: &Path, report: &Report) -> Result<Plan, String> {
    let mut targets: Vec<(String, Option<FileState>)> = vec![];
    let mut notes = vec![];
    let kiln_proxy = proxy_kind(report) == Some(DllKind::Kiln);

    if kiln_proxy {
        let chain = fs::read_to_string(game.join(CHAIN_INI)).unwrap_or_default();
        let lines = chain_lines(&chain);
        let ual_back = lines.iter().any(|l| l.eq_ignore_ascii_case(&format!("..\\{UAL_NAME}")))
            && fs::read(game.join(UAL_NAME)).is_ok_and(|b| fingerprint::inspect(&b).kind == DllKind::Ual);
        let chained = lines
            .iter()
            .filter(|l| !l.starts_with(".."))
            .map(|l| format!("kiln\\{l}"))
            .find(|rel| game.join(rel).is_file());
        let back = if ual_back { Some(UAL_NAME.to_string()) } else { chained };
        match back {
            Some(from) => {
                let bytes = read(game, &from)?;
                targets.push(("dinput8.dll".into(), Some(state(store, "dinput8.dll", &bytes, None)?)));
                if from == UAL_NAME {
                    targets.push((from.clone(), None));
                }
                notes.push(format!("{from} goes back to dinput8.dll."));
            }
            None => {
                targets.push(("dinput8.dll".into(), None));
                if report.loaders.iter().any(|l| l.id == LoaderId::ShroudForge && l.installed) {
                    notes.push(
                        "ShroudForge's dinput8.dll isn't put back by this. Repair ShroudForge afterwards, or undo the Kiln install in Backups."
                            .into(),
                    );
                }
            }
        }
    }

    if game.join("kiln").is_dir() {
        let keep = |rel: &str| rel.to_lowercase().starts_with("kiln\\mods\\") || rel.ends_with(VORTEX_MARKER);
        targets.extend(
            changes::files_in(game, "kiln")?
                .into_iter()
                .filter(|f| !keep(f))
                .map(|f| (f, None)),
        );
        notes.push("Everything in the kiln folder goes, except your mods in kiln\\mods. It's all backed up.".into());
    }
    if targets.is_empty() {
        return Err("Kiln is not installed.".into());
    }
    let mods = report.mods.iter().filter(|m| m.loader == ModLoader::Kiln).count();
    match mods {
        0 => {}
        1 => notes.push("1 mod needs it and will stop loading.".into()),
        n => notes.push(format!("{n} mods need it and will stop loading.")),
    }
    changes::plan(game, "Remove Kiln", "Removed Kiln", targets, notes, None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chain_ini_lines_are_added_once_and_other_sections_stay() {
        let t = add_chain_line("", "..\\xinput9_1_0.dll");
        assert_eq!(t, "[chain]\r\n..\\xinput9_1_0.dll\r\n");
        let t = add_chain_line("[profile]\r\nmods\\a.dll\r\n\r\n[chain]\r\nold.dll\r\n\r\n[late]\r\nx\r\n", "chain\\unknown-dinput8.dll");
        assert_eq!(chain_lines(&t), ["old.dll", "chain\\unknown-dinput8.dll"]);
        assert!(t.contains("[profile]\r\nmods\\a.dll") && t.contains("[late]\r\nx"));
        assert_eq!(add_chain_line(&t, "OLD.dll"), t);
    }
}
