// Mirrors the Rust types in crates/core/src/scan.rs.

export type DllKind =
  | "shroud-forge"
  | "eml"
  | "greeneye"
  | "ual"
  | "vortex-chain-host"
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
