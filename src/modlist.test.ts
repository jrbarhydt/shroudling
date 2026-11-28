import { describe, expect, it } from "vitest";
import { compareList, formatList, itemsFromReport, parseList, type ListItem } from "./modlist";
import sample from "./sample.json";
import type { Report } from "./types";

const report = sample as Report;

describe("mod list", () => {
  it("lists installed loaders and enabled mods once each", () => {
    const items = itemsFromReport(report);
    const loaders = items.filter((i) => i.kind === "loader").map((i) => i.name);
    expect(loaders).toEqual(["ShroudForge", "Greeneye Loader", "Ultimate ASI Loader"]);
    const mods = items.filter((i) => i.kind === "mod").map((i) => i.name);
    // Disabled ShroudForge mods are left out; InventoryLock appears twice in the scan but once here.
    expect(mods.filter((n) => n === "InventoryLock")).toHaveLength(1);
    expect(mods).not.toContain("SF Survival");
  });

  it("reads back what it writes", () => {
    const items = itemsFromReport(report);
    expect(parseList(formatList(items))).toEqual(items);
  });

  it("reads names with spaces, missing versions and Windows line endings", () => {
    const text = "Shroudling mod list\r\nLoaders:\r\nUltimate ASI Loader 10.0.5\r\nMods:\r\nRadiance - Player Light Source 1.1.0 (Greeneye)\r\nInventoryLock (ASI)\r\n";
    expect(parseList(text)).toEqual([
      { kind: "loader", name: "Ultimate ASI Loader", version: "10.0.5", loader: null },
      { kind: "mod", name: "Radiance - Player Light Source", version: "1.1.0", loader: "Greeneye" },
      { kind: "mod", name: "InventoryLock", version: null, loader: "ASI" },
    ]);
  });

  it("rejects text that is not a mod list", () => {
    expect(parseList("hello there")).toBeNull();
    expect(parseList("")).toBeNull();
  });

  it("compares a pasted list with yours", () => {
    const mine: ListItem[] = [
      { kind: "loader", name: "ShroudForge", version: "1.7.9", loader: null },
      { kind: "mod", name: "Radiance", version: "1.1.0", loader: "Greeneye" },
    ];
    const pasted: ListItem[] = [
      { kind: "loader", name: "shroudforge", version: "1.8.0", loader: null },
      { kind: "mod", name: "Radiance", version: null, loader: "Greeneye" },
      { kind: "mod", name: "Auto Loot Plus", version: "2.0", loader: "ShroudForge" },
    ];
    expect(compareList(pasted, mine).map((i) => [i.state, i.yours])).toEqual([
      ["different", "1.7.9"],
      ["have", null],
      ["missing", null],
    ]);
  });
});
