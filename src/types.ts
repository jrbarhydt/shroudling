// Mirrors the Rust types in crates/core/src/scan.rs.

export type DllKind =
  | "shroud-forge"
  | "eml"
  | "greeneye"
  | "ual"
  | "vortex-chain-host"
  | "kiln"
  | "inventory-lock"
  | "shroudtopia"
  | "greeneye-mod"
  | "unknown";

export type LoadedByGame = "always" | "tested" | "uncertain";
export type LoaderId = "shroud-forge" | "eml" | "greeneye" | "ual" | "vortex-chain" | "kiln";
export type ModLoader = "shroud-forge" | "greeneye" | "asi" | "vortex-chain" | "kiln";
export type Level = "info" | "warning" | "problem";

export interface DllInfo {
  kind: DllKind;
  product: string | null;
  version: string | null;
  sha256: string;
  size: number;
}

export interface Slot {
  name: string;
  file: string;
  loadedByGame: LoadedByGame;
  isLink: boolean;
  info: DllInfo | null;
  error: string | null;
}

export interface Loader {
  id: LoaderId;
  name: string;
  installed: boolean;
  complete: boolean;
  version: string | null;
  files: string[];
  notes: string[];
}

export interface ModEntry {
  id: string;
  name: string;
  version: string | null;
  path: string;
  loader: ModLoader;
  needs: DllKind | null;
  enabled: boolean | null;
  dllApproved: boolean | null;
  vortexManaged: boolean;
  symlinked: boolean;
  sha256: string | null;
}

export interface VortexInfo {
  deploymentMethod: string | null;
  deployedFiles: number;
  chainFiles: string[];
  chainPlaced: string[];
  symlinksFound: number;
}

export interface Finding {
  level: Level;
  code: string;
  title: string;
  detail: string;
  /** The mod or file it is about, relative to the game folder. */
  subject: string | null;
  /** Shroudling can fix it (crates/core/src/fixes.rs). */
  fixable: boolean;
}

export interface Report {
  gameDir: string;
  gameFound: boolean;
  gameRunning: boolean;
  slots: Slot[];
  loaders: Loader[];
  mods: ModEntry[];
  vortex: VortexInfo | null;
  findings: Finding[];
}

export const KIND_LABEL: Record<DllKind, string> = {
  "shroud-forge": "ShroudForge",
  eml: "EML",
  greeneye: "Greeneye Loader",
  ual: "Ultimate ASI Loader",
  "vortex-chain-host": "Vortex chain loader",
  kiln: "Kiln",
  "inventory-lock": "InventoryLock",
  shroudtopia: "Shroudtopia",
  "greeneye-mod": "Greeneye mod",
  unknown: "Unknown",
};

export const MOD_LOADER_LABEL: Record<ModLoader, string> = {
  "shroud-forge": "ShroudForge",
  greeneye: "Greeneye",
  asi: "ASI",
  "vortex-chain": "Vortex chain",
  kiln: "Kiln",
};

// Mirrors crates/core/src/changes.rs and install.rs.

export interface FileState {
  sha256: string;
  size: number;
  what: string | null;
}

/** One file in a change. No `before`: added. No `after`: removed. */
export interface Step {
  path: string;
  before: FileState | null;
  after: FileState | null;
}

export interface Plan {
  id: string;
  gameDir: string;
  title: string;
  done: string;
  steps: Step[];
  notes: string[];
  undoes: string | null;
}

export type ChangeStatus = "applying" | "done" | "rolled-back" | "failed";

export interface Change {
  id: string;
  gameDir: string;
  /** Seconds since 1970. */
  time: number;
  title: string;
  steps: Step[];
  undoes: string | null;
  status: ChangeStatus;
  error: string | null;
}

export interface ChangeView extends Change {
  undone: boolean;
  unchanged: boolean[];
}

export interface History {
  folder: string;
  bytes: number;
  changes: ChangeView[];
}

export interface Offer {
  id: LoaderId;
  name: string;
  latest: string | null;
  error: string | null;
}
