import { useCallback, useEffect, useState } from "react";
import { findGame, pickFolder, scanGame, showInExplorer } from "./api";
import {
  KIND_LABEL,
  MOD_LOADER_LABEL,
  type Finding,
  type Loader,
  type ModEntry,
  type Report,
  type Slot,
} from "./types";
import "./App.css";

type Page = "overview" | "loaders" | "mods";
const SAVED_DIR = "shroudling.gameDir";

function savedDir(): string | null {
  try {
    return localStorage.getItem(SAVED_DIR);
  } catch {
    return null;
  }
}

function saveDir(dir: string) {
  try {
    localStorage.setItem(SAVED_DIR, dir);
  } catch {
    /* not important */
  }
}

export default function App() {
  const [dir, setDir] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState<Page>("overview");
  const [found, setFound] = useState<string[] | null>(null);

  const load = useCallback(async (target: string) => {
    setBusy(true);
    setError(null);
    try {
      const r = await scanGame(target);
      setReport(r);
      setDir(target);
      saveDir(target);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const remembered = savedDir();
    if (remembered) {
      load(remembered);
      return;
    }
    findGame().then((dirs) => {
      setFound(dirs);
      if (dirs.length === 1) load(dirs[0]);
    });
  }, [load]);

  const choose = async () => {
    const picked = await pickFolder();
    if (picked) load(picked);
  };

  if (!report) {
    return <Welcome found={found} busy={busy} error={error} onPick={choose} onUse={load} />;
  }

  const problems = report.findings.filter((f) => f.level !== "info").length;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <Ember />
          <span>Shroudling</span>
        </div>
        <nav>
          <NavItem active={page === "overview"} onClick={() => setPage("overview")} label="Overview" badge={problems || undefined} />
          <NavItem active={page === "loaders"} onClick={() => setPage("loaders")} label="Loaders" />
          <NavItem active={page === "mods"} onClick={() => setPage("mods")} label="Mods" badge={report.mods.length} quiet />
        </nav>
        <div className="sidebar-foot">
          <p className="muted small">Read-only for now. Shroudling does not change your game folder yet.</p>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="path" title={dir ?? ""}>
            <span className="label">Game folder</span>
            <span className="value">{dir}</span>
          </div>
          <div className="actions">
            <button className="ghost" onClick={() => dir && showInExplorer(dir + "\\enshrouded.exe")}>Open</button>
            <button className="ghost" onClick={choose}>Change</button>
            <button onClick={() => dir && load(dir)} disabled={busy}>{busy ? "Scanning…" : "Rescan"}</button>
          </div>
        </header>

        {error && <div className="banner problem">{error}</div>}
        {report.gameRunning && (
          <div className="banner info">Enshrouded is running. Close it before changing loaders or mods.</div>
        )}

        <div className="content">
          {page === "overview" && <Overview report={report} onGo={setPage} />}
          {page === "loaders" && <LoadersPage report={report} />}
          {page === "mods" && <ModsPage mods={report.mods} />}
        </div>
      </main>
    </div>
  );
}

function Welcome(props: {
  found: string[] | null;
  busy: boolean;
  error: string | null;
  onPick: () => void;
  onUse: (dir: string) => void;
}) {
  const { found, busy, error, onPick, onUse } = props;
  return (
    <div className="welcome">
      <div className="welcome-card">
        <Ember size={44} />
        <h1>Shroudling</h1>
        <p className="muted">Install and manage Enshrouded mod loaders, safely.</p>
        {busy && <p>Scanning…</p>}
        {!busy && found && found.length > 1 && (
          <div className="found">
            <p>Found Enshrouded in more than one place:</p>
            {found.map((d) => (
              <button key={d} className="ghost wide" onClick={() => onUse(d)}>{d}</button>
            ))}
          </div>
        )}
        {!busy && found && found.length === 0 && <p className="muted">Enshrouded was not found through Steam.</p>}
        {error && <div className="banner problem">{error}</div>}
        <button onClick={onPick} disabled={busy}>Choose game folder</button>
      </div>
    </div>
  );
}

function NavItem(props: { active: boolean; onClick: () => void; label: string; badge?: number; quiet?: boolean }) {
  return (
    <button className={"nav-item" + (props.active ? " active" : "")} onClick={props.onClick}>
      <span>{props.label}</span>
      {props.badge !== undefined && <span className={"count" + (props.quiet ? " quiet" : "")}>{props.badge}</span>}
    </button>
  );
}

function Overview({ report, onGo }: { report: Report; onGo: (p: Page) => void }) {
  const installed = report.loaders.filter((l) => l.installed);
  const worst = report.findings[0]?.level;
  const headline =
    worst === "problem"
      ? "Something needs fixing"
      : worst === "warning"
        ? "Working, with a few things to know"
        : "Everything looks good";

  return (
    <>
      <section className={"hero " + (worst ?? "ok")}>
        <div>
          <h2>{headline}</h2>
          <p className="muted">
            {installed.length} loader{installed.length === 1 ? "" : "s"} and {report.mods.length} mod
            {report.mods.length === 1 ? "" : "s"} found.
          </p>
        </div>
        <div className="hero-loaders">
          {installed.map((l) => (
            <button key={l.id} className="chip" onClick={() => onGo("loaders")}>
              {l.name} <span className="muted">{shortVersion(l.version)}</span>
            </button>
          ))}
          {installed.length === 0 && <span className="muted">No loaders installed</span>}
        </div>
      </section>

      <h3 className="section-title">Things to know</h3>
      {report.findings.length === 0 ? (
        <p className="muted">Nothing to report.</p>
      ) : (
        <div className="findings">
          {report.findings.map((f) => (
            <FindingRow key={f.code + f.title} f={f} />
          ))}
        </div>
      )}

      <h3 className="section-title">DLL names</h3>
      <p className="muted small explain">
        Mod loaders work by taking the name of a Windows DLL the game loads. Each name can belong to one loader.
      </p>
      <SlotTable slots={report.slots} loaders={report.loaders} />
    </>
  );
}

function FindingRow({ f }: { f: Finding }) {
  return (
    <div className={"finding " + f.level}>
      <span className="dot" />
      <div>
        <div className="finding-title">{f.title}</div>
        <div className="muted">{f.detail}</div>
      </div>
    </div>
  );
}

const LOAD_LABEL = { always: "Always", tested: "Yes (tested)", uncertain: "Not on its own" } as const;

function SlotTable({ slots, loaders }: { slots: Slot[]; loaders: Loader[] }) {
  if (slots.length === 0) return <p className="muted">No loader DLLs next to enshrouded.exe.</p>;
  const sfVersion = loaders.find((l) => l.id === "shroud-forge")?.version;
  return (
    <table className="table">
      <thead>
        <tr>
          <th>File</th>
          <th>Belongs to</th>
          <th>Version</th>
          <th>Game loads it</th>
        </tr>
      </thead>
      <tbody>
        {slots.map((s) => {
          const kind = s.info?.kind ?? "unknown";
          const version = s.info?.version ?? (kind === "shroud-forge" ? shortVersion(sfVersion ?? null) : null);
          return (
            <tr key={s.file}>
              <td className="mono">
                {s.file}
                {s.isLink && <span className="tag warn">link</span>}
              </td>
              <td>{s.error ? <span className="bad">{s.error}</span> : KIND_LABEL[kind]}</td>
              <td className="muted">{version ?? "—"}</td>
              <td className={s.loadedByGame === "uncertain" ? "warn-text" : ""}>{LOAD_LABEL[s.loadedByGame]}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const LOADER_ABOUT: Record<string, string> = {
  "shroud-forge": "Lua mod loader with an in-game menu (F9). Uses winmm, dinput8 and dbghelp.",
  eml: "The original Lua mod loader. Uses dbghelp. ShroudForge includes it.",
  greeneye: "Loads GreeneyeDS's mods from the greeneye folder. Uses dbgcore.",
  ual: "Loads .asi mods. Can use many DLL names.",
  "vortex-chain": "Vortex's own dinput8.dll that loads its chain_*.dll files.",
  kiln: "C# mod framework with its own launcher. Mods go in kiln\\mods.",
};

function LoadersPage({ report }: { report: Report }) {
  return (
    <>
      <h3 className="section-title first">Loaders</h3>
      <div className="cards">
        {report.loaders.map((l) => (
          <LoaderCard key={l.id} l={l} />
        ))}
      </div>
      {report.vortex && (
        <>
          <h3 className="section-title">Vortex</h3>
          <div className="card flat">
            <dl className="facts">
              <dt>Deployment</dt>
              <dd>{prettyMethod(report.vortex.deploymentMethod)}</dd>
              <dt>Files deployed</dt>
              <dd>{report.vortex.deployedFiles}</dd>
              <dt>Chain files</dt>
              <dd className="mono">{report.vortex.chainFiles.join(", ") || "None"}</dd>
            </dl>
          </div>
        </>
      )}
    </>
  );
}

function LoaderCard({ l }: { l: Loader }) {
  const state = !l.installed ? "off" : l.complete && l.notes.length === 0 ? "ok" : "warn";
  return (
    <div className={"card loader " + state}>
      <div className="card-head">
        <h4>{l.name}</h4>
        <span className={"status " + state}>
          {!l.installed ? "Not installed" : l.complete ? "Installed" : "Incomplete"}
        </span>
      </div>
      <p className="muted small">{LOADER_ABOUT[l.id]}</p>
      {l.installed && (
        <dl className="facts">
          <dt>Version</dt>
          <dd>{l.version ?? "Unknown"}</dd>
          <dt>Files</dt>
          <dd className="mono">{l.files.join(", ")}</dd>
        </dl>
      )}
      {l.notes.map((n) => (
        <p key={n} className="note">{n}</p>
      ))}
    </div>
  );
}

function ModsPage({ mods }: { mods: ModEntry[] }) {
  if (mods.length === 0) return <p className="muted">No mods found.</p>;
  return (
    <>
      <h3 className="section-title first">Mods</h3>
      <table className="table">
        <thead>
          <tr>
            <th>Mod</th>
            <th>Version</th>
            <th>Loaded by</th>
            <th>Where</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {mods.map((m) => (
            <tr key={m.path}>
              <td>{m.name}</td>
              <td className="muted">{m.version ?? "—"}</td>
              <td>{MOD_LOADER_LABEL[m.loader]}</td>
              <td className="mono muted">{m.path}</td>
              <td>
                <ModTags m={m} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function ModTags({ m }: { m: ModEntry }) {
  return (
    <span className="tags">
      {m.enabled === true && <span className="tag ok">enabled</span>}
      {m.enabled === false && <span className="tag">disabled</span>}
      {m.dllApproved === false && m.enabled && <span className="tag warn">DLL not approved</span>}
      {m.needs === "greeneye" && m.loader !== "greeneye" && <span className="tag warn">needs Greeneye</span>}
      {m.vortexManaged && <span className="tag">Vortex</span>}
      {m.symlinked && <span className="tag bad">symlink</span>}
    </span>
  );
}

function shortVersion(v: string | null): string {
  if (!v) return "";
  return v.replace(/\s*\(build .*\)$/, "");
}

function prettyMethod(m: string | null): string {
  if (!m) return "Unknown";
  if (m.includes("hardlink")) return "Hardlinks";
  if (m.includes("symlink")) return "Symlinks (ShroudForge can't read these)";
  if (m.includes("move")) return "Move";
  return m;
}

function Ember({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <defs>
        <radialGradient id="ember" cx="50%" cy="60%" r="60%">
          <stop offset="0%" stopColor="#ffd19a" />
          <stop offset="55%" stopColor="#ff8958" />
          <stop offset="100%" stopColor="#c2410c" />
        </radialGradient>
      </defs>
      <path d="M12 2c1.8 3.2 5.5 5.4 5.5 10.2A5.5 5.5 0 0 1 12 18a5.5 5.5 0 0 1-5.5-5.8C6.5 9 9 7.6 9.6 5.2 10.9 6.4 11.6 4.6 12 2z" fill="url(#ember)" />
      <circle cx="12" cy="20.5" r="1.3" fill="#ff8958" opacity=".6" />
    </svg>
  );
}
