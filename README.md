# Shroudling

One app for Enshrouded mod loaders.

Modding Enshrouded is a mess right now. Different mods need different loaders: ShroudForge, EML, the Greeneye Loader, Ultimate ASI Loader, Kiln, and Vortex's own chain loader. Many of them want the same DLL file names, so installing one can quietly break another. Vortex installs mods but not most of these loaders.

Shroudling is meant to be the one place that sorts this out, so installing mods is less annoying.

## What it does today

Version 0.1 only looks. It does not change your game folder.

- Finds Enshrouded through Steam, or lets you pick the folder.
- Shows which loaders are installed, their versions, and which DLL name each one uses.
- Lists your mods and which loader runs each one.
- Points out common problems, like a mod in the wrong folder, a loader that won't start, or Vortex using symlinks.

## Planned

- Install, update and remove loaders, with backups and an undo.
- Pick DLL names so loaders don't fight over them.
- Put each mod where its loader looks, and keep it in sync with Vortex.
- Turn ShroudForge mods on and off without the in-game menus.

Loaders are always downloaded from their official GitHub releases. Shroudling does not bundle them.

## Building

You need Node 22, Rust, and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for Windows.

```
npm install
npm run tauri dev
```

`npm run tauri build` makes the exe. GitHub Actions builds it on every push, and makes a draft release for tags like `v0.1.0`.

## License

MIT
