// A pretend engine for the browser preview and dev presets. It follows the same rules as
// crates/core (install.rs and changes.rs), but only edits the report in memory.

import type { Engine } from "./engine";
import type { Change, ChangeView, DllInfo, DllKind, FileState, LoadedByGame, LoaderId, Plan, Report, Slot, Step } from "./types";
import { KIND_LABEL } from "./types";

type Item = {
  id: LoaderId;
  name: string;
  kind: DllKind;
  product: string;
  latest: string;
  starts: string;
  names: string[];
  package?: string[];
  /** Kiln: a few of its runtime files (kiln.rs installs about 700). */
  runtime?: string[];
};

/** Where Kiln's installer puts Ultimate ASI Loader when it takes dinput8.dll. */
const UAL_UNDER_KILN = "xinput9_1_0";

const CATALOG: Item[] = [
  {
    id: "shroud-forge",
    name: "ShroudForge",
    kind: "shroud-forge",
    product: "ShroudForge",
    latest: "1.8.0 (build 42190000000)",
    starts: "shroud-forge",
    names: ["winmm", "dbghelp", "dinput8"],
    // A few of the files in its zip, besides the three DLLs.
    package: ["shroudforge\\shroudforge.exe", "shroudforge\\shroudforge-runtime.dll", "shroudforge\\kfc-runtime.dll", "shroudforge\\version.json"],
  },
  { id: "eml", name: "EML", kind: "eml", product: "EML", latest: "0.2.0", starts: "shroud-forge", names: ["dbghelp", "dinput8"] },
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
  {
    id: "kiln",
    name: "Kiln",
    kind: "kiln",
    product: "Kiln",
    latest: "0.2.0-dev.31.31",
    starts: "kiln",
    names: ["dinput8"],
    runtime: [
      "kiln\\kiln-core.dll",
      "kiln\\host\\Kiln.Host.dll",
      "kiln\\services\\kiln-services.dll",
      "kiln\\plugins\\kiln-greeneye.dll",
      "kiln\\plugins\\shroudforge\\shroudforge-runtime.dll",
      "kiln\\kiln.json",
    ],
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

/** A DLL next to enshrouded.exe, which the scan lists as a slot. Anything else is a mod file. */
const isSlot = (path: string) => !path.includes("\\") && /\.dll$/i.test(path);

/** "greeneye\radiance\mod.json" gives "greeneye\radiance". */
const modFolder = (path: string) => path.split("\\").slice(0, 2).join("\\");

export function createMockEngine(getReport: () => Report, setReport: (r: Report) => void, shouldFail: () => boolean = () => false): Engine {
  // Every file version the mock has seen, so undo can put it back.
  const files = new Map<string, DllInfo>();
  // Mod files the mock has written, by lower-case path. Slots live in the report itself.
  const modFiles = new Map<string, FileState>();
  const log: Change[] = [];
  const remember = (r: Report) => r.slots.forEach((s) => s.info && files.set(s.info.sha256, s.info));
  const base = getReport();
  remember(base);
  const fakeFile = (path: string): FileState => ({ sha256: fakeSha(path), size: 4096 + path.length * 977, what: null });
  // Files the preset implies but doesn't list: ShroudForge's folder, and a leftover download.
  const sfItem = CATALOG[0];
  if (base.loaders.some((l) => l.id === "shroud-forge" && l.installed)) {
    for (const p of sfItem.package ?? []) modFiles.set(p.toLowerCase(), fakeFile(p));
  }
  for (const f of base.findings.filter((x) => x.code === "loose-download" && x.subject)) {
    for (const p of ["winmm.dll", "dinput8.dll", "dbghelp.dll", ...(sfItem.package ?? [])]) {
      const path = `${f.subject}\\${p}`;
      modFiles.set(path.toLowerCase(), fakeFile(path));
    }
  }
  const kilnItem = CATALOG.find((c) => c.id === "kiln")!;
  if (base.loaders.some((l) => l.id === "kiln" && l.installed)) {
    for (const p of kilnItem.runtime ?? []) modFiles.set(p.toLowerCase(), fakeFile(p));
  }
  const filesUnder = (dir: string) => [...modFiles.keys()].filter((k) => k.startsWith(dir.toLowerCase() + "\\"));
  /** A free file name Ultimate ASI Loader answers to, skipping `taken`. */
  const ualName = (r: Report, reliable: boolean, taken: string[] = []) =>
    CATALOG.find((c) => c.id === "ual")!.names.find(
      (n) => (!reliable || loadedByGame(n) !== "uncertain") && !r.slots.some((s) => s.name === n) && !taken.includes(n),
    );

  /** Where UAL can move so it surely loads, like install::ual_move_to: a name the game loads, or Kiln's spot. */
  const ualMoveTo = (r: Report): { to: string; byKiln: boolean } | null => {
    const to = ualName(r, true);
    if (to) return { to, byKiln: false };
    const kilnOn = r.slots.some((s) => s.name === "dinput8" && s.info?.kind === "kiln");
    const free = !r.slots.some((s) => s.name === UAL_UNDER_KILN);
    return kilnOn && free ? { to: UAL_UNDER_KILN, byKiln: true } : null;
  };

  const stateAt = (r: Report, path: string) => (isSlot(path) ? stateOf(slotFor(r, path)) : (modFiles.get(path.toLowerCase()) ?? null));

  function plan(title: string, done: string, targets: [string, FileState | null][], notes: string[], undoes: string | null = null): Plan {
    const r = getReport();
    const steps: Step[] = [];
    for (const [path, after] of targets) {
      if (steps.some((s) => s.path.toLowerCase() === path.toLowerCase())) continue;
      const before = stateAt(r, path);
      if (!same(before, after)) steps.push({ path, before, after });
    }
    return { id: newId(), gameDir: r.gameDir, title, done, steps, notes, undoes };
  }

  /** The report after a change, with loaders, copied mods and findings worked out again. */
  function withSteps(r: Report, steps: Step[]): Report {
    let slots = [...r.slots];
    let mods = [...r.mods];
    for (const step of steps) {
      if (!isSlot(step.path)) {
        if (step.after) modFiles.set(step.path.toLowerCase(), step.after);
        else modFiles.delete(step.path.toLowerCase());
        const folder = modFolder(step.path);
        const name = folder.split("\\")[1];
        const present = [...modFiles.keys()].some((k) => k.startsWith(folder.toLowerCase() + "\\"));
        const listed = mods.some((m) => m.path.toLowerCase() === folder.toLowerCase());
        const source = mods.find((m) => m.loader === "shroud-forge" && m.path.toLowerCase() === "mods\\" + name.toLowerCase());
        if (present && !listed && source) mods.push({ ...source, path: folder, loader: "greeneye", vortexManaged: false });
        if (!present && listed) mods = mods.filter((m) => m.path.toLowerCase() !== folder.toLowerCase());
        continue;
      }
      slots = slots.filter((s) => s.file.toLowerCase() !== step.path.toLowerCase());
      if (step.after) {
        const name = step.path.replace(/\.dll$/i, "");
        slots.push({ name, file: step.path, loadedByGame: loadedByGame(name), isLink: false, error: null, info: files.get(step.after.sha256) ?? null });
      }
    }
    const sfDir = filesUnder("shroudforge").length > 0;
    const kilnIn = modFiles.has("kiln\\kiln-core.dll");
    const kilnProxy = slots.some((s) => s.name === "dinput8" && s.info?.kind === "kiln");
    const ualAtRisk = (s: Slot) => s.loadedByGame === "uncertain" && !(s.name === UAL_UNDER_KILN && kilnProxy);
    const sf = sfDir && slots.some((s) => s.name === "winmm" && s.info?.kind === "shroud-forge");
    const loaders = r.loaders.map((l) => {
      const item = CATALOG.find((c) => c.id === l.id);
      if (!item) return l;
      const mine = slots.filter((s) => s.info?.kind === item.kind);
      const files = mine.map((s) => s.file);
      if (item.runtime) {
        const notes = kilnIn && !kilnProxy ? ["dinput8.dll is not Kiln's, so Kiln will not start."] : [];
        const version = mine[0]?.info?.version ?? null;
        return { ...l, installed: kilnIn, complete: kilnIn && kilnProxy, version, files: kilnIn ? [...files, "kiln\\"] : files, notes };
      }
      if (item.package) {
        const installed = mine.length > 0 || sfDir;
        const version = installed ? (mine.find((s) => s.info?.version)?.info?.version ?? l.version) : null;
        return { ...l, installed, complete: sf, version, files: sfDir ? [...files, "shroudforge\\"] : files };
      }
      const notes =
        item.id !== "ual"
          ? []
          : mine
              .filter(ualAtRisk)
              .map((s) =>
                sf
                  ? `${s.file} only loads because ShroudForge is installed. Without ShroudForge, .asi mods stop loading.`
                  : `The game does not load ${s.file} on its own, so .asi mods will probably not load.`,
              );
      return { ...l, installed: mine.length > 0, complete: mine.length > 0, version: mine[0]?.info?.version ?? null, files, notes };
    });
    const has = (id: LoaderId) => loaders.some((l) => l.id === id && l.installed);
    const copied = (subject: string | null) => {
      const m = mods.find((x) => x.path === subject);
      return !!m && mods.some((g) => g.loader === "greeneye" && g.id === m.id);
    };
    // Start from the preset's findings each time, so undo brings them back.
    const findings = base.findings.filter((f) => {
      if (f.code === "greeneye-missing") return !has("greeneye") && !(kilnIn && kilnProxy);
      if (f.code === "kiln-missing" || f.code === "kiln-incomplete") return false;
      if (f.code === "asi-without-ual") return !has("ual");
      if (f.code === "ual-slot") return false;
      if (f.code === "greeneye-mod-misplaced") return !copied(f.subject);
      if (f.code === "loose-download") return !!f.subject && filesUnder(f.subject).length > 0;
      return true;
    });
    // UAL under a name the game may not load, worked out again like scan.rs does.
    const next = { ...r, slots, mods, loaders, findings };
    const better = ualMoveTo(next);
    const ualNotes = loaders.find((l) => l.id === "ual")?.notes ?? [];
    // Kiln, worked out again like scan.rs does.
    if (mods.some((m) => m.loader === "kiln") && !kilnIn) {
      const sfIn = loaders.some((l) => l.id === "shroud-forge" && l.installed);
      findings.push({
        level: "problem",
        code: "kiln-missing",
        title: "Kiln mods are installed, but Kiln is not",
        detail: sfIn
          ? "Mods in kiln\\mods need Kiln. Installing it replaces ShroudForge's dinput8.dll, and Kiln runs your ShroudForge mods too."
          : "Mods in kiln\\mods need Kiln.",
        subject: null,
        fixable: true,
      });
    }
    if (kilnIn && !kilnProxy) {
      findings.push({
        level: "problem",
        code: "kiln-incomplete",
        title: "Kiln is not starting",
        detail: "dinput8.dll is not Kiln's, so Kiln and its mods don't start. Repairing Kiln puts its dinput8.dll back.",
        subject: null,
        fixable: true,
      });
    }
    slots
      .filter((s) => s.info?.kind === "ual" && ualAtRisk(s))
      .forEach((s, i) =>
        findings.push({
          level: "warning",
          code: "ual-slot",
          title: "Ultimate ASI Loader may not load",
          detail: better
            ? `${ualNotes[i]} Moving it to ${better.to}.dll${better.byKiln ? ", where Kiln starts it," : ""} fixes this.`
            : ualNotes[i],
          subject: s.file,
          fixable: !!better,
        }),
      );
    const rank = { problem: 0, warning: 1, info: 2 } as const;
    findings.sort((a, b) => rank[a.level] - rank[b.level]);
    return next;
  }

  /** Mock files for a mod folder: its manifest, and its DLL when it has one. */
  function modFolderFiles(from: string, to: string): [string, FileState][] {
    const name = from.split("\\").pop() ?? from;
    return [
      [`${to}\\mod.json`, { sha256: fakeSha(from + "/mod.json"), size: 220, what: null }],
      [`${to}\\${name}.dll`, { sha256: fakeSha(from + "/dll"), size: 180_000, what: "Greeneye mod" }],
    ];
  }

  const need = (id: LoaderId) => {
    const item = CATALOG.find((c) => c.id === id);
    if (!item) throw "Shroudling can't install that loader yet.";
    return item;
  };

  const engine: Engine = {
    async offers() {
      await wait(300);
      return CATALOG.map((c) => ({ id: c.id, name: c.name, latest: c.latest, error: null }));
    },

    async planInstall(id) {
      const item = need(id);
      await wait(item.package || item.runtime ? 1600 : 900);
      const r = getReport();
      const version = item.latest;
      const info: DllInfo = { kind: item.kind, product: item.product, version, sha256: fakeSha(item.id + version), size: 400_000 };
      files.set(info.sha256, info);
      const after: FileState = { sha256: info.sha256, size: info.size, what: `${item.name} ${version}` };
      const installedVersion = r.loaders.find((l) => l.id === item.id)?.version;
      const broken = r.loaders.some((l) => l.id === item.id && l.installed && !l.complete);
      const titles = (installed: string | null | undefined): [string, string] => {
        if (broken) return [`Repair ${item.name} ${version}`, `Repaired ${item.name} ${version}`];
        if (installed === version) return [`Reinstall ${item.name} ${version}`, `Reinstalled ${item.name} ${version}`];
        return [`Update ${item.name} to ${version}`, `Updated ${item.name} to ${version}`];
      };

      if (item.runtime) {
        // Kiln: follows kiln.rs. What is on dinput8.dll now decides what happens to it.
        const notes: string[] = [];
        const targets: [string, FileState | null][] = [];
        const chain: string[] = [];
        const proxy = r.slots.find((s) => s.name === "dinput8");
        const kind = proxy?.info?.kind;
        if (proxy && kind === "shroud-forge") {
          notes.push("ShroudForge's dinput8.dll is replaced by Kiln's. ShroudForge's other files stay, and Kiln runs your ShroudForge mods.");
        } else if (proxy && kind === "ual" && !r.slots.some((s) => s.name === UAL_UNDER_KILN)) {
          targets.push([`${UAL_UNDER_KILN}.dll`, stateOf(proxy)]);
          chain.push(`..\\${UAL_UNDER_KILN}.dll`);
          notes.push(`Ultimate ASI Loader moves from dinput8.dll to ${UAL_UNDER_KILN}.dll, and Kiln starts it from there.`);
        } else if (proxy && kind !== "kiln") {
          targets.push(["kiln\\chain\\unknown-dinput8.dll", stateOf(proxy)]);
          chain.push("chain\\unknown-dinput8.dll");
          notes.push(`${kind && kind !== "unknown" ? KIND_LABEL[kind] : "The dinput8.dll there now"} moves to kiln\\chain\\unknown-dinput8.dll, and Kiln starts it from there.`);
        }
        targets.push(["dinput8.dll", { ...after, what: `Kiln ${version}` }]);
        for (const p of item.runtime) {
          if (p.endsWith("kiln.json") && modFiles.has(p.toLowerCase())) continue;
          targets.push([p, fakeFile(p + version)]);
        }
        if (chain.length > 0) targets.push(["kiln\\chain.ini", fakeFile("chain.ini " + chain.join(" "))]);
        const installed = r.loaders.some((l) => l.id === "kiln" && l.installed);
        notes.push(installed ? "Kiln's settings stay as they are." : "Kiln is a pre-release. If something doesn't work, undo this in Backups to go back.");
        const [title, done] = installed ? titles(installedVersion) : [`Install Kiln ${version}`, `Installed Kiln ${version}`];
        return plan(title, done, targets, notes);
      }

      if (item.package) {
        const notes: string[] = [];
        const targets: [string, FileState | null][] = [];
        const moved: string[] = [];
        for (const n of item.names) {
          const s = r.slots.find((x) => x.name === n);
          if (!s || s.info?.kind === item.kind) continue;
          const to = s.info?.kind === "ual" ? ualName(r, false, [...item.names, ...moved]) : undefined;
          if (to) {
            targets.push([`${to}.dll`, stateOf(s)]);
            moved.push(to);
            notes.push(`Ultimate ASI Loader moves from ${s.file} to ${to}.dll, so both keep working.`);
          } else {
            notes.push(`${s.file} is ${KIND_LABEL[s.info?.kind ?? "unknown"]} now. ${item.name} needs this name, so it takes its place.`);
          }
        }
        for (const n of item.names) targets.push([`${n}.dll`, after]);
        for (const p of item.package) targets.push([p, fakeFile(p + version)]);
        const installed = r.loaders.some((l) => l.id === item.id && l.installed);
        if (installed) notes.push(`${item.name}'s settings, and which mods are on, stay as they are.`);
        const [title, done] = installed ? titles(installedVersion) : [`Install ${item.name} ${version}`, `Installed ${item.name} ${version}`];
        return plan(title, done, targets, notes);
      }

      const copies = r.slots.filter((s) => s.info?.kind === item.kind);
      if (copies.length > 0) {
        const [title, done] = titles(copies[0].info?.version);
        return plan(title, done, copies.map((s) => [s.file, after]), []);
      }
      if (item.id === "eml" && r.loaders.some((l) => l.id === "shroud-forge" && l.installed)) {
        throw "ShroudForge already loads the mods folder, so EML isn't needed. Remove ShroudForge first if you want EML on its own.";
      }
      const free = item.names.find((n) => !r.slots.some((s) => s.name === n));
      if (!free && r.slots.find((s) => s.name === item.names[0])?.info?.kind === "shroud-forge") {
        const list = item.names.map((n) => `${n}.dll`).join(" and ");
        throw `ShroudForge uses ${list}, the names ${item.name} needs. Remove ShroudForge first if you want ${item.name} on its own.`;
      }
      const name = free ?? item.names[0];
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
      const targets: [string, FileState | null][] = [];
      const notes: string[] = [];
      if (item.runtime) {
        // Kiln: a loader it moved aside goes back to dinput8.dll; its folder goes except kiln\mods.
        const proxy = r.slots.find((s) => s.name === "dinput8" && s.info?.kind === "kiln");
        if (proxy) {
          const ual = r.slots.find((s) => s.name === UAL_UNDER_KILN && s.info?.kind === "ual");
          const chained = modFiles.get("kiln\\chain\\unknown-dinput8.dll");
          if (ual) {
            targets.push(["dinput8.dll", stateOf(ual)], [ual.file, null]);
            notes.push(`${ual.file} goes back to dinput8.dll.`);
          } else if (chained) {
            targets.push(["dinput8.dll", chained]);
            notes.push("kiln\\chain\\unknown-dinput8.dll goes back to dinput8.dll.");
          } else {
            targets.push(["dinput8.dll", null]);
            if (r.loaders.some((l) => l.id === "shroud-forge" && l.installed)) {
              notes.push("ShroudForge's dinput8.dll isn't put back by this. Repair ShroudForge afterwards, or undo the Kiln install in Backups.");
            }
          }
        }
        for (const p of filesUnder("kiln").filter((k) => !k.startsWith("kiln\\mods\\"))) targets.push([p, null]);
        if (targets.length === 0) throw "Kiln is not installed.";
        notes.push("Everything in the kiln folder goes, except your mods in kiln\\mods. It's all backed up.");
        const n = r.mods.filter((m) => m.loader === "kiln").length;
        if (n > 0) notes.push(n === 1 ? "1 mod needs it and will stop loading." : `${n} mods need it and will stop loading.`);
        return plan("Remove Kiln", "Removed Kiln", targets, notes);
      }
      targets.push(...r.slots.filter((s) => s.info?.kind === item.kind).map((s): [string, null] => [s.file, null]));
      if (item.package && filesUnder("shroudforge").length > 0) {
        for (const p of filesUnder("shroudforge")) targets.push([p, null]);
        notes.push("Everything in the shroudforge folder goes too, including its settings. It's all backed up.");
      }
      if (targets.length === 0) throw `${item.name} is not installed.`;
      const mods = r.mods.filter((m) => m.loader === item.starts).length;
      if (mods > 0) notes.push(mods === 1 ? "1 mod needs it and will stop loading. The mod stays where it is." : `${mods} mods need it and will stop loading. They stay where they are.`);
      return plan(`Remove ${item.name}`, `Removed ${item.name}`, targets, notes);
    },

    async planFixes(findings) {
      const pieces: { title: string; targets: [string, FileState | null][]; notes: string[] }[] = [];
      for (const f of findings.filter((x) => x.fixable)) {
        if (["greeneye-missing", "asi-without-ual", "kiln-missing", "kiln-incomplete"].includes(f.code)) {
          const p = await engine.planInstall(f.code === "greeneye-missing" ? "greeneye" : f.code === "asi-without-ual" ? "ual" : "kiln");
          pieces.push({ title: p.title, targets: p.steps.map((s) => [s.path, s.after]), notes: p.notes });
        } else if (f.code === "greeneye-mod-misplaced" && f.subject) {
          const m = getReport().mods.find((x) => x.path === f.subject);
          if (!m) throw `${f.subject} is no longer there. Look again.`;
          const to = "greeneye" + f.subject.slice(f.subject.indexOf("\\"));
          pieces.push({
            title: `Copy ${m.name} into the greeneye folder`,
            targets: modFolderFiles(f.subject, to),
            notes: [`${f.subject} stays where it is, so Vortex still manages it.`],
          });
        } else if (f.code === "ual-slot" && f.subject) {
          const r = getReport();
          const better = ualMoveTo(r);
          const s = r.slots.find((x) => x.file === f.subject);
          if (!better || !s) throw "No better name is free for it.";
          const { to, byKiln } = better;
          const targets: [string, FileState | null][] = [[`${to}.dll`, stateOf(s)], [s.file, null]];
          if (byKiln) targets.push(["kiln\\chain.ini", fakeFile(`chain.ini ..\\${to}.dll`)]);
          pieces.push({
            title: `Move Ultimate ASI Loader to ${to}.dll`,
            targets,
            notes: [
              byKiln
                ? `Kiln starts ${to}.dll, so .asi mods load. If you remove Kiln, it goes back to dinput8.dll.`
                : `The game loads ${to}.dll on its own, so .asi mods load with or without ShroudForge.`,
            ],
          });
        } else if (f.code === "loose-download" && f.subject) {
          const dir = f.subject;
          pieces.push({
            title: "Remove the leftover ShroudForge download",
            targets: filesUnder(dir).map((p) => [p, null]),
            notes: [`${dir} is a copy of the ShroudForge download. The game doesn't use it.`],
          });
        }
      }
      await wait(300);
      if (pieces.length === 0) throw "Nothing here can be fixed automatically.";
      const one = pieces.length === 1 ? pieces[0].title : null;
      const past: [RegExp, string][] = [[/^Install /, "Installed "], [/^Copy /, "Copied "], [/^Move /, "Moved "], [/^Remove /, "Removed "], [/^Repair /, "Repaired "]];
      const done = one ? past.reduce((t, [a, b]) => t.replace(a, b), one) : `Fixed ${pieces.length} problems`;
      return plan(one ?? `Fix ${pieces.length} problems`, done, pieces.flatMap((p) => p.targets), pieces.flatMap((p) => p.notes));
    },

    async planUndo(changeId) {
      await wait(200);
      const change = log.find((c) => c.id === changeId);
      if (!change) throw "That change is not in the log.";
      const r = getReport();
      const notes: string[] = [];
      for (const s of change.steps) {
        const now = stateAt(r, s.path);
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
        if (!same(stateAt(r, s.path), s.before)) throw `${s.path} changed after the preview. Nothing was changed. Look at the preview again.`;
      }
      remember(r);
      if (shouldFail()) {
        const error = `Could not write ${p.steps[0].path}: Access is denied (mock). Nothing was changed.`;
        log.push({ id: newId(), gameDir: p.gameDir, time: Math.floor(Date.now() / 1000), title: p.done, steps: p.steps, undoes: p.undoes, status: "rolled-back", error });
        throw error;
      }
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
        .map((c) => ({ ...c, undone: undone(c.id), unchanged: c.steps.map((s) => same(stateAt(r, s.path), s.after)) }));
      const bytes = log.flatMap((c) => c.steps).reduce((n, s) => n + (s.before?.size ?? 0) + (s.after?.size ?? 0), 0);
      return { folder: BACKUP_FOLDER, bytes, changes };
    },
  };
  return engine;
}
