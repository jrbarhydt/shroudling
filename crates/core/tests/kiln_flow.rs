use shroudling_core::changes::{Store, apply, plan_undo};
use shroudling_core::fingerprint::sha256_hex;
use shroudling_core::fixes::{FixKey, plan_fixes};
use shroudling_core::install::{installable, plan_remove_from};
use shroudling_core::kiln::{chain_lines, plan_install};
use shroudling_core::scan::{LoaderId, scan};
use std::fs;
use std::io::{Cursor, Write};
use std::path::PathBuf;

const EXE: &[u8] = b"MZ game";
const PROXY: &[u8] = b"MZ KilnProxyInfo 0.2.0-dev.31.31";

fn fake_game(name: &str) -> (PathBuf, Store) {
    let root = std::env::temp_dir().join(format!("shroudling-kiln-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let game = root.join("game");
    fs::create_dir_all(game.join("kiln/mods/multi-planter")).unwrap();
    fs::write(game.join("enshrouded.exe"), EXE).unwrap();
    fs::write(game.join("kiln/mods/multi-planter/kiln.mod.json"), br#"{"id":"multi-planter","name":"Multi Planter"}"#).unwrap();
    fs::write(game.join("kiln/mods/multi-planter/__folder_managed_by_vortex"), b"").unwrap();
    (game, Store::new(root.join("backups")))
}

/// A zip laid out like kiln-runtime-*.zip: game-relative files and kiln-runtime.json listing them.
fn runtime_zip(known_exe: &[u8]) -> Vec<u8> {
    let files: [(&str, &[u8], &str, bool); 4] = [
        ("dinput8.dll", PROXY, "core", false),
        ("kiln/kiln-core.dll", b"core", "core", false),
        ("kiln/kiln.json", br#"{"policy":"verified-only"}"#, "core", true),
        ("kiln/sigdb/server.json", b"server only", "sigdb-server", false),
    ];
    let list: Vec<String> = files
        .iter()
        .map(|(p, b, c, cfg)| {
            format!(r#"{{"path":"{p}","size":{},"sha256":"{}","component":"{c}","config":{cfg}}}"#, b.len(), sha256_hex(b))
        })
        .collect();
    let manifest = format!(
        r#"{{"format":1,"components":{{
            "core":{{"sides":["server","client"],"default":true,"requires":[]}},
            "sigdb-server":{{"sides":["server"],"default":true,"requires":["core"]}}}},
          "builds":{{"client":[{{"sha256":"{}"}}]}},
          "files":[{}]}}"#,
        sha256_hex(known_exe),
        list.join(",")
    );
    let mut buf = Cursor::new(vec![]);
    {
        let mut w = zip::ZipWriter::new(&mut buf);
        let opts = zip::write::SimpleFileOptions::default();
        w.start_file("kiln-runtime.json", opts).unwrap();
        w.write_all(manifest.as_bytes()).unwrap();
        for (p, b, _, _) in files {
            w.start_file(p, opts).unwrap();
            w.write_all(b).unwrap();
        }
        w.finish().unwrap();
    }
    buf.into_inner()
}

fn kiln() -> &'static shroudling_core::install::Installable {
    installable(LoaderId::Kiln).unwrap()
}

#[test]
fn switching_from_shroudforge_replaces_only_its_dinput8_and_undo_switches_back() {
    let (game, store) = fake_game("sf");
    let sf = b"loads shroudforge/shroudforge-runtime.dll";
    for f in ["winmm.dll", "dbghelp.dll", "dinput8.dll"] {
        fs::write(game.join(f), sf).unwrap();
    }
    fs::create_dir_all(game.join("shroudforge")).unwrap();
    fs::write(game.join("shroudforge/shroudforge.exe"), b"exe").unwrap();

    let r = scan(&game);
    let f = r.findings.iter().find(|f| f.code == "kiln-missing").unwrap();
    assert!(f.fixable && f.detail.contains("ShroudForge's dinput8.dll"), "{}", f.detail);

    let p = plan_install(&store, &game, &r, kiln(), "0.2.0-dev.31.31", &runtime_zip(EXE)).unwrap();
    let paths: Vec<&str> = p.steps.iter().map(|s| s.path.as_str()).collect();
    assert_eq!(paths, ["dinput8.dll", "kiln\\kiln-core.dll", "kiln\\kiln.json"], "server parts stay out");
    assert!(p.notes.iter().any(|n| n.contains("ShroudForge's dinput8.dll is replaced")));
    assert!(!p.notes.iter().any(|n| n.contains("doesn't know your game version")));
    let change = apply(&store, &game, &p).unwrap();

    let r = scan(&game);
    let k = r.loaders.iter().find(|l| l.id == LoaderId::Kiln).unwrap();
    assert!(k.complete);
    assert_eq!(k.version.as_deref(), Some("0.2.0-dev.31.31"));
    assert_eq!(fs::read(game.join("dbghelp.dll")).unwrap(), sf, "ShroudForge's other files stay");
    assert!(!r.findings.iter().any(|f| f.code.starts_with("kiln-")));

    apply(&store, &game, &plan_undo(&store, &game, &change.id).unwrap()).unwrap();
    assert_eq!(fs::read(game.join("dinput8.dll")).unwrap(), sf);
    assert!(!game.join("kiln/kiln-core.dll").exists());
    assert!(game.join("kiln/mods/multi-planter/kiln.mod.json").exists(), "mods stay");
}

#[test]
fn ual_moves_to_xinput9_and_comes_back_when_kiln_is_removed() {
    let (game, store) = fake_game("ual");
    let ual: Vec<u8> = "Ultimate-ASI-Loader".encode_utf16().flat_map(|c| c.to_le_bytes()).collect();
    fs::write(game.join("dinput8.dll"), &ual).unwrap();
    fs::write(game.join("InventoryLock.asi"), b"asi").unwrap();

    let p = plan_install(&store, &game, &scan(&game), kiln(), "0.2.0-dev.31.31", &runtime_zip(EXE)).unwrap();
    assert!(p.notes.iter().any(|n| n.contains("moves from dinput8.dll to xinput9_1_0.dll")));
    apply(&store, &game, &p).unwrap();
    assert_eq!(fs::read(game.join("xinput9_1_0.dll")).unwrap(), ual);
    let ini = fs::read_to_string(game.join("kiln/chain.ini")).unwrap();
    assert_eq!(chain_lines(&ini), ["..\\xinput9_1_0.dll"]);

    // UAL under xinput9_1_0.dll is fine while Kiln starts it.
    let r = scan(&game);
    assert!(r.loaders.iter().any(|l| l.id == LoaderId::Ual && l.files == ["xinput9_1_0.dll"]));
    assert!(!r.findings.iter().any(|f| f.code == "ual-slot" || f.code == "asi-without-ual"));

    // Remove Kiln: UAL goes back, the kiln folder goes except the mods and Vortex's marker.
    let p = plan_remove_from(&store, &game, &r, kiln()).unwrap();
    apply(&store, &game, &p).unwrap();
    assert_eq!(fs::read(game.join("dinput8.dll")).unwrap(), ual);
    assert!(!game.join("xinput9_1_0.dll").exists());
    assert!(!game.join("kiln/kiln-core.dll").exists() && !game.join("kiln/chain.ini").exists());
    assert!(game.join("kiln/mods/multi-planter/__folder_managed_by_vortex").exists());
}

#[test]
fn ual_with_no_free_reliable_name_moves_to_where_kiln_starts_it() {
    let (game, store) = fake_game("ual-late");
    let sf = b"loads shroudforge/shroudforge-runtime.dll";
    for f in ["winmm.dll", "dbghelp.dll"] {
        fs::write(game.join(f), sf).unwrap();
    }
    fs::write(game.join("dinput8.dll"), PROXY).unwrap();
    fs::write(game.join("kiln/kiln-core.dll"), b"core").unwrap();
    let ual: Vec<u8> = "Ultimate-ASI-Loader".encode_utf16().flat_map(|c| c.to_le_bytes()).collect();
    fs::write(game.join("version.dll"), &ual).unwrap();
    fs::write(game.join("InventoryLock.asi"), b"asi").unwrap();

    let f = scan(&game).findings.into_iter().find(|f| f.code == "ual-slot").unwrap();
    assert!(f.fixable && f.detail.contains("xinput9_1_0.dll, where Kiln starts it"), "{}", f.detail);

    let key = FixKey { code: "ual-slot".into(), subject: f.subject.clone() };
    let p = plan_fixes(&store, &game, &[key]).unwrap();
    assert_eq!(p.title, "Move Ultimate ASI Loader to xinput9_1_0.dll");
    let change = apply(&store, &game, &p).unwrap();
    assert_eq!(fs::read(game.join("xinput9_1_0.dll")).unwrap(), ual);
    assert!(!game.join("version.dll").exists());
    assert_eq!(chain_lines(&fs::read_to_string(game.join("kiln/chain.ini")).unwrap()), ["..\\xinput9_1_0.dll"]);
    assert!(!scan(&game).findings.iter().any(|f| f.code == "ual-slot"));

    apply(&store, &game, &plan_undo(&store, &game, &change.id).unwrap()).unwrap();
    assert_eq!(fs::read(game.join("version.dll")).unwrap(), ual);
    assert!(!game.join("kiln/chain.ini").exists());
}

#[test]
fn another_dinput8_is_chained_and_settings_are_kept() {
    let (game, store) = fake_game("other");
    fs::write(game.join("dinput8.dll"), b"some other loader").unwrap();
    fs::write(game.join("kiln/kiln.json"), b"mine").unwrap();
    fs::write(game.join("kiln/chain.ini"), "[profile]\r\nmods\\a.dll\r\n").unwrap();

    let p = plan_install(&store, &game, &scan(&game), kiln(), "0.2.0-dev.31.31", &runtime_zip(b"another exe")).unwrap();
    assert!(p.notes.iter().any(|n| n.contains("doesn't know your game version")));
    assert!(!p.steps.iter().any(|s| s.path == "kiln\\kiln.json"));
    apply(&store, &game, &p).unwrap();
    assert_eq!(fs::read(game.join("kiln/chain/unknown-dinput8.dll")).unwrap(), b"some other loader");
    let ini = fs::read_to_string(game.join("kiln/chain.ini")).unwrap();
    assert!(ini.contains("[profile]\r\nmods\\a.dll"));
    assert_eq!(chain_lines(&ini), ["chain\\unknown-dinput8.dll"]);
    assert_eq!(fs::read(game.join("kiln/kiln.json")).unwrap(), b"mine");
}

#[test]
fn kiln_without_its_dinput8_is_flagged_for_repair() {
    let (game, store) = fake_game("broken");
    fs::write(game.join("kiln/kiln-core.dll"), b"core").unwrap();
    let r = scan(&game);
    let f = r.findings.iter().find(|f| f.code == "kiln-incomplete").unwrap();
    assert!(f.fixable);
    let p = plan_install(&store, &game, &r, kiln(), "0.2.0-dev.31.31", &runtime_zip(EXE)).unwrap();
    assert_eq!(p.title, "Repair Kiln 0.2.0-dev.31.31");
}

#[test]
fn a_zip_that_is_not_kiln_is_refused() {
    let (game, store) = fake_game("wrong");
    let mut buf = Cursor::new(vec![]);
    {
        let mut w = zip::ZipWriter::new(&mut buf);
        w.start_file("dinput8.dll", zip::write::SimpleFileOptions::default()).unwrap();
        w.write_all(b"x").unwrap();
        w.finish().unwrap();
    }
    let e = plan_install(&store, &game, &scan(&game), kiln(), "1", &buf.into_inner()).unwrap_err();
    assert!(e.contains("doesn't look like Kiln"), "{e}");
}
