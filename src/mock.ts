// Dev-only mock scenarios so UI/UX work doesn't require Enshrouded installed.
// Tree-shaken out of production builds via `import.meta.env.DEV`.

import type { Report } from "./types";

export type MockPresetId =
  | "showcase"
  | "clean"
  | "playing"
  | "empty"
  | "needs-loaders"
  | "weak-ual"
  | "kiln-switch"
  | "welcome-none"
  | "welcome-multi";

export interface MockPreset {
  id: MockPresetId;
  label: string;
  hint: string;
  /** Non-null renders the main app; null renders the Welcome screen with `found`. */
  report: Report | null;
  found?: string[];
}

const GAME_DIR = "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Enshrouded";
const ALT_GAME_DIR = "D:\\SteamLibrary\\steamapps\\common\\Enshrouded";

/** Full showcase covering every loader state, mod status, slot warning/error, and finding level. */
const SHOWCASE_REPORT: Report = {
  gameDir: GAME_DIR,
  gameFound: true,
  gameRunning: false,
  slots: [
    {
      name: "winmm",
      file: "winmm.dll",
      loadedByGame: "tested",
      isLink: false,
      error: null,
      info: {
        kind: "shroud-forge",
        product: "ShroudForge",
        version: "1.7.9",
        sha256: "67eebf6dd142260f94e2f4d527925a80d294a63bcf5bf1afd851be66a1e188fb",
        size: 522752,
      },
    },
    {
      name: "dinput8",
      file: "dinput8.dll",
      loadedByGame: "always",
      isLink: false,
      error: null,
      info: {
        kind: "shroud-forge",
        product: "ShroudForge",
        version: "1.7.9",
        sha256: "0d36f9e68e67933987b406868585f362123133fd1c34af114e9a032571d318b0",
        size: 10670080,
      },
    },
    {
      name: "dbgcore",
      file: "dbgcore.dll",
      loadedByGame: "tested",
      isLink: false,
      error: null,
      info: {
        kind: "greeneye",
        product: "Greeneye Loader",
        version: "1.2.4",
        sha256: "b929aed2d2ae9a274d632c4decc89ac8a1934f72683091b99db86f25aa1731f0",
        size: 369152,
      },
    },
    {
      name: "version",
      file: "version.dll",
      loadedByGame: "uncertain",
      isLink: false,
      error: null,
      info: {
        kind: "ual",
        product: "Ultimate-ASI-Loader",
        version: "10.0.5",
        sha256: "0fe291f24e3a15ea942fab8756e1fa89b4a8860ace1db604cfbfad5401a51e05",
        size: 7478072,
      },
    },
    {
      name: "xinput1_3",
      file: "xinput1_3.dll",
      loadedByGame: "tested",
      isLink: false,
      error: "Unrecognized DLL — may conflict with another loader",
      info: {
        kind: "unknown",
        product: null,
        version: null,
        sha256: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        size: 148992,
      },
    },
  ],
  loaders: [
    {
      id: "shroud-forge",
      name: "ShroudForge",
      installed: true,
      complete: true,
      version: "1.7.9 (build 42095151546)",
      files: ["winmm.dll", "dinput8.dll", "shroudforge\\"],
      notes: [],
    },
    {
      id: "greeneye",
      name: "Greeneye Loader",
      installed: true,
      complete: true,
      version: "1.2.4",
      files: ["dbgcore.dll"],
      notes: [],
    },
    {
      id: "ual",
      name: "Ultimate ASI Loader",
      installed: true,
      complete: true,
      version: "10.0.5",
      files: ["version.dll"],
      notes: [
        "version.dll only loads because ShroudForge is installed. Without ShroudForge, .asi mods stop loading.",
      ],
    },
    {
      id: "kiln",
      name: "Kiln",
      installed: true,
      complete: false,
      version: null,
      files: ["kiln\\"],
      notes: ["dinput8.dll is not Kiln's, so Kiln will not start."],
    },
    {
      id: "vortex-chain",
      name: "Vortex chain loader",
      installed: true,
      complete: true,
      version: "2.1.0",
      files: ["chain_shroudtopia_winmm.dll"],
      notes: [],
    },
    {
      id: "eml",
      name: "EML (Enshrouded Mod Loader)",
      installed: false,
      complete: false,
      version: null,
      files: [],
      notes: [],
    },
  ],
  mods: [
    {
      id: "sf-crafting-essentials",
      name: "SF Crafting Essentials",
      version: "1.4.2",
      path: "mods\\sf-crafting-essentials",
      loader: "shroud-forge",
      needs: null,
      enabled: true,
      dllApproved: true,
      vortexManaged: true,
      symlinked: false,
      sha256: null,
    },
    {
      id: "sf-unlimited-flight",
      name: "SF Unlimited Flight",
      version: "1.2.0",
      path: "mods\\sf-unlimited-flight",
      loader: "shroud-forge",
      needs: null,
      enabled: true,
      dllApproved: false,
      vortexManaged: false,
      symlinked: false,
      sha256: null,
    },
    {
      id: "radiance",
      name: "Radiance - Player Light Source",
      version: "1.1.0",
      path: "mods\\radiance",
      loader: "shroud-forge",
      needs: "greeneye",
      enabled: true,
      dllApproved: true,
      vortexManaged: true,
      symlinked: false,
      sha256: "1bb3210436f46fed5b5b40b09f85d8b7d2213d114e6aec0c40c1c69b4874d034",
    },
    {
      id: "better-building-grid",
      name: "Better Building Grid",
      version: "2.0.1",
      path: "mods\\better-building-grid",
      loader: "shroud-forge",
      needs: null,
      enabled: true,
      dllApproved: null,
      vortexManaged: true,
      symlinked: true,
      sha256: null,
    },
    {
      id: "sf-survival",
      name: "SF Survival",
      version: "1.0.0",
      path: "mods\\sf-survival",
      loader: "shroud-forge",
      needs: null,
      enabled: false,
      dllApproved: null,
      vortexManaged: false,
      symlinked: false,
      sha256: null,
    },
    {
      id: "enshrouded-compass",
      name: "Enshrouded Compass",
      version: "1.3.0",
      path: "greeneye\\enshrouded-compass",
      loader: "greeneye",
      needs: "greeneye",
      enabled: null,
      dllApproved: null,
      vortexManaged: false,
      symlinked: false,
      sha256: null,
    },
    {
      id: "inventorylock",
      name: "InventoryLock",
      version: null,
      path: "InventoryLock.asi",
      loader: "asi",
      needs: null,
      enabled: null,
      dllApproved: null,
      vortexManaged: false,
      symlinked: false,
      sha256: "b126f60c6a3ce43d4c39c0b456c08c07fe303c4dec79338f6f2d47182b1be4a0",
    },
    {
      id: "shroudtopia",
      name: "Shroudtopia",
      version: "0.8.4",
      path: "chain_shroudtopia_winmm.dll",
      loader: "vortex-chain",
      needs: null,
      enabled: null,
      dllApproved: null,
      vortexManaged: true,
      symlinked: false,
      sha256: null,
    },
    {
      id: "kiln-biome-tweaks",
      name: "Kiln Biome Tweaks",
      version: "0.5.1",
      path: "kiln\\mods\\biome-tweaks.dll",
      loader: "kiln",
      needs: null,
      enabled: null,
      dllApproved: null,
      vortexManaged: false,
      symlinked: false,
      sha256: null,
    },
  ],
  vortex: {
    deploymentMethod: "symlink_activator",
    deployedFiles: 12,
    chainFiles: ["chain_shroudtopia_winmm.dll"],
    chainPlaced: ["winmm.dll"],
    symlinksFound: 1,
  },
  findings: [
    {
      level: "problem",
      code: "vortex-symlinks",
      title: "Vortex uses symlinks",
      detail:
        "ShroudForge cannot read mods deployed as symlinks. In Vortex, move the mod staging folder to the game's drive and switch to hardlink deployment.",
      subject: null,
      fixable: false,
    },
    {
      level: "problem",
      code: "greeneye-mod-misplaced",
      title: "Radiance - Player Light Source needs the Greeneye Loader",
      detail:
        "It is in mods\\radiance, but the Greeneye Loader only reads the greeneye folder. ShroudForge can load the file but cannot start it.",
      subject: "mods\\radiance",
      fixable: true,
    },
    {
      level: "warning",
      code: "ual-slot",
      title: "Ultimate ASI Loader may not load",
      detail:
        "version.dll only loads because ShroudForge is installed. Without ShroudForge, .asi mods stop loading.",
      subject: "version.dll",
      fixable: false,
    },
    {
      level: "warning",
      code: "dll-unapproved",
      title: "SF Unlimited Flight has an unapproved DLL",
      detail:
        "Open ShroudForge in-game (F9) and approve the native DLL before this mod will activate.",
      subject: null,
      fixable: false,
    },
    {
      level: "problem",
      code: "kiln-incomplete",
      title: "Kiln is not starting",
      detail: "dinput8.dll is not Kiln's, so Kiln and its mods don't start. Repairing Kiln puts its dinput8.dll back.",
      subject: null,
      fixable: true,
    },
    {
      level: "info",
      code: "loose-download",
      title: "A ShroudForge download is unpacked in the game folder",
      detail: "shroudforge-1.7.9-42095151546 is a copy of the download. The game doesn't use it, so it can go.",
      subject: "shroudforge-1.7.9-42095151546",
      fixable: true,
    },
  ],
};

const CLEAN_REPORT: Report = {
  gameDir: GAME_DIR,
  gameFound: true,
  gameRunning: false,
  slots: SHOWCASE_REPORT.slots.slice(0, 3),
  loaders: [
    SHOWCASE_REPORT.loaders[0],
    SHOWCASE_REPORT.loaders[1],
    { ...SHOWCASE_REPORT.loaders[2], installed: false, complete: false, version: null, files: [], notes: [] },
    { ...SHOWCASE_REPORT.loaders[3], installed: false, complete: false, version: null, files: [], notes: [] },
    { ...SHOWCASE_REPORT.loaders[4], installed: false, complete: false, version: null, files: [], notes: [] },
    SHOWCASE_REPORT.loaders[5],
  ],
  mods: [SHOWCASE_REPORT.mods[0], SHOWCASE_REPORT.mods[5], SHOWCASE_REPORT.mods[4]],
  vortex: {
    deploymentMethod: "hardlink_activator",
    deployedFiles: 8,
    chainFiles: [],
    chainPlaced: [],
    symlinksFound: 0,
  },
  findings: [],
};

const EMPTY_REPORT: Report = {
  gameDir: GAME_DIR,
  gameFound: true,
  gameRunning: false,
  slots: [],
  loaders: SHOWCASE_REPORT.loaders.map((l) => ({
    ...l,
    installed: false,
    complete: false,
    version: null,
    files: [],
    notes: [],
  })),
  mods: [],
  vortex: null,
  findings: [],
};

/** Mods that need loaders that aren't installed: the Fix button installs them. */
const NEEDS_LOADERS_REPORT: Report = {
  ...EMPTY_REPORT,
  mods: [SHOWCASE_REPORT.mods[5], SHOWCASE_REPORT.mods[6]],
  findings: [
    {
      level: "problem",
      code: "greeneye-missing",
      title: "Greeneye mods are installed, but the Greeneye Loader is not",
      detail: "Mods in the greeneye folder need dbgcore.dll (the Greeneye Loader) next to enshrouded.exe.",
      subject: null,
      fixable: true,
    },
    {
      level: "problem",
      code: "asi-without-ual",
      title: ".asi mods are installed, but no ASI loader is",
      detail: "Install Ultimate ASI Loader so these mods load.",
      subject: null,
      fixable: true,
    },
  ],
};

/** ShroudForge plus a Kiln mod, but no Kiln: Fix switches to Kiln. */
const KILN_SWITCH_REPORT: Report = {
  ...CLEAN_REPORT,
  mods: [...CLEAN_REPORT.mods, SHOWCASE_REPORT.mods.find((m) => m.loader === "kiln")!],
  findings: [
    {
      level: "problem",
      code: "kiln-missing",
      title: "Kiln mods are installed, but Kiln is not",
      detail: "Mods in kiln\\mods need Kiln. Installing it replaces ShroudForge's dinput8.dll, and Kiln runs your ShroudForge mods too.",
      subject: null,
      fixable: true,
    },
  ],
};

/** Ultimate ASI Loader under a name the game may not load, with no ShroudForge to help. */
const WEAK_UAL_REPORT: Report = {
  ...EMPTY_REPORT,
  slots: [SHOWCASE_REPORT.slots[3]],
  loaders: EMPTY_REPORT.loaders.map((l) =>
    l.id === "ual"
      ? { ...SHOWCASE_REPORT.loaders[2], notes: ["The game does not load version.dll on its own, so .asi mods will probably not load."] }
      : l,
  ),
  mods: [SHOWCASE_REPORT.mods[6]],
  findings: [
    {
      level: "warning",
      code: "ual-slot",
      title: "Ultimate ASI Loader may not load",
      detail: "The game does not load version.dll on its own, so .asi mods will probably not load. Moving it to dinput8.dll fixes this.",
      subject: "version.dll",
      fixable: true,
    },
  ],
};

export const MOCK_PRESETS: MockPreset[] = [
  {
    id: "showcase",
    label: "All statuses",
    hint: "Every mod status, loader state, slot warning, and finding level",
    report: SHOWCASE_REPORT,
  },
  {
    id: "clean",
    label: "All good",
    hint: "Healthy setup with 0 problems, hardlinks OK, empty Fixes",
    report: CLEAN_REPORT,
  },
  {
    id: "playing",
    label: "Game running",
    hint: "Home screen while Enshrouded is running",
    report: { ...CLEAN_REPORT, gameRunning: true },
  },
  {
    id: "empty",
    label: "No mods yet",
    hint: "Fresh game folder with no loaders, mods, or Vortex",
    report: EMPTY_REPORT,
  },
  {
    id: "needs-loaders",
    label: "Needs loaders",
    hint: "Mods whose loaders aren't installed, so Fix installs them",
    report: NEEDS_LOADERS_REPORT,
  },
  {
    id: "weak-ual",
    label: "UAL on version.dll",
    hint: "Ultimate ASI Loader under a name the game may not load, so Fix moves it",
    report: WEAK_UAL_REPORT,
  },
  {
    id: "kiln-switch",
    label: "Kiln mods, no Kiln",
    hint: "ShroudForge setup with a Kiln mod, so Fix switches to Kiln",
    report: KILN_SWITCH_REPORT,
  },
  {
    id: "welcome-none",
    label: "Welcome (not found)",
    hint: "First-run screen when Steam didn't find the game",
    report: null,
    found: [],
  },
  {
    id: "welcome-multi",
    label: "Welcome (2 folders)",
    hint: "First-run screen when multiple Steam libraries match",
    report: null,
    found: [GAME_DIR, ALT_GAME_DIR],
  },
];

/** Friend's mod list that triggers "You have it", version mismatch, and "Not installed" rows. */
export const SAMPLE_FRIEND_LIST = [
  "Shroudling mod list",
  "Loaders:",
  "ShroudForge 1.7.9",
  "Greeneye Loader 1.3.0",
  "EML (Enshrouded Mod Loader) 0.5.0",
  "Mods:",
  "SF Crafting Essentials 1.4.2 (ShroudForge)",
  "Enshrouded Compass 1.4.0 (Greeneye)",
  "Auto Loot Plus 2.1.0 (ShroudForge)",
  "InventoryLock (ASI)",
].join("\n");

export function getMockPreset(id: MockPresetId): MockPreset {
  return MOCK_PRESETS.find((p) => p.id === id) ?? MOCK_PRESETS[0];
}
