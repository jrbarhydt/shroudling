// The plain-text mod list people copy and paste between Shroudlings.
// It is meant to be readable by a person too, so it is just lines of text:
//
//   Shroudling mod list
//   Loaders:
//   ShroudForge 1.7.9
//   Mods:
//   Radiance 1.1.0 (Greeneye)
//   InventoryLock (ASI)

import { MOD_LOADER_LABEL, type Report } from "./types";

export const HEADER = "Shroudling mod list";

export interface ListItem {
  kind: "loader" | "mod";
  name: string;
  version: string | null;
  /** For mods: which loader starts it, as written in the list. */
  loader: string | null;
}

export type ItemState = "have" | "different" | "missing";

export interface ComparedItem extends ListItem {
  state: ItemState;
  /** The version you have, when it differs. */
  yours: string | null;
}

export function shortVersion(v: string | null): string | null {
  if (!v) return null;
  return v.replace(/\s*\(build .*\)$/, "").trim() || null;
}

/** What you have installed and working, as list items. */
export function itemsFromReport(report: Report): ListItem[] {
  const loaders: ListItem[] = report.loaders
    .filter((l) => l.installed && l.id !== "vortex-chain")
    .map((l) => ({ kind: "loader", name: l.name, version: shortVersion(l.version), loader: null }));

  const seen = new Set<string>();
  const mods: ListItem[] = [];
  for (const m of report.mods) {
    if (m.enabled === false) continue;
    const key = m.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    mods.push({ kind: "mod", name: m.name, version: m.version, loader: MOD_LOADER_LABEL[m.loader] });
  }
  return [...loaders, ...mods];
}

export function formatList(items: ListItem[]): string {
  const line = (i: ListItem) =>
    [i.name, i.version, i.loader ? `(${i.loader})` : null].filter(Boolean).join(" ");
  const loaders = items.filter((i) => i.kind === "loader");
  const mods = items.filter((i) => i.kind === "mod");
  return [HEADER, "Loaders:", ...loaders.map(line), "Mods:", ...mods.map(line)].join("\n");
}

const VERSION = /^v?\d[\w.+-]*$/i;

/** Reads a pasted list. Returns null when the text isn't a Shroudling mod list. */
export function parseList(text: string): ListItem[] | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0 || lines[0].toLowerCase() !== HEADER.toLowerCase()) return null;

  const items: ListItem[] = [];
  let kind: ListItem["kind"] = "mod";
  for (const raw of lines.slice(1)) {
    const section = raw.toLowerCase().replace(/:$/, "");
    if (section === "loaders") {
      kind = "loader";
      continue;
    }
    if (section === "mods") {
      kind = "mod";
      continue;
    }
    let rest = raw;
    let loader: string | null = null;
    const paren = rest.match(/\(([^()]*)\)\s*$/);
    if (paren) {
      loader = paren[1].trim() || null;
      rest = rest.slice(0, paren.index).trim();
    }
    const words = rest.split(/\s+/);
    let version: string | null = null;
    if (words.length > 1 && VERSION.test(words[words.length - 1])) version = words.pop()!;
    const name = words.join(" ");
    if (name) items.push({ kind, name, version, loader: kind === "mod" ? loader : null });
  }
  return items;
}

/** Marks each pasted item as one you have, have in another version, or are missing. */
export function compareList(items: ListItem[], mine: ListItem[]): ComparedItem[] {
  return items.map((item) => {
    const match = mine.find((m) => m.kind === item.kind && m.name.toLowerCase() === item.name.toLowerCase());
    if (!match) return { ...item, state: "missing", yours: null };
    if (item.version && match.version && item.version !== match.version) {
      return { ...item, state: "different", yours: match.version };
    }
    return { ...item, state: "have", yours: null };
  });
}
