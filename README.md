# Shroudling

One app for Enshrouded mod loaders.

Modding Enshrouded is a mess right now. Different mods need different loaders: ShroudForge, EML, the Greeneye Loader, Ultimate ASI Loader, Kiln, and Vortex's own chain loader. Many of them want the same DLL file names, so installing one can quietly break another. Vortex installs mods but not most of these loaders.

Shroudling is meant to be the one place that sorts this out, so installing mods is less annoying.

## What it does today

- A big Play button that starts the game through Steam.
- Share my mods: copies a plain list of your loaders and mods to send a friend.
- Paste a mod list: shows what you have, what you're missing, and where to find it.
- Advanced: your mods, your loaders and the file names they use, and common problems, like a mod in the wrong folder or Vortex using symlinks.
- Fixes some of those problems for you: installs a missing loader, copies a Greeneye mod into the greeneye folder, refreshes copies that fell behind Vortex, moves Ultimate ASI Loader to a file name the game loads, and clears out a leftover ShroudForge download.
- Finds Enshrouded through Steam, or lets you pick the folder.
- Installs, updates and removes ShroudForge, EML, the Greeneye Loader, Ultimate ASI Loader and Kiln. You see every file that will change before anything happens. Updating ShroudForge keeps your settings and which mods are on.
- Switches you to Kiln and back. Kiln runs C# mods and mods made for ShroudForge, EML and Greeneye. Switching replaces only ShroudForge's dinput8.dll, and one Undo switches back.
- Backs up every file it replaces or removes, keeps a log of each change, and can undo any of them, or put the game folder back to how it was before Shroudling.

## Planned

- Pick DLL names so loaders don't fight over them.
- Put each mod where its loader looks, and keep it in sync with Vortex.
- Turn ShroudForge mods on and off without the in-game menus.

Loaders are always downloaded from their official GitHub releases and checked against GitHub's checksum. Shroudling does not bundle them. Backups are kept in `%LOCALAPPDATA%\com.jrbarhydt.shroudling\backups`.

## Install & Run (from source)

### 1. Install prerequisites (Windows)

Run these in PowerShell, then **close and reopen PowerShell** so the new tools are on your `PATH`:

```powershell
winget install --id Git.Git --source winget
winget install --id OpenJS.NodeJS.LTS --source winget
winget install --id Rustlang.Rustup --source winget
winget install --id Microsoft.VisualStudio.2022.BuildTools --override "--passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

*(Only want the browser UI preview? You only need Git and Node.js. For manual installers or older Windows 10 WebView2 setup, see the [Tauri prerequisites](https://tauri.app/start/prerequisites/).)*

### 2. Clone and install dependencies

```powershell
git clone https://github.com/jrbarhydt/shroudling.git
cd shroudling
npm.cmd install
```

*(Using `npm.cmd` avoids Windows PowerShell's default script execution policy error; plain `npm` works too if you've enabled scripts.)*

### 3. Run in dev mode

* **Desktop app (live reload for CSS/React + real Rust backend):**
  ```powershell
  npm.cmd run tauri dev
  ```
* **Browser preview only (live reload for CSS/React using sample data, no Rust needed):**
  ```powershell
  npm.cmd run dev
  ```
  Then open `http://localhost:1420` (or `http://localhost:1420/#welcome` for the first-run screen).

### Tests & Packaging

* `npm.cmd test` runs the frontend tests; `cargo test -p shroudling-core` runs the Rust tests. Add `-- --ignored` to also download the real loader releases.
* `npm.cmd run tauri build` builds both a standalone `.exe` (`target/release/shroudling.exe`) and a Windows NSIS installer (`target/release/bundle/nsis/`).
* GitHub Actions builds both automatically on every push and creates a draft GitHub Release for tags like `v0.1.0`.

## License

MIT
