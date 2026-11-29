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

#[test]
fn ual_moves_to_a_name_the_game_loads() {
    let (game, store) = fake_game("ual");
    let ual: Vec<u8> = "Ultimate-ASI-Loader".encode_utf16().flat_map(|c| c.to_le_bytes()).collect();
    fs::write(game.join("version.dll"), &ual).unwrap();
    fs::write(game.join("version.ini"), b"[settings]").unwrap();
    let r = scan(&game);
    let f = r.findings.iter().find(|f| f.code == "ual-slot").unwrap();
    assert!(f.fixable && f.detail.contains("dinput8.dll"), "{}", f.detail);

    let p = plan_fixes(&store, &game, &[key("ual-slot", "version.dll")]).unwrap();
    assert_eq!(p.title, "Move Ultimate ASI Loader to dinput8.dll");
    apply(&store, &game, &p).unwrap();
    assert_eq!(fs::read(game.join("dinput8.dll")).unwrap(), ual);
    assert!(game.join("dinput8.ini").exists());
    assert!(!game.join("version.dll").exists() && !game.join("version.ini").exists());
    assert!(!scan(&game).findings.iter().any(|f| f.code == "ual-slot"));
}

#[test]
fn ual_is_not_fixable_when_no_better_name_is_free() {
    let (game, _) = fake_game("ual-stuck");
    let ual: Vec<u8> = "Ultimate-ASI-Loader".encode_utf16().flat_map(|c| c.to_le_bytes()).collect();
    fs::write(game.join("version.dll"), &ual).unwrap();
    fs::write(game.join("dinput8.dll"), b"other").unwrap();
    fs::write(game.join("winmm.dll"), b"other").unwrap();
    let f = scan(&game).findings.into_iter().find(|f| f.code == "ual-slot").unwrap();
    assert!(!f.fixable);
}

#[test]
fn a_leftover_shroudforge_download_is_removed_with_its_folders() {
    let (game, store) = fake_game("loose");
    let dir = game.join("shroudforge-1.7.9-42095151546");
    fs::create_dir_all(dir.join("shroudforge")).unwrap();
    fs::write(dir.join("winmm.dll"), b"sf").unwrap();
    fs::write(dir.join("shroudforge/version.json"), b"{}").unwrap();
    let f = scan(&game).findings.into_iter().find(|f| f.code == "loose-download").unwrap();
    assert!(f.fixable);

    let p = plan_fixes(&store, &game, &[key("loose-download", "shroudforge-1.7.9-42095151546")]).unwrap();
    assert_eq!(p.steps.len(), 2);
    let change = apply(&store, &game, &p).unwrap();
    assert!(!dir.exists());
    assert!(!scan(&game).findings.iter().any(|f| f.code == "loose-download"));

    // Undo brings it all back.
    let u = shroudling_core::changes::plan_undo(&store, &game, &change.id).unwrap();
    apply(&store, &game, &u).unwrap();
    assert!(dir.join("shroudforge/version.json").exists());
}
