// Plain facts the screens show, worked out from a scan report.

import type { Loader, LoaderId, ModEntry, ModLoader, Report } from "./types";
import { itemsFromReport } from "./modlist";

export function counts(report: Report) {
  const items = itemsFromReport(report);
  return {
    problems: report.findings.filter((f) => f.level === "problem").length,
    warnings: report.findings.filter((f) => f.level === "warning").length,
    mods: items.filter((i) => i.kind === "mod").length,
    loaders: items.filter((i) => i.kind === "loader").length,
  };
}

export type ModStatus = { label: string; tone: "ok" | "off" | "warn" | "bad" };

export function modStatus(m: ModEntry): ModStatus {
  // A mod you turned off isn't a problem, even if it sits in the wrong place.
  if (m.enabled === false) return { label: "Off", tone: "off" };
  if (m.symlinked) return { label: "Symlink", tone: "bad" };
  if (m.needs === "greeneye" && m.loader !== "greeneye") return { label: "Wrong folder", tone: "bad" };
  if (m.dllApproved === false) return { label: "DLL not approved", tone: "warn" };
  return { label: "On", tone: "ok" };
}

/** Which mods a loader starts. */
const STARTS: Partial<Record<LoaderId, ModLoader>> = {
  "shroud-forge": "shroud-forge",
  greeneye: "greeneye",
  ual: "asi",
  "vortex-chain": "vortex-chain",
  kiln: "kiln",
};

export function modsStartedBy(loader: Loader, mods: ModEntry[]): number {
  const kind = STARTS[loader.id];
  if (!kind) return 0;
  return new Set(mods.filter((m) => m.loader === kind && m.enabled !== false).map((m) => m.name)).size;
}

/** Each loader's official page. */
export const LOADER_HOME: Record<string, string> = {
  ShroudForge: "https://github.com/bonsaibauer/shroudforge",
  "EML (Enshrouded Mod Loader)": "https://github.com/Brabb3l/kfc-parser",
  "Greeneye Loader": "https://github.com/Greeneye0/greeneye-loader-enshrouded",
  "Ultimate ASI Loader": "https://github.com/ThirteenAG/Ultimate-ASI-Loader",
  Kiln: "https://www.nexusmods.com/enshrouded/mods/301",
};

export function nexusSearch(name: string): string {
  return "https://www.nexusmods.com/games/enshrouded/mods?keyword=" + encodeURIComponent(name);
}

export const LOADER_ABOUT: Record<LoaderId, string> = {
  "shroud-forge": "Lua mods with an in-game menu (F9).",
  eml: "The original Lua mod loader. ShroudForge includes it.",
  greeneye: "Starts mods in the greeneye folder.",
  ual: "Starts .asi mods.",
  "vortex-chain": "Vortex's own loader for its chain files.",
  kiln: "C# mods, with its own launcher.",
};
