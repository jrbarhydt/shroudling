//! Reads an Enshrouded folder and reports which loaders and mods are there. Never writes anything.

use crate::fingerprint::{self, DllInfo, DllKind};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

/// DLL names a loader can sit under, next to enshrouded.exe.
pub const PROXY_NAMES: &[&str] = &[
    "winmm",
    "dinput8",
    "dbghelp",
    "dbgcore",
    "version",
    "umpdc",
    "cfgmgr32",
    "powrprof",
    "winhttp",
    "wininet",
    "dxgi",
    "d3d11",
    "d3d12",
    "dsound",
    "xinput1_3",
    "xinput1_4",
    "bcrypt",
    // Where Kiln's installer puts Ultimate ASI Loader when it takes dinput8.dll.
    "xinput9_1_0",
];

/// How sure we are that the game loads a DLL under this name on its own.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum LoadedByGame {
    /// enshrouded.exe imports it directly.
    Always,
    /// Loaded early by another system DLL. Worked in testing.
    Tested,
    /// Not known to load without help.
    Uncertain,
}

pub fn loaded_by_game(name: &str) -> LoadedByGame {
    match name {
        "dbghelp" | "dinput8" | "powrprof" | "bcrypt" => LoadedByGame::Always,
        "winmm" | "dbgcore" => LoadedByGame::Tested,
        _ => LoadedByGame::Uncertain,
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Slot {
    pub name: String,
    pub file: String,
    pub loaded_by_game: LoadedByGame,
    pub is_link: bool,
    pub info: Option<DllInfo>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum LoaderId {
    ShroudForge,
    Eml,
    Greeneye,
    Ual,
    VortexChain,
    Kiln,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Loader {
    pub id: LoaderId,
    pub name: String,
    pub installed: bool,
    /// Installed, and every file it needs is in place.
    pub complete: bool,
    pub version: Option<String>,
    pub files: Vec<String>,
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ModLoader {
    /// A folder in mods\ that ShroudForge (or EML) reads.
    ShroudForge,
    /// A folder in greeneye\ that the Greeneye Loader reads.
    Greeneye,
    /// An .asi file that UAL loads.
    Asi,
    /// A chain_*.dll file from Vortex.
    VortexChain,
    /// A folder in kiln\mods\ that Kiln loads.
    Kiln,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModEntry {
    pub id: String,
    pub name: String,
    pub version: Option<String>,
    pub path: String,
    pub loader: ModLoader,
    /// What the mod itself needs, when we can tell (e.g. a Greeneye mod sitting in mods\).
    pub needs: Option<DllKind>,
    pub enabled: Option<bool>,
    pub dll_approved: Option<bool>,
    pub vortex_managed: bool,
    pub symlinked: bool,
    pub sha256: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VortexInfo {
    pub deployment_method: Option<String>,
    pub deployed_files: usize,
    pub chain_files: Vec<String>,
    pub chain_placed: Vec<String>,
    pub symlinks_found: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Level {
    Info,
    Warning,
    Problem,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Finding {
    pub level: Level,
    pub code: String,
    pub title: String,
    pub detail: String,
    /// The mod or file it is about, relative to the game folder, when there is one.
    pub subject: Option<String>,
    /// Shroudling can fix it (see fixes.rs).
    pub fixable: bool,
}

impl Finding {
    fn fixable(mut self, subject: Option<String>) -> Self {
        self.fixable = true;
        self.subject = subject;
        self
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub game_dir: String,
    pub game_found: bool,
    pub game_running: bool,
    pub slots: Vec<Slot>,
    pub loaders: Vec<Loader>,
    pub mods: Vec<ModEntry>,
    pub vortex: Option<VortexInfo>,
    pub findings: Vec<Finding>,
}

fn is_link(p: &Path) -> bool {
    fs::symlink_metadata(p)
        .map(|m| m.file_type().is_symlink())
        .unwrap_or(false)
}

fn read_json(p: &Path) -> Option<Value> {
    let text = fs::read_to_string(p).ok()?;
    serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()
}

fn str_field(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(|x| x.as_str()).map(str::to_string)
}

fn rel(root: &Path, p: &Path) -> String {
    p.strip_prefix(root)
        .unwrap_or(p)
        .to_string_lossy()
        .replace('/', "\\")
}

/// Lists a folder's entries, sorted, case-insensitively keyed. Missing folders give an empty list.
fn entries(dir: &Path) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = fs::read_dir(dir)
        .map(|rd| rd.filter_map(|e| e.ok().map(|e| e.path())).collect())
        .unwrap_or_default();
    out.sort_by_key(|p| p.file_name().map(|n| n.to_string_lossy().to_lowercase()));
    out
}

fn find_ci(dir: &Path, file: &str) -> Option<PathBuf> {
    entries(dir).into_iter().find(|p| {
        p.file_name()
            .is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case(file))
    })
}

fn scan_slots(game: &Path) -> Vec<Slot> {
    let mut slots = vec![];
    for name in PROXY_NAMES {
        let file = format!("{name}.dll");
        let Some(path) = find_ci(game, &file) else {
            continue;
        };
        let link = is_link(&path);
        let (info, error) = match fs::read(&path) {
            Ok(bytes) => (Some(fingerprint::inspect(&bytes)), None),
            Err(e) => (None, Some(e.to_string())),
        };
        slots.push(Slot {
            name: name.to_string(),
            file,
            loaded_by_game: loaded_by_game(name),
            is_link: link,
            info,
            error,
        });
    }
    slots
}

fn slot_kind(slots: &[Slot], name: &str) -> Option<DllKind> {
    slots
        .iter()
        .find(|s| s.name == name)
        .and_then(|s| s.info.as_ref())
        .map(|i| i.kind)
}

fn slots_of(slots: &[Slot], kind: DllKind) -> Vec<&Slot> {
    slots
        .iter()
        .filter(|s| s.info.as_ref().is_some_and(|i| i.kind == kind))
        .collect()
}

/// ShroudForge's DLL approvals, keyed by mod id.
fn shroudforge_approvals(game: &Path) -> BTreeMap<String, bool> {
    let mut out = BTreeMap::new();
    let cfg = read_json(&game.join("shroudforge/config/modloader-config.json"));
    let profiles = cfg
        .as_ref()
        .and_then(|c| c.pointer("/modules/dllManager/profiles"))
        .and_then(|p| p.as_array());
    for p in profiles.into_iter().flatten() {
        if let Some(id) = str_field(p, "id") {
            let ok = p.get("approved").and_then(Value::as_bool).unwrap_or(false)
                && p.get("enabled").and_then(Value::as_bool).unwrap_or(true);
            out.insert(id, ok);
        }
    }
    out
}

fn scan_mod_folder(
    game: &Path,
    dir: &Path,
    loader: ModLoader,
    approvals: &BTreeMap<String, bool>,
) -> Vec<ModEntry> {
    let mut mods = vec![];
    for folder in entries(dir).into_iter().filter(|p| p.is_dir()) {
        let manifest = if loader == ModLoader::Kiln {
            folder.join("kiln.mod.json")
        } else {
            folder.join("mod.json")
        };
        if !manifest.exists() && !is_link(&manifest) {
            continue;
        }
        let symlinked = is_link(&manifest);
        let json = read_json(&manifest);
        let folder_name = folder
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_string();
        let id = json
            .as_ref()
            .and_then(|j| str_field(j, "id"))
            .unwrap_or(folder_name.clone());
        let name = json
            .as_ref()
            .and_then(|j| str_field(j, "name"))
            .unwrap_or(id.clone());
        let version = json.as_ref().and_then(|j| str_field(j, "version"));

        let dll = json.as_ref().and_then(|j| str_field(j, "dll"));
        let dll_bytes = dll.as_ref().and_then(|d| fs::read(folder.join(d)).ok());
        let needs = dll_bytes.as_ref().and_then(|b| {
            fingerprint::export_names(b)
                .iter()
                .any(|n| n == "GreeneyeModStart")
                .then_some(DllKind::Greeneye)
        });

        let enabled = if loader == ModLoader::ShroudForge {
            read_json(&folder.join("extended.mod.json"))
                .and_then(|e| e.get("enabled").and_then(Value::as_bool))
        } else {
            None
        };
        let dll_approved = (loader == ModLoader::ShroudForge && dll.is_some())
            .then(|| approvals.get(&id).copied().unwrap_or(false));

        mods.push(ModEntry {
            id,
            name,
            version,
            path: rel(game, &folder),
            loader,
            needs,
            enabled,
            dll_approved,
            vortex_managed: folder.join("__folder_managed_by_vortex").exists(),
            symlinked,
            sha256: dll_bytes.as_ref().map(|b| fingerprint::sha256_hex(b)),
        });
    }
    mods
}

fn scan_loose_dlls(game: &Path) -> Vec<ModEntry> {
    let mut mods = vec![];
    let dirs = [
        game.to_path_buf(),
        game.join("scripts"),
        game.join("plugins"),
    ];
    for dir in dirs {
        for p in entries(&dir) {
            let name = p
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .to_string();
            let lower = name.to_lowercase();
            let loader = if lower.ends_with(".asi") {
                ModLoader::Asi
            } else if dir == game && lower.starts_with("chain_") && lower.ends_with(".dll") {
                ModLoader::VortexChain
            } else {
                continue;
            };
            let bytes = fs::read(&p).ok();
            let stem = match loader {
                // chain_<mod>_<proxy>.dll -> <mod>
                ModLoader::VortexChain => lower
                    .trim_start_matches("chain_")
                    .rsplit_once('_')
                    .map(|(m, _)| m.to_string())
                    .unwrap_or(lower.clone()),
                _ => lower.trim_end_matches(".asi").to_string(),
            };
            let info = bytes.as_ref().map(|b| fingerprint::inspect(b));
            let pretty = info
                .as_ref()
                .filter(|i| !matches!(i.kind, DllKind::Unknown | DllKind::GreeneyeMod))
                .map(|i| i.kind.label().to_string())
                .unwrap_or(name.clone());
            mods.push(ModEntry {
                id: stem.clone(),
                name: pretty,
                version: info.and_then(|i| i.version),
                path: rel(game, &p),
                loader,
                needs: None,
                enabled: None,
                dll_approved: None,
                vortex_managed: loader == ModLoader::VortexChain,
                symlinked: is_link(&p),
                sha256: bytes.as_ref().map(|b| fingerprint::sha256_hex(b)),
            });
        }
    }
    mods
}

fn scan_vortex(game: &Path) -> Option<VortexInfo> {
    let mut manifests = vec![];
    for p in entries(game) {
        let n = p
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_lowercase();
        if n.starts_with("vortex.deployment") && n.ends_with(".json") {
            manifests.push(p);
        }
    }
    if let Some(p) = find_ci(&game.join("mods"), "vortex.deployment.json") {
        manifests.push(p);
    }
    let chain_state = read_json(&game.join(".vortex-chain.json"));
    if manifests.is_empty() && chain_state.is_none() {
        return None;
    }
    let mut method = None;
    let mut deployed = 0;
    for m in &manifests {
        if let Some(j) = read_json(m) {
            method = method.or_else(|| str_field(&j, "deploymentMethod"));
            deployed += j.get("files").and_then(Value::as_array).map_or(0, Vec::len);
        }
    }
    let chain_files = entries(game)
        .into_iter()
        .filter_map(|p| {
            let n = p.file_name()?.to_string_lossy().to_string();
            let l = n.to_lowercase();
            (l.starts_with("chain_") && l.ends_with(".dll")).then_some(n)
        })
        .collect();
    let chain_placed = chain_state
        .as_ref()
        .and_then(|c| c.get("placed"))
        .and_then(Value::as_object)
        .map(|o| o.keys().cloned().collect())
        .unwrap_or_default();
    let mut symlinks = 0;
    for dir in [game.to_path_buf(), game.join("mods")] {
        for p in entries(&dir) {
            if is_link(&p) {
                symlinks += 1;
            }
            if p.is_dir() {
                symlinks += entries(&p).iter().filter(|q| is_link(q)).count();
            }
        }
    }
    Some(VortexInfo {
        deployment_method: method,
        deployed_files: deployed,
        chain_files,
        chain_placed,
        symlinks_found: symlinks,
    })
}

fn shroudforge_version(game: &Path) -> Option<String> {
    let v = read_json(&game.join("shroudforge/version.json"))?;
    let version = str_field(&v, "version")?;
    Some(match str_field(&v, "build") {
        Some(b) => format!("{version} (build {b})"),
        None => version,
    })
}

fn build_loaders(game: &Path, slots: &[Slot], mods: &[ModEntry]) -> Vec<Loader> {
    let mut loaders = vec![];
    let names = |v: Vec<&Slot>| v.iter().map(|s| s.file.clone()).collect::<Vec<_>>();

    // ShroudForge: three proxies plus its folder.
    let sf_slots = slots_of(slots, DllKind::ShroudForge);
    let sf_dir = game.join("shroudforge").is_dir();
    let sf_installed = sf_dir || !sf_slots.is_empty();
    let mut sf_notes = vec![];
    let sf_bootstrap = slot_kind(slots, "winmm") == Some(DllKind::ShroudForge);
    if sf_installed && !sf_bootstrap {
        sf_notes.push("winmm.dll is not ShroudForge's, so ShroudForge will not start.".into());
    }
    if sf_installed && !sf_dir {
        sf_notes.push("The shroudforge folder is missing.".into());
    }
    let mut sf_files = names(sf_slots);
    if sf_dir {
        sf_files.push("shroudforge\\".into());
    }
    loaders.push(Loader {
        id: LoaderId::ShroudForge,
        name: "ShroudForge".into(),
        installed: sf_installed,
        complete: sf_installed && sf_bootstrap && sf_dir,
        version: shroudforge_version(game),
        files: sf_files,
        notes: sf_notes,
    });

    // Standalone EML: dbghelp.dll (or dinput8.dll) that is EML but not ShroudForge.
    let eml = slots_of(slots, DllKind::Eml);
    loaders.push(Loader {
        id: LoaderId::Eml,
        name: "EML (Enshrouded Mod Loader)".into(),
        installed: !eml.is_empty(),
        complete: !eml.is_empty(),
        version: eml.first().and_then(|s| s.info.as_ref()?.version.clone()),
        files: names(eml),
        notes: vec![],
    });

    // Greeneye Loader.
    let ge = slots_of(slots, DllKind::Greeneye);
    let ge_mods = mods
        .iter()
        .filter(|m| m.loader == ModLoader::Greeneye)
        .count();
    let mut ge_notes = vec![];
    if ge.len() > 1 {
        ge_notes.push("More than one copy is installed. Only the newest runs the mods.".into());
    }
    if !ge.is_empty() && ge_mods == 0 {
        ge_notes.push("No mods in the greeneye folder.".into());
    }
    loaders.push(Loader {
        id: LoaderId::Greeneye,
        name: "Greeneye Loader".into(),
        installed: !ge.is_empty(),
        complete: !ge.is_empty(),
        version: ge.first().and_then(|s| s.info.as_ref()?.version.clone()),
        files: names(ge),
        notes: ge_notes,
    });

    // Ultimate ASI Loader.
    let ual = slots_of(slots, DllKind::Ual);
    let mut ual_notes = vec![];
    for s in &ual {
        if ual_at_risk(slots, s) {
            if sf_bootstrap {
                ual_notes.push(format!(
                    "{} only loads because ShroudForge is installed. Without ShroudForge, .asi mods stop loading.",
                    s.file
                ));
            } else {
                ual_notes.push(format!(
                    "The game does not load {} on its own, so .asi mods will probably not load.",
                    s.file
                ));
            }
        }
    }
    loaders.push(Loader {
        id: LoaderId::Ual,
        name: "Ultimate ASI Loader".into(),
        installed: !ual.is_empty(),
        complete: !ual.is_empty(),
        version: ual.first().and_then(|s| s.info.as_ref()?.version.clone()),
        files: names(ual),
        notes: ual_notes,
    });

    // Kiln: its dinput8.dll plus the kiln folder. It runs C# mods and mods made for other loaders.
    let kiln_installed = game.join("kiln").join("kiln-core.dll").is_file();
    let kiln_proxy = slots_of(slots, DllKind::Kiln);
    let mut kiln_files = names(kiln_proxy.clone());
    if kiln_installed {
        kiln_files.push("kiln\\".into());
    }
    loaders.push(Loader {
        id: LoaderId::Kiln,
        name: "Kiln".into(),
        installed: kiln_installed,
        complete: kiln_installed && !kiln_proxy.is_empty(),
        version: kiln_proxy.first().and_then(|s| s.info.as_ref()?.version.clone()),
        files: kiln_files,
        notes: if kiln_installed && kiln_proxy.is_empty() {
            vec!["dinput8.dll is not Kiln's, so Kiln will not start.".into()]
        } else {
            vec![]
        },
    });

    // Vortex's chain loader (its own dinput8.dll).
    let host = slots_of(slots, DllKind::VortexChainHost);
    loaders.push(Loader {
        id: LoaderId::VortexChain,
        name: "Vortex chain loader".into(),
        installed: !host.is_empty(),
        complete: !host.is_empty(),
        version: None,
        files: names(host),
        notes: vec![],
    });
    loaders
}

/// Ultimate ASI Loader under a name the game may not load on its own. Kiln starts it under xinput9_1_0.dll.
fn ual_at_risk(slots: &[Slot], s: &Slot) -> bool {
    let kiln_starts_it = s.name == "xinput9_1_0" && slot_kind(slots, "dinput8") == Some(DllKind::Kiln);
    s.loaded_by_game == LoadedByGame::Uncertain && !kiln_starts_it
}

fn finding(
    level: Level,
    code: &str,
    title: impl Into<String>,
    detail: impl Into<String>,
) -> Finding {
    Finding {
        level,
        code: code.into(),
        title: title.into(),
        detail: detail.into(),
        subject: None,
        fixable: false,
    }
}

fn build_findings(game: &Path, r: &Report) -> Vec<Finding> {
    let mut out = vec![];
    let loader = |id| r.loaders.iter().find(|l| l.id == id).unwrap();

    if r.game_running {
        out.push(finding(
            Level::Info,
            "game-running",
            "Enshrouded is running",
            "Close the game before installing or removing anything. Its DLL files are locked while it runs.",
        ));
    }

    let sf = loader(LoaderId::ShroudForge);
    if sf.installed && !sf.complete {
        out.push(finding(
            Level::Problem,
            "shroudforge-incomplete",
            "ShroudForge is only partly installed",
            sf.notes.join(" "),
        ));
    }

    // Greeneye mods that no Greeneye Loader will see.
    let ge = loader(LoaderId::Greeneye);
    for m in &r.mods {
        if m.needs == Some(DllKind::Greeneye) && m.loader != ModLoader::Greeneye {
            let copy = r
                .mods
                .iter()
                .any(|g| g.loader == ModLoader::Greeneye && g.id == m.id);
            if !copy {
                out.push(finding(
                    Level::Problem,
                    "greeneye-mod-misplaced",
                    format!("{} needs the Greeneye Loader", m.name),
                    format!(
                        "It is in {}, but the Greeneye Loader only reads the greeneye folder. ShroudForge can load the file but cannot start it.",
                        m.path
                    ),
                ).fixable(Some(m.path.clone())));
            }
        }
    }
    // Kiln runs Greeneye mods itself.
    let kiln = loader(LoaderId::Kiln);
    if r.mods.iter().any(|m| m.loader == ModLoader::Greeneye) && !ge.installed && !kiln.complete {
        out.push(finding(
            Level::Problem,
            "greeneye-missing",
            "Greeneye mods are installed, but the Greeneye Loader is not",
            "Mods in the greeneye folder need dbgcore.dll (the Greeneye Loader) next to enshrouded.exe.",
        ).fixable(None));
    }

    // Copies that have drifted from the Vortex original.
    for copy in r
        .mods
        .iter()
        .filter(|m| matches!(m.loader, ModLoader::Greeneye | ModLoader::Asi))
    {
        let source = r.mods.iter().find(|m| {
            m.vortex_managed
                && m.id.eq_ignore_ascii_case(&copy.id)
                && matches!(m.loader, ModLoader::ShroudForge | ModLoader::VortexChain)
        });
        if let (Some(src), Some(a), Some(b)) =
            (source, &copy.sha256, source.and_then(|s| s.sha256.as_ref()))
        {
            if a != b {
                out.push(finding(
                    Level::Warning,
                    "copy-outdated",
                    format!("{} is out of date", copy.path),
                    format!(
                        "Vortex has a different version in {}. Refresh the copy.",
                        src.path
                    ),
                ).fixable(Some(copy.path.clone())));
            }
        }
    }

    if r.mods.iter().any(|m| m.loader == ModLoader::Kiln) && !kiln.installed {
        let detail = if sf.installed {
            "Mods in kiln\\mods need Kiln. Installing it replaces ShroudForge's dinput8.dll, and Kiln runs your ShroudForge mods too."
        } else {
            "Mods in kiln\\mods need Kiln."
        };
        out.push(finding(Level::Problem, "kiln-missing", "Kiln mods are installed, but Kiln is not", detail).fixable(None));
    }
    if kiln.installed && !kiln.complete {
        out.push(
            finding(
                Level::Problem,
                "kiln-incomplete",
                "Kiln is not starting",
                "dinput8.dll is not Kiln's, so Kiln and its mods don't start. Repairing Kiln puts its dinput8.dll back.",
            )
            .fixable(None),
        );
    }

    // .asi files with no ASI loader.
    let asi = r.mods.iter().filter(|m| m.loader == ModLoader::Asi).count();
    if asi > 0 && !loader(LoaderId::Ual).installed {
        out.push(finding(
            Level::Problem,
            "asi-without-ual",
            ".asi mods are installed, but no ASI loader is",
            "Install Ultimate ASI Loader so these mods load.",
        ).fixable(None));
    }
    // UAL under a name the game may not load. Fixable when a name the game does load is free.
    let better = crate::install::ual_move_to(r);
    let by_kiln = crate::install::reliable_ual_name(r, &[]).is_none();
    let uncertain = slots_of(&r.slots, DllKind::Ual)
        .into_iter()
        .filter(|s| ual_at_risk(&r.slots, s));
    for (s, note) in uncertain.zip(&loader(LoaderId::Ual).notes) {
        let f = finding(Level::Warning, "ual-slot", "Ultimate ASI Loader may not load", note.clone());
        out.push(match better {
            Some(to) => {
                let mut f = f.fixable(Some(s.file.clone()));
                let how = if by_kiln { ", where Kiln starts it," } else { "" };
                f.detail = format!("{} Moving it to {to}.dll{how} fixes this.", f.detail);
                f
            }
            None => f,
        });
    }

    if let Some(v) = &r.vortex {
        if v.deployment_method
            .as_deref()
            .is_some_and(|m| m.contains("symlink"))
            || v.symlinks_found > 0
        {
            out.push(finding(
                Level::Problem,
                "vortex-symlinks",
                "Vortex uses symlinks",
                "ShroudForge cannot read mods deployed as symlinks. In Vortex, move the mod staging folder to the game's drive and switch to hardlink deployment.",
            ));
        }
        let host = slot_kind(&r.slots, "dinput8");
        let unplaced = v.chain_files.iter().any(|c| {
            !r.mods
                .iter()
                .any(|m| m.loader == ModLoader::Asi && c.to_lowercase().contains(&m.id))
        });
        if !v.chain_files.is_empty()
            && host != Some(DllKind::VortexChainHost)
            && v.chain_placed.is_empty()
            && unplaced
        {
            out.push(finding(
                Level::Warning,
                "vortex-chain-blocked",
                "Vortex cannot load its chain files",
                "Another loader uses dinput8.dll, so Vortex's chain_*.dll files are not loaded. Load them through Ultimate ASI Loader instead.",
            ));
        }
    }

    for p in entries(game) {
        let n = p
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_lowercase();
        if p.is_dir() && n.starts_with("shroudforge-") {
            out.push(finding(
                Level::Info,
                "loose-download",
                "A ShroudForge download is unpacked in the game folder",
                format!("{} is a copy of the download. The game doesn't use it, so it can go.", rel(game, &p)),
            ).fixable(Some(rel(game, &p))));
        }
    }

    out.sort_by(|a, b| b.level.cmp(&a.level));
    out
}

/// True while enshrouded.exe is running. Windows keeps a running exe locked for writing.
/// Opening it for writing changes nothing. (Opening for append is allowed even while it runs.)
pub fn game_running(game: &Path) -> bool {
    #[cfg(windows)]
    {
        match fs::OpenOptions::new()
            .write(true)
            .open(game.join("enshrouded.exe"))
        {
            Ok(_) => false,
            Err(e) => e.raw_os_error() == Some(32),
        }
    }
    #[cfg(not(windows))]
    {
        let _ = game;
        false
    }
}

pub fn scan(game: &Path) -> Report {
    let game_found = game.join("enshrouded.exe").is_file();
    let slots = scan_slots(game);
    let approvals = shroudforge_approvals(game);
    let mut mods = scan_mod_folder(game, &game.join("mods"), ModLoader::ShroudForge, &approvals);
    mods.extend(scan_mod_folder(
        game,
        &game.join("greeneye"),
        ModLoader::Greeneye,
        &approvals,
    ));
    mods.extend(scan_mod_folder(
        game,
        &game.join("kiln").join("mods"),
        ModLoader::Kiln,
        &approvals,
    ));
    mods.extend(scan_loose_dlls(game));
    let loaders = build_loaders(game, &slots, &mods);
    let mut report = Report {
        game_dir: game.to_string_lossy().to_string(),
        game_found,
        game_running: game_found && game_running(game),
        slots,
        loaders,
        mods,
        vortex: scan_vortex(game),
        findings: vec![],
    };
    report.findings = build_findings(game, &report);
    report
}
