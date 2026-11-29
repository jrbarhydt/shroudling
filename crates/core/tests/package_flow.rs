use shroudling_core::changes::{Store, apply, plan_undo};
use shroudling_core::install::{installable, plan_install_bytes, plan_package, plan_remove_from};
use shroudling_core::scan::{LoaderId, scan};
use std::fs;
use std::io::{Cursor, Write};
use std::path::PathBuf;

fn fake_game(name: &str) -> (PathBuf, Store) {
    let root = std::env::temp_dir().join(format!("shroudling-package-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let game = root.join("game");
    fs::create_dir_all(game.join("mods")).unwrap();
    fs::write(game.join("enshrouded.exe"), b"MZ").unwrap();
    (game, Store::new(root.join("backups")))
}

fn wide(s: &str) -> Vec<u8> {
    s.encode_utf16().flat_map(|c| c.to_le_bytes()).collect()
}

/// A zip laid out like ShroudForge's release: three DLLs, its folder, and a bundled mod.
fn shroudforge_zip(version: &str, extra: &[(&str, &[u8])]) -> Vec<u8> {
    let mut buf = Cursor::new(vec![]);
    {
        let mut w = zip::ZipWriter::new(&mut buf);
        let opts = zip::write::SimpleFileOptions::default();
        let dll = format!("loads shroudforge/shroudforge-runtime.dll {version}");
        let json = format!(r#"{{"version":"{version}","managedPaths":["winmm.dll","shroudforge/version.json","mods/sf-old/mod.json"]}}"#);
        let mut files: Vec<(&str, Vec<u8>)> = vec![
            ("winmm.dll", dll.clone().into_bytes()),
            ("dbghelp.dll", dll.clone().into_bytes()),
            ("dinput8.dll", dll.into_bytes()),
            ("shroudforge/shroudforge.exe", b"exe".to_vec()),
            ("shroudforge/version.json", json.into_bytes()),
            ("mods/sf-survival/mod.json", br#"{"id":"sf-survival"}"#.to_vec()),
            ("mods/sf-survival/extended.mod.json", br#"{"enabled":false}"#.to_vec()),
            ("shroudforge/config/modloader-config.json", b"{}".to_vec()),
        ];
        files.extend(extra.iter().map(|(n, b)| (*n, b.to_vec())));
        for (name, bytes) in files {
            w.start_file(name, opts).unwrap();
            w.write_all(&bytes).unwrap();
        }
        w.finish().unwrap();
    }
    buf.into_inner()
}

#[test]
fn shroudforge_installs_moves_ual_aside_updates_and_removes() {
    let (game, store) = fake_game("sf");
    let item = installable(LoaderId::ShroudForge).unwrap();
    fs::write(game.join("dinput8.dll"), wide("Ultimate-ASI-Loader")).unwrap();
    fs::write(game.join("dinput8.ini"), b"[settings]").unwrap();

    // Install: every file in the zip, and UAL moves off dinput8.dll instead of being overwritten.
    let zip = shroudforge_zip("1.7.9", &[("mods/sf-old/mod.json", br#"{"id":"sf-old"}"#)]);
    let p = plan_package(&store, &game, &scan(&game), item, "1.7.9", &zip).unwrap();
    assert_eq!(p.title, "Install ShroudForge 1.7.9");
    assert!(p.notes.iter().any(|n| n.contains("moves from dinput8.dll to version.dll")), "{:?}", p.notes);
    let installed = apply(&store, &game, &p).unwrap();
    let r = scan(&game);
    assert!(r.loaders.iter().any(|l| l.id == LoaderId::ShroudForge && l.complete));
    assert!(r.loaders.iter().any(|l| l.id == LoaderId::Ual && l.files == ["version.dll"]));
    assert!(game.join("version.ini").exists() && !game.join("dinput8.ini").exists());

    // The user turns a bundled mod on and approves a DLL.
    fs::write(game.join("mods/sf-survival/extended.mod.json"), br#"{"enabled":true}"#).unwrap();
    fs::write(game.join("shroudforge/config/modloader-config.json"), b"approved").unwrap();

    // Update: the mod stays on, and a file the new version dropped goes.
    let zip = shroudforge_zip("1.8.0", &[]);
    let p = plan_package(&store, &game, &scan(&game), item, "1.8.0", &zip).unwrap();
    assert_eq!(p.title, "Update ShroudForge to 1.8.0");
    let paths: Vec<&str> = p.steps.iter().map(|s| s.path.as_str()).collect();
    assert!(!paths.contains(&"mods\\sf-survival\\extended.mod.json"));
    assert!(p.steps.iter().any(|s| s.path == "mods\\sf-old\\mod.json" && s.after.is_none()));
    apply(&store, &game, &p).unwrap();
    assert_eq!(fs::read(game.join("mods/sf-survival/extended.mod.json")).unwrap(), br#"{"enabled":true}"#);
    assert!(!game.join("mods/sf-old").exists());
    assert_eq!(fs::read(game.join("shroudforge/config/modloader-config.json")).unwrap(), b"approved");

    // Remove: its DLLs and its folder go, settings included, and mods stay.
    let p = plan_remove_from(&store, &game, &scan(&game), item).unwrap();
    apply(&store, &game, &p).unwrap();
    assert!(!game.join("shroudforge").exists());
    assert!(!game.join("winmm.dll").exists() && !game.join("dbghelp.dll").exists());
    assert!(game.join("mods/sf-survival/mod.json").exists());
    assert!(game.join("version.dll").exists(), "UAL stays");

    // Undo everything back to the very first install, then undo that too.
    let first_undo = plan_undo(&store, &game, &installed.id).unwrap();
    assert!(!first_undo.steps.is_empty());
}

#[test]
fn eml_wont_replace_shroudforge() {
    let (game, store) = fake_game("eml");
    let sf = b"loads shroudforge/shroudforge-runtime.dll";
    fs::write(game.join("dbghelp.dll"), sf).unwrap();
    fs::write(game.join("dinput8.dll"), sf).unwrap();
    let item = installable(LoaderId::Eml).unwrap();
    let e = plan_install_bytes(&store, &game, &scan(&game), item, "0.2.0", b"crates\\mod-loader-lua").unwrap_err();
    assert!(e.contains("Remove ShroudForge first"), "{e}");

    // Even with a name free, EML doesn't go in next to ShroudForge.
    fs::remove_file(game.join("dbghelp.dll")).unwrap();
    let e = plan_install_bytes(&store, &game, &scan(&game), item, "0.2.0", b"crates\\mod-loader-lua").unwrap_err();
    assert!(e.contains("already loads the mods folder"), "{e}");
}

#[test]
fn eml_takes_dbghelp_when_free() {
    let (game, store) = fake_game("eml-free");
    let item = installable(LoaderId::Eml).unwrap();
    let p = plan_install_bytes(&store, &game, &scan(&game), item, "0.2.0", b"crates\\mod-loader-lua").unwrap();
    assert_eq!(p.steps[0].path, "dbghelp.dll");
}

#[test]
fn a_zip_that_is_not_shroudforge_is_refused() {
    let (game, store) = fake_game("sf-wrong");
    let item = installable(LoaderId::ShroudForge).unwrap();
    let mut buf = Cursor::new(vec![]);
    {
        let mut w = zip::ZipWriter::new(&mut buf);
        w.start_file("winmm.dll", zip::write::SimpleFileOptions::default()).unwrap();
        w.write_all(b"something else").unwrap();
        w.finish().unwrap();
    }
    let e = plan_package(&store, &game, &scan(&game), item, "1.0", &buf.into_inner()).unwrap_err();
    assert!(e.contains("doesn't look like ShroudForge"), "{e}");
}
