//! Works out what a DLL is from its bytes: which loader or mod it belongs to, and its version.

use memchr::memmem;
use pelite::pe64::{Pe, PeFile};
use serde::Serialize;
use sha2::{Digest, Sha256};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum DllKind {
    ShroudForge,
    Eml,
    Greeneye,
    Ual,
    VortexChainHost,
    InventoryLock,
    Shroudtopia,
    GreeneyeMod,
    Unknown,
}

impl DllKind {
    pub fn label(self) -> &'static str {
        match self {
            DllKind::ShroudForge => "ShroudForge",
            DllKind::Eml => "EML",
            DllKind::Greeneye => "Greeneye Loader",
            DllKind::Ual => "Ultimate ASI Loader",
            DllKind::VortexChainHost => "Vortex chain loader",
            DllKind::InventoryLock => "InventoryLock",
            DllKind::Shroudtopia => "Shroudtopia",
            DllKind::GreeneyeMod => "Greeneye mod",
            DllKind::Unknown => "Unknown",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DllInfo {
    pub kind: DllKind,
    pub product: Option<String>,
    pub version: Option<String>,
    pub sha256: String,
    pub size: u64,
}

fn has(hay: &[u8], needle: &str) -> bool {
    memmem::find(hay, needle.as_bytes()).is_some()
}

fn has_wide(hay: &[u8], needle: &str) -> bool {
    let wide: Vec<u8> = needle
        .encode_utf16()
        .flat_map(|c| c.to_le_bytes())
        .collect();
    memmem::find(hay, &wide).is_some()
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

/// ProductName and FileVersion from the version resource, if the file has one.
fn version_strings(pe: &PeFile) -> (Option<String>, Option<String>) {
    let Ok(res) = pe.resources() else {
        return (None, None);
    };
    let Ok(vi) = res.version_info() else {
        return (None, None);
    };
    let langs = vi.translation();
    let Some(lang) = langs.first() else {
        return (None, None);
    };
    let clean = |s: String| {
        let t = s.trim_matches(char::from(0)).trim().to_string();
        (!t.is_empty()).then_some(t)
    };
    let product = vi.value(*lang, "ProductName").and_then(clean);
    let mut version = vi.value(*lang, "FileVersion").and_then(clean);
    if version.is_none() {
        if let Some(f) = vi.fixed() {
            let v = f.dwFileVersion;
            version = Some(format!("{}.{}.{}.{}", v.Major, v.Minor, v.Patch, v.Build));
        }
    }
    (product, version)
}

/// Names of the functions a DLL exports.
pub fn export_names(bytes: &[u8]) -> Vec<String> {
    let Ok(pe) = PeFile::from_bytes(bytes) else {
        return vec![];
    };
    let Ok(exports) = pe.exports() else {
        return vec![];
    };
    let Ok(by) = exports.by() else { return vec![] };
    by.iter_names()
        .filter_map(|(name, _)| name.ok().map(|n| n.to_string()))
        .collect()
}

pub fn inspect(bytes: &[u8]) -> DllInfo {
    let (product, version) = match PeFile::from_bytes(bytes) {
        Ok(pe) => version_strings(&pe),
        Err(_) => (None, None),
    };
    let product_is = |s: &str| product.as_deref().is_some_and(|p| p.contains(s));

    let kind = if product_is("Greeneye Loader") || has_wide(bytes, "Greeneye Loader") {
        DllKind::Greeneye
    } else if product_is("Ultimate-ASI-Loader") || product_is("Ultimate ASI Loader") || has_wide(bytes, "Ultimate-ASI-Loader") {
        DllKind::Ual
    } else if has(bytes, "ENSHROUDED_VORTEX_CHAIN_HOST") {
        DllKind::VortexChainHost
    } else if has(bytes, "shroudforge/") || has(bytes, "shroudforge-runtime.dll") {
        DllKind::ShroudForge
    } else if has(bytes, "crates\\mod-loader-lua") || has(bytes, "eml::lua") {
        DllKind::Eml
    } else if has(bytes, "Inventory Lock") || has(bytes, "InventoryLock.ini") {
        DllKind::InventoryLock
    } else if has(bytes, "shroudtopia") {
        DllKind::Shroudtopia
    } else if export_names(bytes).iter().any(|n| n == "GreeneyeModStart") {
        DllKind::GreeneyeMod
    } else {
        DllKind::Unknown
    };

    // The Greeneye loader's own FileVersion is reliable; others may lack one.
    DllInfo {
        kind,
        product,
        version,
        sha256: sha256_hex(bytes),
        size: bytes.len() as u64,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unknown_for_random_bytes() {
        let info = inspect(b"not a dll at all");
        assert_eq!(info.kind, DllKind::Unknown);
        assert_eq!(info.size, 16);
    }

    #[test]
    fn markers_are_found() {
        assert_eq!(
            inspect(b"xx ENSHROUDED_VORTEX_CHAIN_HOST 1").kind,
            DllKind::VortexChainHost
        );
        assert_eq!(
            inspect(b"loads shroudforge/shroudforge-runtime.dll").kind,
            DllKind::ShroudForge
        );
        assert_eq!(
            inspect(b"src crates\\mod-loader-lua\\src").kind,
            DllKind::Eml
        );
        assert_eq!(
            inspect(b"%s\\InventoryLock.ini").kind,
            DllKind::InventoryLock
        );
        let wide: Vec<u8> = "Greeneye Loader"
            .encode_utf16()
            .flat_map(|c| c.to_le_bytes())
            .collect();
        assert_eq!(inspect(&wide).kind, DllKind::Greeneye);
    }

    #[test]
    fn sha256_matches_known_value() {
        assert_eq!(
            sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }
}
