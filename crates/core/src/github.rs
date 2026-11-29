//! Reads a project's latest release from GitHub and downloads its files.

use crate::fingerprint::sha256_hex;
use serde::Deserialize;
use std::time::Duration;

/// Downloads bigger than this are refused.
const MAX_DOWNLOAD: u64 = 256 * 1024 * 1024;

#[derive(Debug, Clone, Deserialize)]
pub struct Release {
    pub tag_name: String,
    pub html_url: String,
    pub assets: Vec<Asset>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Asset {
    pub name: String,
    pub browser_download_url: String,
    pub size: u64,
    /// "sha256:<hex>", given by GitHub for newer uploads.
    pub digest: Option<String>,
}

impl Release {
    /// The tag without a leading "v": "v1.2.4" gives "1.2.4".
    /// ShroudForge's "v1.7.9-build.42095151546" gives "1.7.9 (build 42095151546)", as its version.json says.
    pub fn version(&self) -> String {
        let v = self.tag_name.trim_start_matches(['v', 'V']);
        match v.split_once("-build.") {
            Some((v, build)) => format!("{v} (build {build})"),
            None => v.to_string(),
        }
    }

    /// The first file whose name starts with `prefix` and ends with `suffix`.
    pub fn asset_like(&self, prefix: &str, suffix: &str) -> Option<&Asset> {
        self.assets.iter().find(|a| {
            let n = a.name.to_lowercase();
            n.starts_with(prefix) && n.ends_with(suffix)
        })
    }

    pub fn asset(&self, name: &str) -> Option<&Asset> {
        self.assets.iter().find(|a| a.name.eq_ignore_ascii_case(name))
    }
}

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(600)))
        .user_agent("Shroudling")
        .build()
        .into()
}

fn net_error(e: ureq::Error) -> String {
    match e {
        ureq::Error::StatusCode(403 | 429) => "GitHub says to wait a bit before asking again.".into(),
        ureq::Error::StatusCode(404) => "GitHub has no release for it.".into(),
        ureq::Error::StatusCode(c) => format!("GitHub answered with error {c}."),
        other => format!("Could not reach GitHub ({other})."),
    }
}

fn get_json<T: serde::de::DeserializeOwned>(url: &str) -> Result<T, ureq::Error> {
    let text = agent()
        .get(url)
        .header("Accept", "application/vnd.github+json")
        .call()?
        .body_mut()
        .read_to_string()?;
    serde_json::from_str(&text).map_err(|e| ureq::Error::BadUri(format!("GitHub's answer didn't make sense ({e})")))
}

/// A test build rather than a release: a beta, release candidate or alpha.
pub fn is_test_build(tag: &str) -> bool {
    let t = tag.to_lowercase();
    ["beta", "-rc", "alpha"].iter().any(|w| t.contains(w))
}

/// The newest release that is not a draft or pre-release. `repo` is "owner/name".
/// A project that marks every release as a pre-release (Kiln) gets its newest one that isn't a test build.
pub fn latest_release(repo: &str) -> Result<Release, String> {
    match get_json::<Release>(&format!("https://api.github.com/repos/{repo}/releases/latest")) {
        Ok(r) => Ok(r),
        Err(ureq::Error::StatusCode(404)) => {
            let all: Vec<ListedRelease> =
                get_json(&format!("https://api.github.com/repos/{repo}/releases?per_page=30")).map_err(net_error)?;
            all.into_iter()
                .find(|r| !r.draft && !is_test_build(&r.release.tag_name))
                .map(|r| r.release)
                .ok_or_else(|| "GitHub has no release for it.".into())
        }
        Err(e) => Err(net_error(e)),
    }
}

#[derive(Deserialize)]
struct ListedRelease {
    #[serde(default)]
    draft: bool,
    #[serde(flatten)]
    release: Release,
}

/// Downloads a release file and checks it against GitHub's size and SHA-256.
pub fn download(asset: &Asset) -> Result<Vec<u8>, String> {
    if asset.size > MAX_DOWNLOAD {
        return Err(format!("{} is too big to download.", asset.name));
    }
    let bytes = agent()
        .get(&asset.browser_download_url)
        .call()
        .map_err(net_error)?
        .body_mut()
        .with_config()
        .limit(MAX_DOWNLOAD)
        .read_to_vec()
        .map_err(net_error)?;
    check(asset, &bytes)?;
    Ok(bytes)
}

/// The bytes match what GitHub says the file is.
pub fn check(asset: &Asset, bytes: &[u8]) -> Result<(), String> {
    if bytes.len() as u64 != asset.size {
        return Err(format!("{} didn't download completely. Try again.", asset.name));
    }
    if let Some(want) = asset.digest.as_deref().and_then(|d| d.strip_prefix("sha256:")) {
        if !want.eq_ignore_ascii_case(&sha256_hex(bytes)) {
            return Err(format!("{} doesn't match GitHub's checksum, so it wasn't used.", asset.name));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_release() {
        let json = r#"{"tag_name":"v1.2.4","html_url":"https://github.com/x/y/releases/tag/v1.2.4","assets":[
            {"name":"dbgcore.dll","browser_download_url":"https://example/dbgcore.dll","size":3,"digest":"sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"},
            {"name":"notes.txt","browser_download_url":"https://example/notes.txt","size":1,"digest":null}]}"#;
        let r: Release = serde_json::from_str(json).unwrap();
        assert_eq!(r.version(), "1.2.4");
        let a = r.asset("DBGCORE.dll").unwrap();
        assert!(check(a, b"abc").is_ok());
        assert!(check(a, b"abd").is_err());
        assert!(check(a, b"abcd").is_err());
        assert!(check(r.asset("notes.txt").unwrap(), b"x").is_ok());
    }
}
