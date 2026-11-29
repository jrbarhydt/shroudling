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

export function modStatus(m: ModEntry, all: ModEntry[] = []): ModStatus {
  // A mod you turned off isn't a problem, even if it sits in the wrong place.
  if (m.enabled === false) return { label: "Off", tone: "off" };
  if (m.symlinked) return { label: "Symlink", tone: "bad" };
  if (m.needs === "greeneye" && m.loader !== "greeneye") {
    // Fine when a copy sits in the greeneye folder, which is how the Fix leaves it.
    const copied = all.some((g) => g.loader === "greeneye" && g.id === m.id);
    return copied ? { label: "Copy in greeneye", tone: "ok" } : { label: "Wrong folder", tone: "bad" };
  }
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

/** Loaders Shroudling can install, update and remove. Matches INSTALLABLE in install.rs. */
export const INSTALLABLE: LoaderId[] = ["shroud-forge", "eml", "greeneye", "ual", "kiln"];

/** Each loader's official page. */
export const LOADER_HOME: Record<string, string> = {
  ShroudForge: "https://github.com/bonsaibauer/shroudforge",
  "EML (Enshrouded Mod Loader)": "https://github.com/Brabb3l/kfc-parser",
  "Greeneye Loader": "https://github.com/Greeneye0/greeneye-loader-enshrouded",
  "Ultimate ASI Loader": "https://github.com/ThirteenAG/Ultimate-ASI-Loader",
  Kiln: "https://github.com/frostdev-ops/kiln",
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
  kiln: "C# mods, and mods made for ShroudForge, EML and Greeneye. Still a pre-release.",
};

/** "v10.0.5" gives [10, 0, 5]. Trailing zeros are dropped so "1.2.4.0" equals "1.2.4". Same rules as install.rs. */
function versionParts(v: string): number[] | null {
  // Every number, in order: "0.2.0-dev.31.31" gives [0, 2, 0, 31, 31], like install.rs.
  const s = v.trim().replace(/^v/i, "");
  if (!/^\d/.test(s)) return null;
  const parts = (s.match(/\d+/g) ?? []).map(Number);
  while (parts.length > 0 && parts[parts.length - 1] === 0) parts.pop();
  return parts;
}

/** True when `latest` is newer than `installed`. Unreadable versions are never newer. */
export function isNewer(latest: string | null, installed: string | null): boolean {
  const a = latest ? versionParts(latest) : null;
  const b = installed ? versionParts(installed) : null;
  if (!a || !b) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? -1) - (b[i] ?? -1);
    if (d !== 0) return d > 0;
  }
  return false;
}

/** "1.4 MB". */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} bytes`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** "Today 5:41 PM", "Yesterday 9:03 PM" or "Nov 27, 9:03 PM". */
export function formatWhen(secs: number, now = new Date()): string {
  const d = new Date(secs * 1000);
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  const date = d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
  return `${date}, ${time}`;
}
