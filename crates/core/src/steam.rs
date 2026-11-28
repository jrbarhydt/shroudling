//! Finds the Enshrouded folder through Steam's library list.

use std::path::{Path, PathBuf};

pub const APP_ID: &str = "1203620";

/// Library paths from Steam's libraryfolders.vdf.
pub fn library_paths(vdf: &str) -> Vec<PathBuf> {
    vdf.lines()
        .filter_map(|line| {
            let parts: Vec<&str> = line.split('"').collect();
            // A line looks like:   "path"   "J:\\SteamLibrary"
            (parts.len() >= 5 && parts[1].eq_ignore_ascii_case("path"))
                .then(|| PathBuf::from(parts[3].replace("\\\\", "\\")))
        })
        .collect()
}

/// Enshrouded folders found in the given Steam libraries.
pub fn game_dirs(libraries: &[PathBuf]) -> Vec<PathBuf> {
    libraries
        .iter()
        .map(|l| l.join("steamapps").join("common").join("Enshrouded"))
        .filter(|d| d.join("enshrouded.exe").is_file())
        .collect()
}

#[cfg(windows)]
fn steam_root() -> Option<PathBuf> {
    use winreg::{RegKey, enums::HKEY_CURRENT_USER};
    let key = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey("Software\\Valve\\Steam")
        .ok()?;
    let path: String = key.get_value("SteamPath").ok()?;
    Some(PathBuf::from(path))
}

#[cfg(not(windows))]
fn steam_root() -> Option<PathBuf> {
    None
}

/// Looks for Enshrouded in every Steam library on this PC.
pub fn find_game() -> Vec<PathBuf> {
    let Some(root) = steam_root() else {
        return vec![];
    };
    let vdf = std::fs::read_to_string(root.join("steamapps").join("libraryfolders.vdf"))
        .unwrap_or_default();
    let mut libs = library_paths(&vdf);
    libs.push(root);
    let mut found = game_dirs(&libs);
    found.dedup();
    found
}

pub fn looks_like_game_dir(dir: &Path) -> bool {
    dir.join("enshrouded.exe").is_file()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_library_paths() {
        let vdf = "\"libraryfolders\"\n{\n\t\"0\"\n\t{\n\t\t\"path\"\t\t\"C:\\\\Program Files (x86)\\\\Steam\"\n\t}\n\t\"1\"\n\t{\n\t\t\"path\"\t\t\"J:\\\\SteamLibrary\"\n\t\t\"apps\"\n\t}\n}\n";
        let libs = library_paths(vdf);
        assert_eq!(
            libs,
            vec![
                PathBuf::from("C:\\Program Files (x86)\\Steam"),
                PathBuf::from("J:\\SteamLibrary")
            ]
        );
    }
}
