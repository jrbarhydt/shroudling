use shroudling_core::changes::{Store, apply};
use shroudling_core::fixes::{FixKey, plan_fixes};
use shroudling_core::scan::scan;
use std::fs;
use std::path::PathBuf;

fn fake_game(name: &str) -> (PathBuf, Store) {
    let root = std::env::temp_dir().join(format!("shroudling-fixes-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let game = root.join("game");
    fs::create_dir_all(game.join("mods")).unwrap();
    fs::write(game.join("enshrouded.exe"), b"MZ").unwrap();
    (game, Store::new(root.join("backups")))
}

fn key(code: &str, subject: &str) -> FixKey {
    FixKey { code: code.into(), subject: Some(subject.into()) }
}

#[test]
fn outdated_asi_copy_is_refreshed_from_vortex() {
    let (game, store) = fake_game("asi");
    fs::write(game.join("chain_inventorylock_winmm.dll"), b"new version").unwrap();
    fs::write(game.join("InventoryLock.asi"), b"old version").unwrap();
    let r = scan(&game);
    let f = r.findings.iter().find(|f| f.code == "copy-outdated").unwrap();
    assert!(f.fixable);
    assert_eq!(f.subject.as_deref(), Some("InventoryLock.asi"));

    let p = plan_fixes(&store, &game, &[key("copy-outdated", "InventoryLock.asi")]).unwrap();
    assert_eq!(p.title, "Refresh InventoryLock.asi from Vortex");
    assert_eq!(p.steps.len(), 1);
    apply(&store, &game, &p).unwrap();
    assert_eq!(fs::read(game.join("InventoryLock.asi")).unwrap(), b"new version");
    assert!(!scan(&game).findings.iter().any(|f| f.code == "copy-outdated"));
}

#[test]
fn outdated_greeneye_copy_is_refreshed_and_keeps_its_own_files() {
    let (game, store) = fake_game("ge");
    let src = game.join("mods/radiance");
    let copy = game.join("greeneye/radiance");
    fs::create_dir_all(&src).unwrap();
    fs::create_dir_all(&copy).unwrap();
    let manifest = br#"{"id":"radiance","name":"Radiance","dll":"radiance.dll"}"#;
    fs::write(src.join("mod.json"), manifest).unwrap();
    fs::write(src.join("radiance.dll"), b"v2").unwrap();
    fs::write(src.join("__folder_managed_by_vortex"), b"").unwrap();
    fs::write(copy.join("mod.json"), manifest).unwrap();
    fs::write(copy.join("radiance.dll"), b"v1").unwrap();
    fs::write(copy.join("settings.ini"), b"mine").unwrap();

    let p = plan_fixes(&store, &game, &[key("copy-outdated", r"greeneye\radiance")]).unwrap();
    // mod.json is already the same, so only the DLL changes.
    assert_eq!(p.steps.len(), 1);
    assert_eq!(p.steps[0].path, r"greeneye\radiance\radiance.dll");
    apply(&store, &game, &p).unwrap();
    assert_eq!(fs::read(copy.join("radiance.dll")).unwrap(), b"v2");
    assert_eq!(fs::read(copy.join("settings.ini")).unwrap(), b"mine");
    assert!(!copy.join("__folder_managed_by_vortex").exists());
}

#[test]
fn stale_or_unfixable_findings_are_refused() {
    let (game, store) = fake_game("none");
    assert!(plan_fixes(&store, &game, &[key("copy-outdated", "x.asi")]).is_err());
    let r = plan_fixes(&store, &game, &[FixKey { code: "vortex-symlinks".into(), subject: None }]);
    assert!(r.is_err());
}
