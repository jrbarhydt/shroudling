use shroudling_core::changes::{Store, apply, history, plan_undo};
use shroudling_core::install::{installable, plan_install_bytes, plan_remove_from};
use shroudling_core::scan::{LoaderId, scan};
use std::fs;
use std::path::PathBuf;

fn fake_game(name: &str) -> (PathBuf, Store) {
    let root = std::env::temp_dir().join(format!("shroudling-install-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let game = root.join("game");
    fs::create_dir_all(game.join("greeneye/compass")).unwrap();
    fs::write(game.join("enshrouded.exe"), b"MZ").unwrap();
    fs::write(game.join("greeneye/compass/mod.json"), br#"{"id":"compass","name":"Compass"}"#).unwrap();
    (game, Store::new(root.join("backups")))
}

/// Bytes the scanner takes for the Greeneye Loader.
fn greeneye(build: &str) -> Vec<u8> {
    let mut b: Vec<u8> = "Greeneye Loader".encode_utf16().flat_map(|c| c.to_le_bytes()).collect();
    b.extend_from_slice(build.as_bytes());
    b
}

#[test]
fn install_update_remove_and_undo_greeneye() {
    let (game, store) = fake_game("ge");
    let item = installable(LoaderId::Greeneye).unwrap();

    // Install: a new dbgcore.dll.
    let p = plan_install_bytes(&store, &game, &scan(&game), item, "1.2.3", &greeneye("a")).unwrap();
    assert_eq!(p.title, "Install Greeneye Loader 1.2.3");
    assert_eq!(p.steps.len(), 1);
    assert_eq!(p.steps[0].path, "dbgcore.dll");
    assert!(p.steps[0].before.is_none());
    let installed = apply(&store, &game, &p).unwrap();
    let r = scan(&game);
    assert!(r.loaders.iter().any(|l| l.id == LoaderId::Greeneye && l.installed));
    assert!(!r.findings.iter().any(|f| f.code == "greeneye-missing"));

    // Update: the same file, replaced.
    let p = plan_install_bytes(&store, &game, &r, item, "1.2.4", &greeneye("b")).unwrap();
    assert_eq!(p.steps.len(), 1);
    assert!(p.steps[0].before.is_some() && p.steps[0].after.is_some());
    apply(&store, &game, &p).unwrap();
    assert_eq!(fs::read(game.join("dbgcore.dll")).unwrap(), greeneye("b"));

    // Remove: says the mod will stop loading, and leaves the mod alone.
    let p = plan_remove_from(&store, &game, &scan(&game), item).unwrap();
    assert!(p.notes.iter().any(|n| n.contains("1 mod")));
    let removed = apply(&store, &game, &p).unwrap();
    assert!(!game.join("dbgcore.dll").exists());
    assert!(game.join("greeneye/compass/mod.json").exists());

    // Undo the removal: the updated loader is back.
    apply(&store, &game, &plan_undo(&store, &game, &removed.id).unwrap()).unwrap();
    assert_eq!(fs::read(game.join("dbgcore.dll")).unwrap(), greeneye("b"));

    // Undo the very first install: the file goes, and the log notes it was changed since.
    let p = plan_undo(&store, &game, &installed.id).unwrap();
    assert!(p.notes.iter().any(|n| n.contains("changed since")));
    apply(&store, &game, &p).unwrap();
    assert!(!game.join("dbgcore.dll").exists());

    let h = history(&store, &game);
    assert_eq!(h.changes.len(), 5);
    assert!(h.bytes > 0);
}

#[test]
fn bytes_that_are_not_the_loader_are_refused() {
    let (game, store) = fake_game("wrong");
    let item = installable(LoaderId::Greeneye).unwrap();
    let e = plan_install_bytes(&store, &game, &scan(&game), item, "1.0", b"not a loader").unwrap_err();
    assert!(e.contains("doesn't look like"));
}

/// Downloads the real releases. Run with `cargo test -p shroudling-core -- --ignored`.
#[test]
#[ignore]
fn real_releases_download_and_plan() {
    use shroudling_core::github::latest_release;
    use shroudling_core::install::{Download, INSTALLABLE, fetch, fetch_package, plan_package};
    let (game, store) = fake_game("real");
    for item in INSTALLABLE {
        let release = latest_release(item.repo).unwrap();
        let p = if let Download::Package(_) = item.download {
            let zip = fetch_package(item, &release).unwrap();
            plan_package(&store, &game, &scan(&game), item, &release.version(), &zip).unwrap()
        } else if let Download::Runtime(_) = item.download {
            let zip = fetch_package(item, &release).unwrap();
            shroudling_core::kiln::plan_install(&store, &game, &scan(&game), item, &release.version(), &zip).unwrap()
        } else {
            let bytes = fetch(item, &release, item.names[0]).unwrap();
            let p = plan_install_bytes(&store, &game, &scan(&game), item, &release.version(), &bytes).unwrap();
            assert_eq!(p.steps.len(), 1);
            p
        };
        println!("{}: {} files, {:?}", p.title, p.steps.len(), p.notes);
        assert!(!p.steps.is_empty());
    }
}
