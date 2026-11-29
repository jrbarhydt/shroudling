# Design notes

Where the look stands and what's next. Read this before changing the UI.

## Decisions so far

- **Layout:** a game-launcher style. Home is only the backdrop, the logo, one big Play button, one status line, Share my mods, Paste a mod list, and an Advanced button in the bottom-left corner. Everything else lives in Advanced (Mods, Loaders, Fixes, Backups, Settings).
- **Logo:** the flat mascot, [reference/mascot.png](reference/mascot.png). The app icons in `src-tauri/icons` are made from it with `npx tauri icon`.
- **Style:** flat. No gradients, glows or shadows on UI elements. Every colour comes from the mascot:

  | Name | Hex | Use |
  |---|---|---|
  | Night | `#112827` | Window background (matches the bottom of the backdrop) |
  | Panel | `#1f3433` | Panels, sidebar |
  | Raised | `#2c4847` | Buttons, chips |
  | Line | `#3a5755` | Borders |
  | Mist | `#82aaa4` | Secondary text, icons |
  | Text | `#e8efe9` | Main text |
  | Sage | `#a2b29c` | Success, "on" |
  | Ember | `#ff8958` | The one main action per screen |
  | Gold | `#ffd19a` | Warnings, highlights |
  | Brick | `#d9553b` | Errors only |

- **Target screens:** [reference/](reference/) holds the Round 2 mockups. The full concept board, with round 1 and notes on every option, is at https://claude.ai/artifact/8V2dDH4tdQ99ZvS9PwBYy7 (private to JR).
- **Backdrop:** [reference/backdrop.png](reference/backdrop.png). The app uses a 1920px JPG copy in `src/assets/backdrop.jpg`.
- **Prompts:** every image prompt is in [prompts/](prompts/). They were run through Codex CLI's image tool with `tactics/tools/imagegen/codex_imagegen.py` on JR's main computer, with the mascot attached as a reference for round 2.

## Next up

1. ~~No Windows title bar.~~ Done: frameless window with our own buttons.
2. ~~A bigger title.~~ Done: logo and title on Home, tuned in Style Studio.
3. **Effects pass.** Turn the orange flecks into small flickering tongues of flame, and add fog that drifts slowly over the backdrop. Switch both off when Windows asks for reduced motion.
4. **Smoke video (JR made one).** It might be the fog layer, see below. Put it in `design/video/` to try it.
5. **Advanced view.** JR has UX critiques still to give.
6. **Install engine: done for ShroudForge, EML, Greeneye, Ultimate ASI Loader and Kiln.** The Fix buttons use it too, including moving UAL to a name the game loads, clearing out a leftover ShroudForge download, and switching to Kiln when Kiln mods are installed.
7. **Kiln: done, from GitHub** (frostdev-ops/kiln, MIT), not Nexus. Every Kiln release is marked pre-release, so Shroudling takes the newest one without "beta". Still to do: on a Kiln update, remove files the old version had that the new one doesn't (Shroudling doesn't write Kiln's own receipt, `kiln\.install.json`).

### How the install engine works

- `crates/core/src/changes.rs`: every change to the game folder is a list of files and what each becomes (exact bytes, or nothing). File contents are kept in a backup store by SHA-256, so undo is the same change with before and after swapped. A change is logged before any file is touched. If a step fails, the files already changed are put back.
- `crates/core/src/install.rs`: which loaders can be installed, where their releases are, and which DLL names they can take. A new install takes the first free name (UAL prefers dinput8, then winmm, then version). An update replaces every copy in place. EML's release has a DLL per name. ShroudForge is a whole zip unpacked next to enshrouded.exe: updates keep `extended.mod.json` and `shroudforge\config\`, remove files the old version listed in `managedPaths` but the new one doesn't, and move UAL to a free name if ShroudForge needs its file. EML is refused while ShroudForge is installed.
- `crates/core/src/kiln.rs`: installs Kiln's runtime zip by its own manifest (`kiln-runtime.json`), following Kiln's installer: only the client's default parts; `kiln\kiln.json` only when missing; on dinput8.dll, ShroudForge's is replaced (its dbghelp.dll, winmm.dll and folder stay, Kiln runs its mods), Ultimate ASI Loader moves to `xinput9_1_0.dll`, anything else to `kiln\chain\`, both listed in `kiln\chain.ini`. Removing Kiln puts the moved loader back and keeps `kiln\mods`. When UAL sits under a name the game may not load and the reliable names are taken (Kiln on dinput8, ShroudForge on winmm), its Fix moves it to `xinput9_1_0.dll` and lists it in `kiln\chain.ini` the same way. With Kiln running, Greeneye mods don't need the Greeneye Loader.
- `crates/core/src/changes.rs` removes folders left empty, so removing a folder's files removes the folder. Undo puts them back.
- `crates/core/src/fixes.rs`: turns findings into plans. A finding says if it is `fixable` and which mod it is about (`subject`). Missing loaders get installed. A Greeneye mod in `mods\` gets copied into `greeneye\` (the original stays, since Vortex manages it). An outdated copy is refreshed from Vortex's. Files only in the copy, like a mod's own settings, are left alone.
- The UI always shows the plan first (`PlanDialog`). Nothing changes until it is confirmed, and Rust checks that no file moved since the preview.
- Dev presets and the browser preview use `src/mockEngine.ts`, which follows the same rules in memory.

### Using the smoke video

It could work well as the moving fog: play it muted and looped over the flat backdrop at low opacity, blended so only the light smoke shows (`mix-blend-mode: screen`), and tinted towards Mist. Things to check first:

- **It loops cleanly.** A visible jump every few seconds would be worse than no motion.
- **It's small.** Re-encode to WebM or MP4 at window size, ideally under 3 MB, because it ships inside the exe.
- **It sits right on the flat art.** Realistic smoke over flat shapes can look pasted on, so it may need blur or a lower frame rate to match.
- **It's light on the PC.** A looping video keeps the GPU busy while Shroudling is open. Pause it when the window is hidden or minimised.

Flame tongues are better drawn in code (CSS or canvas) than taken from video, so they can stay sharp and in the palette.

## Good to know

- **Commits:** short, plain sentences, with no AI or Claude attribution anywhere.
- **The game folder:** never change it without first showing exactly what will change, and back everything up.
- **Rust is in `~/.cargo/bin` on JR's main computer but not on the PATH.** Add it (`$env:PATH = "$HOME\.cargo\bin;$env:PATH"`) to run `cargo test` locally. GitHub Actions builds it too.
- **`npm test`** fails with "failed to find the current suite" if the terminal's drive letter is lowercase (`j:\...`). Run it from `J:\...`.
- **Browser preview:** `npm run dev` shows the UI with sample data at http://localhost:1420. Add `#mods`, `#loaders`, `#fixes`, `#backups` or `#settings` to the address for an Advanced page, `#share` for the share dialog, or `#welcome` for the first-run screen.
