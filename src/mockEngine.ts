// A pretend engine for the browser preview and dev presets. It follows the same rules as
// crates/core (install.rs and changes.rs), but only edits the report in memory.

import type { Engine } from "./engine";
import type { Change, ChangeView, DllInfo, DllKind, FileState, LoadedByGame, LoaderId, Plan, Report, Slot, Step } from "./types";
import { KIND_LABEL } from "./types";

const CATALOG: { id: LoaderId; name: string; kind: DllKind; product: string; latest: string; starts: string; names: string[] }[] = [
  { id: "greeneye", name: "Greeneye Loader", kind: "greeneye", product: "Greeneye Loader", latest: "1.2.4", starts: "greeneye", names: ["dbgcore"] },
  {
    id: "ual",
    name: "Ultimate ASI Loader",
    kind: "ual",
    product: "Ultimate-ASI-Loader",
    latest: "10.1.0",
    starts: "asi",
    names: ["dinput8", "winmm", "version", "winhttp", "wininet", "dsound", "dxgi", "d3d11", "d3d12", "xinput1_3", "xinput1_4"],
  },
];

const BACKUP_FOLDER = "C:\\Users\\you\\AppData\\Local\\com.jrbarhydt.shroudling\\backups";

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

function loadedByGame(name: string): LoadedByGame {
  if (["dbghelp", "dinput8", "powrprof", "bcrypt"].includes(name)) return "always";
  if (["winmm", "dbgcore"].includes(name)) return "tested";
  return "uncertain";
}

/** A made-up but stable SHA-256 for mock files. */
function fakeSha(seed: string): string {
  let h = 2166136261;
  let out = "";
  while (out.length < 64) {
    for (const c of seed + out.length) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    out += (h >>> 0).toString(16).padStart(8, "0");
  }
  return out.slice(0, 64);
}

function describe(info: DllInfo | null): string | null {
  if (!info || info.kind === "unknown") return null;
  return info.version ? `${KIND_LABEL[info.kind]} ${info.version}` : KIND_LABEL[info.kind];
}

function stateOf(slot: Slot | undefined): FileState | null {
  if (!slot?.info) return null;
  return { sha256: slot.info.sha256, size: slot.info.size, what: describe(slot.info) };
}

const same = (a: FileState | null, b: FileState | null) => (a?.sha256 ?? null) === (b?.sha256 ?? null);
const slotFor = (r: Report, path: string) => r.slots.find((s) => s.file.toLowerCase() === path.toLowerCase());
const newId = () => String(Date.now() * 1000 + Math.floor(Math.random() * 1000)).padStart(20, "0");

export function createMockEngine(getReport: () => Report, setReport: (r: Report) => void): Engine {
  // Every file version the mock has seen, so undo can put it back.
  const files = new Map<string, DllInfo>();
  const log: Change[] = [];
  const remember = (r: Report) => r.slots.forEach((s) => s.info && files.set(s.info.sha256, s.info));
  remember(getReport());

  function plan(title: string, done: string, targets: [string, FileState | null][], notes: string[], undoes: string | null = null): Plan {
    const r = getReport();
    const steps: Step[] = [];
    for (const [path, after] of targets) {
      if (steps.some((s) => s.path.toLowerCase() === path.toLowerCase())) continue;
      const before = stateOf(slotFor(r, path));
      if (!same(before, after)) steps.push({ path, before, after });
    }
    return { id: newId(), gameDir: r.gameDir, title, done, steps, notes, undoes };
  }

  /** The report after a change, with the two installable loaders worked out again. */
  function withSteps(r: Report, steps: Step[]): Report {
    let slots = [...r.slots];
    for (const step of steps) {
      slots = slots.filter((s) => s.file.toLowerCase() !== step.path.toLowerCase());
      if (step.after) {
        const name = step.path.replace(/\.dll$/i, "");
        slots.push({ name, file: step.path, loadedByGame: loadedByGame(name), isLink: false, error: null, info: files.get(step.after.sha256) ?? null });
      }
    }
    const sf = r.loaders.some((l) => l.id === "shroud-forge" && l.complete);
    const loaders = r.loaders.map((l) => {
      const item = CATALOG.find((c) => c.id === l.id);
      if (!item) return l;
      const mine = slots.filter((s) => s.info?.kind === item.kind);
      const notes = mine
        .filter((s) => s.loadedByGame === "uncertain")
        .map((s) =>
          sf
            ? `${s.file} only loads because ShroudForge is installed. Without ShroudForge, .asi mods stop loading.`
            : `The game does not load ${s.file} on its own, so .asi mods will probably not load.`,
        );
      return { ...l, installed: mine.length > 0, complete: mine.length > 0, version: mine[0]?.info?.version ?? null, files: mine.map((s) => s.file), notes };
    });
    const has = (id: LoaderId) => loaders.some((l) => l.id === id && l.installed);
    const findings = r.findings.filter(
      (f) =>
        !(f.code === "greeneye-missing" && has("greeneye")) &&
        !(f.code === "asi-without-ual" && has("ual")) &&
        !(f.code === "ual-slot" && !loaders.some((l) => l.id === "ual" && l.notes.length > 0)),
    );
    return { ...r, slots, loaders, findings };
  }

  const need = (id: LoaderId) => {
    const item = CATALOG.find((c) => c.id === id);
    if (!item) throw "Shroudling can't install that loader yet.";
    return item;
  };

  return {
    async offers() {
      await wait(300);
      return CATALOG.map((c) => ({ id: c.id, name: c.name, latest: c.latest, error: null }));
    },

    async planInstall(id) {
      const item = need(id);
      await wait(900);
      const r = getReport();
      const version = item.latest;
      const info: DllInfo = { kind: item.kind, product: item.product, version, sha256: fakeSha(item.id + version), size: 400_000 };
      files.set(info.sha256, info);
      const after: FileState = { sha256: info.sha256, size: info.size, what: `${item.name} ${version}` };
      const copies = r.slots.filter((s) => s.info?.kind === item.kind);
      if (copies.length > 0) {
        const installed = copies[0].info?.version;
        const verb = installed === version ? ["Reinstall", "Reinstalled"] : ["Update", "Updated"];
        const to = installed === version ? ` ${version}` : ` to ${version}`;
        return plan(`${verb[0]} ${item.name}${to}`, `${verb[1]} ${item.name}${to}`, copies.map((s) => [s.file, after]), []);
      }
      const name = item.names.find((n) => !r.slots.some((s) => s.name === n)) ?? item.names[0];
      const file = `${name}.dll`;
      const notes: string[] = [];
      const taken = r.slots.find((s) => s.name === name);
      if (taken) notes.push(`${file} is ${KIND_LABEL[taken.info?.kind ?? "unknown"]} now. ${item.name} needs this name, so it takes its place.`);
      if (loadedByGame(name) === "uncertain") {
        const sf = r.loaders.some((l) => l.id === "shroud-forge" && l.complete);
        notes.push(
          sf
            ? `${file} only loads because ShroudForge is installed. Without ShroudForge, ${item.name} stops loading.`
            : `The game may not load ${file} on its own, so ${item.name} may not start.`,
        );
      }
      return plan(`Install ${item.name} ${version}`, `Installed ${item.name} ${version}`, [[file, after]], notes);
    },

    async planRemove(id) {
      const item = need(id);
      await wait(200);
      const r = getReport();
      const copies = r.slots.filter((s) => s.info?.kind === item.kind);
      if (copies.length === 0) throw `${item.name} is not installed.`;
      const mods = r.mods.filter((m) => m.loader === item.starts).length;
      const notes =
        mods === 0 ? [] : [mods === 1 ? "1 mod needs it and will stop loading. The mod stays where it is." : `${mods} mods need it and will stop loading. They stay where they are.`];
      return plan(`Remove ${item.name}`, `Removed ${item.name}`, copies.map((s) => [s.file, null]), notes);
    },

    async planUndo(changeId) {
      await wait(200);
      const change = log.find((c) => c.id === changeId);
      if (!change) throw "That change is not in the log.";
      const r = getReport();
      const notes: string[] = [];
      for (const s of change.steps) {
        const now = stateOf(slotFor(r, s.path));
        if (change.status === "done" && !same(now, s.after) && !same(now, s.before)) {
          notes.push(`${s.path} has changed since. The file there now is backed up too.`);
        }
      }
      const t = change.title;
      const title = t.startsWith("Undo: ") ? "Redo: " + t.slice(6) : t.startsWith("Redo: ") ? "Undo: " + t.slice(6) : "Undo: " + t;
      const targets = [...change.steps].reverse().map((s) => [s.path, s.before] as [string, FileState | null]);
      return plan(title, title, targets, notes, change.id);
    },

    async planRestoreAll() {
      await wait(200);
      const first = new Map<string, [string, FileState | null]>();
      for (const c of [...log].sort((a, b) => a.id.localeCompare(b.id))) {
        if (c.status === "rolled-back") continue;
        for (const s of c.steps) if (!first.has(s.path.toLowerCase())) first.set(s.path.toLowerCase(), [s.path, s.before]);
      }
      return plan("Put the game folder back to how it was before Shroudling", "Put the game folder back to before Shroudling", [...first.values()], []);
    },

    async apply(p) {
      await wait(600);
      const r = getReport();
      if (p.steps.length === 0) throw "Nothing to change.";
      if (r.gameRunning) throw "Close Enshrouded first. Windows locks its files while it runs.";
      for (const s of p.steps) {
        if (!same(stateOf(slotFor(r, s.path)), s.before)) throw `${s.path} changed after the preview. Nothing was changed. Look at the preview again.`;
      }
      remember(r);
      const change: Change = {
        id: newId(),
        gameDir: p.gameDir,
        time: Math.floor(Date.now() / 1000),
        title: p.done,
        steps: p.steps,
        undoes: p.undoes,
        status: "done",
        error: null,
      };
      log.push(change);
      setReport(withSteps(r, p.steps));
      return change;
    },

    async history() {
      await wait(150);
      const r = getReport();
      const undone = (id: string, depth = 0): boolean =>
        depth < 64 && log.some((u) => u.undoes === id && u.status === "done" && !undone(u.id, depth + 1));
      const changes: ChangeView[] = [...log]
        .reverse()
        .map((c) => ({ ...c, undone: undone(c.id), unchanged: c.steps.map((s) => same(stateOf(slotFor(r, s.path)), s.after)) }));
      const bytes = log.flatMap((c) => c.steps).reduce((n, s) => n + (s.before?.size ?? 0) + (s.after?.size ?? 0), 0);
      return { folder: BACKUP_FOLDER, bytes, changes };
    },
  };
}
