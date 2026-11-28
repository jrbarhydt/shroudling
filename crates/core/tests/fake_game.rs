use shroudling_core::scan::{Level, ModLoader, scan};
use std::fs;
use std::path::PathBuf;

fn fake_game(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("shroudling-test-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("mods")).unwrap();
    fs::write(dir.join("enshrouded.exe"), b"MZ").unwrap();
    dir
}

#[test]
fn empty_game_has_nothing_installed() {
    let dir = fake_game("empty");
    let r = scan(&dir);
    assert!(r.game_found);
    assert!(r.slots.is_empty());
    assert!(r.loaders.iter().all(|l| !l.installed));
    assert!(r.findings.is_empty());
}

#[test]
fn half_installed_shroudforge_is_a_problem() {
    let dir = fake_game("sf");
    fs::write(dir.join("dinput8.dll"), b"..shroudforge/config..").unwrap();
    fs::write(dir.join("winmm.dll"), b"%s\\InventoryLock.ini").unwrap();
    fs::create_dir_all(dir.join("shroudforge")).unwrap();
    let r = scan(&dir);
    let sf = r.loaders.iter().find(|l| l.name == "ShroudForge").unwrap();
    assert!(sf.installed && !sf.complete);
    assert!(
        r.findings
            .iter()
            .any(|f| f.code == "shroudforge-incomplete" && f.level == Level::Problem)
    );
}

#[test]
fn asi_copy_that_differs_from_vortex_is_flagged() {
    let dir = fake_game("asi");
    fs::write(dir.join("chain_inventorylock_winmm.dll"), b"new version").unwrap();
    fs::write(dir.join("InventoryLock.asi"), b"old version").unwrap();
    let r = scan(&dir);
    assert!(r.mods.iter().any(|m| m.loader == ModLoader::Asi));
    assert!(r.findings.iter().any(|f| f.code == "copy-outdated"));
    assert!(r.findings.iter().any(|f| f.code == "asi-without-ual"));
}

#[test]
fn greeneye_mod_without_loader_is_flagged() {
    let dir = fake_game("ge");
    fs::create_dir_all(dir.join("greeneye/radiance")).unwrap();
    fs::write(
        dir.join("greeneye/radiance/mod.json"),
        br#"{"id":"radiance","name":"Radiance","dll":"radiance.dll"}"#,
    )
    .unwrap();
    let r = scan(&dir);
    assert!(r.findings.iter().any(|f| f.code == "greeneye-missing"));
}

#[test]
fn kiln_mod_without_kiln_is_flagged() {
    let dir = fake_game("kiln");
    fs::create_dir_all(dir.join("kiln/mods/multi-planter")).unwrap();
    fs::write(
        dir.join("kiln/mods/multi-planter/kiln.mod.json"),
        br#"{"id":"multi-planter","name":"Multi Planter","version":"0.5.0"}"#,
    )
    .unwrap();
    let r = scan(&dir);
    assert!(
        r.mods
            .iter()
            .any(|m| m.loader == ModLoader::Kiln && m.name == "Multi Planter")
    );
    assert!(r.findings.iter().any(|f| f.code == "kiln-missing"));
}
