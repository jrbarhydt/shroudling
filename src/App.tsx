import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { findGame, pickFolder, scanGame, showInExplorer } from "./api";
import {
  KIND_LABEL,
  MOD_LOADER_LABEL,
  type DllKind,
  type Finding,
  type Loader,
  type ModEntry,
  type ModLoader,
  type Report,
  type Slot,
} from "./types";
import { Icon, type IconName } from "./icons";
import logo from "./assets/logo.png";
import "@fontsource-variable/fraunces";
import "./App.css";

type Page = "overview" | "loaders" | "mods";
const PAGES: Page[] = ["overview", "loaders", "mods"];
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

function pageFromHash(): Page {
  const h = window.location.hash.slice(1) as Page;
  return PAGES.includes(h) ? h : "overview";
}

// One colour per loader, used everywhere that loader shows up.
const TONE: Record<string, string> = {
  "shroud-forge": "#ff8958",
  eml: "#c4a1ff",
  greeneye: "#6fdc8c",
  ual: "#6cb4ff",
  asi: "#6cb4ff",
  "vortex-chain": "#5fd4d0",
  "vortex-chain-host": "#5fd4d0",
  kiln: "#f2a65a",
};

function tone(id: string | null | undefined): CSSProperties {
  return { "--tone": (id && TONE[id]) || "#7d918a" } as CSSProperties;
}

export default function App() {
  const [dir, setDir] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [page, setPageState] = useState<Page>(pageFromHash);
  const [found, setFound] = useState<string[] | null>(null);

  const setPage = (p: Page) => {
    setPageState(p);
    history.replaceState(null, "", "#" + p);
  };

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
    return (
      <>
        <Fog />
        <Welcome found={found} busy={busy} error={error} onPick={choose} onUse={load} />
      </>
    );
  }

  const problems = report.findings.filter((f) => f.level !== "info").length;

  return (
    <>
      <Fog />
      <div className="shell">
        <aside className="sidebar">
          <div className="brand">
            <img src={logo} alt="" width={34} height={34} />
            <span>Shroudling</span>
          </div>
          <nav>
            <NavItem icon="overview" active={page === "overview"} onClick={() => setPage("overview")} label="Overview" badge={problems || undefined} />
            <NavItem icon="loaders" active={page === "loaders"} onClick={() => setPage("loaders")} label="Loaders" />
            <NavItem icon="mods" active={page === "mods"} onClick={() => setPage("mods")} label="Mods" badge={report.mods.length} quiet />
          </nav>
          <div className="sidebar-foot">
            <Icon name="eye" />
            <p>Read-only for now. Shroudling does not change your game folder yet.</p>
          </div>
        </aside>

        <main className="main">
          <header className="topbar">
            <div className="path" title={dir ?? ""}>
              <span className="label">Game folder</span>
              <span className="value">{dir}</span>
            </div>
            <div className="actions">
              <button className="ghost" onClick={() => dir && showInExplorer(dir + "\\enshrouded.exe")}>
                <Icon name="folder" /> Open
              </button>
              <button className="ghost" onClick={choose}>Change</button>
              <button onClick={() => dir && load(dir)} disabled={busy}>
                <Icon name="refresh" className={busy ? "spin" : ""} /> {busy ? "Scanning" : "Rescan"}
              </button>
            </div>
          </header>

          {error && <div className="banner problem">{error}</div>}
          {report.gameRunning && (
            <div className="banner warning">Enshrouded is running. Close it before changing loaders or mods.</div>
          )}

          <div className="content" key={page}>
            {page === "overview" && <Overview report={report} onGo={setPage} />}
            {page === "loaders" && <LoadersPage report={report} />}
            {page === "mods" && <ModsPage mods={report.mods} />}
          </div>
        </main>
      </div>
    </>
  );
}

function Fog() {
  return <div className="fog" aria-hidden />;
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
        <img className="welcome-logo" src={logo} alt="" width={120} height={120} />
        <h1>Shroudling</h1>
        <p className="muted">Install and manage Enshrouded mod loaders, safely.</p>
        {busy && <p className="muted">Scanning…</p>}
        {!busy && found && found.length > 1 && (
          <div className="found">
            <p>Found Enshrouded in more than one place:</p>
            {found.map((d) => (
              <button key={d} className="ghost wide mono" onClick={() => onUse(d)}>{d}</button>
            ))}
          </div>
        )}
        {!busy && found && found.length === 0 && <p className="muted">Enshrouded was not found through Steam.</p>}
        {error && <div className="banner problem inline">{error}</div>}
        <button className="big" onClick={onPick} disabled={busy}>
          <Icon name="folder" /> Choose game folder
        </button>
      </div>
    </div>
  );
}

function NavItem(props: { icon: IconName; active: boolean; onClick: () => void; label: string; badge?: number; quiet?: boolean }) {
  return (
    <button className={"nav-item" + (props.active ? " active" : "")} onClick={props.onClick}>
      <Icon name={props.icon} />
      <span className="nav-label">{props.label}</span>
      {props.badge !== undefined && <span className={"count" + (props.quiet ? " quiet" : "")}>{props.badge}</span>}
    </button>
  );
}

function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <h2>{title}</h2>
      {children && <p className="muted">{children}</p>}
    </div>
  );
}

const HEADLINE = {
  problem: "Something needs fixing",
  warning: "Working, with a few things to know",
  ok: "Everything looks good",
} as const;

function Overview({ report, onGo }: { report: Report; onGo: (p: Page) => void }) {
  const installed = report.loaders.filter((l) => l.installed);
  const worst: keyof typeof HEADLINE =
    report.findings.some((f) => f.level === "problem")
      ? "problem"
      : report.findings.some((f) => f.level === "warning")
        ? "warning"
        : "ok";

  return (
    <>
      <section className={"hero " + worst}>
        <div className="hero-glow" />
        <div className="hero-text">
          <span className="eyebrow">
            <Icon name={worst === "ok" ? "check" : worst === "warning" ? "alert" : "x"} />
            {worst === "ok" ? "All clear" : worst === "warning" ? "Heads up" : "Problem"}
          </span>
          <h2>{HEADLINE[worst]}</h2>
          <div className="stats">
            <Stat n={installed.length} label={installed.length === 1 ? "loader" : "loaders"} />
            <Stat n={report.mods.length} label={report.mods.length === 1 ? "mod" : "mods"} />
            <Stat n={report.slots.length} label={report.slots.length === 1 ? "DLL name used" : "DLL names used"} />
          </div>
        </div>
        <div className="hero-loaders">
          {installed.map((l) => (
            <button key={l.id} className="chip" style={tone(l.id)} onClick={() => onGo("loaders")}>
              <span className="swatch" />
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
      <SlotBoard slots={report.slots} loaders={report.loaders} />
    </>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <span className="stat">
      <b>{n}</b> {label}
    </span>
  );
}

const FINDING_ICON = { info: "info", warning: "alert", problem: "x" } as const;

function FindingRow({ f }: { f: Finding }) {
  return (
    <div className={"finding " + f.level}>
      <span className="finding-icon">
        <Icon name={FINDING_ICON[f.level]} />
      </span>
      <div>
        <div className="finding-title">{f.title}</div>
        <div className="muted">{f.detail}</div>
      </div>
    </div>
  );
}

const LOAD_LABEL = { always: "Always loaded", tested: "Loads (tested)", uncertain: "Not on its own" } as const;

const KIND_TONE: Partial<Record<DllKind, string>> = {
  "shroud-forge": "shroud-forge",
  eml: "eml",
  greeneye: "greeneye",
  ual: "ual",
  "vortex-chain-host": "vortex-chain",
};

function SlotBoard({ slots, loaders }: { slots: Slot[]; loaders: Loader[] }) {
  if (slots.length === 0) return <p className="muted">No loader DLLs next to enshrouded.exe.</p>;
  const sfVersion = loaders.find((l) => l.id === "shroud-forge")?.version;
  return (
    <div className="slots">
      {slots.map((s) => {
        const kind = s.info?.kind ?? "unknown";
        const version = s.info?.version ?? (kind === "shroud-forge" ? shortVersion(sfVersion ?? null) : null);
        return (
          <div key={s.file} className="slot" style={tone(KIND_TONE[kind])}>
            <div className="slot-file">
              <span className="mono">{s.file}</span>
              {s.isLink && <span className="tag warn">link</span>}
              {version && <span className="slot-version">{version}</span>}
            </div>
            <div className="slot-owner">
              <span className="swatch" />
              {s.error ? <span className="bad">{s.error}</span> : KIND_LABEL[kind]}
            </div>
            <div className={"slot-load " + s.loadedByGame}>
              <Icon name={s.loadedByGame === "uncertain" ? "alert" : "check"} />
              {LOAD_LABEL[s.loadedByGame]}
            </div>
          </div>
        );
      })}
    </div>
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
  const sorted = [...report.loaders].sort((a, b) => Number(b.installed) - Number(a.installed));
  return (
    <>
      <PageHead title="Loaders">Each loader starts a different kind of mod.</PageHead>
      <div className="cards">
        {sorted.map((l) => (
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
    <div className={"card loader " + state} style={tone(l.id)}>
      <div className="card-head">
        <h4>
          <span className="swatch" />
          {l.name}
        </h4>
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
  const [filter, setFilter] = useState<ModLoader | "all">("all");
  if (mods.length === 0) {
    return (
      <>
        <PageHead title="Mods" />
        <p className="muted">No mods found.</p>
      </>
    );
  }
  const used = [...new Set(mods.map((m) => m.loader))];
  const shown = filter === "all" ? mods : mods.filter((m) => m.loader === filter);
  return (
    <>
      <PageHead title="Mods">Every mod Shroudling found, and which loader starts it.</PageHead>
      {used.length > 1 && (
        <div className="filters">
          <button className={"filter" + (filter === "all" ? " on" : "")} onClick={() => setFilter("all")}>
            All <span className="muted">{mods.length}</span>
          </button>
          {used.map((id) => (
            <button key={id} style={tone(id)} className={"filter" + (filter === id ? " on" : "")} onClick={() => setFilter(id)}>
              <span className="swatch" />
              {MOD_LOADER_LABEL[id]} <span className="muted">{mods.filter((m) => m.loader === id).length}</span>
            </button>
          ))}
        </div>
      )}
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
          {shown.map((m) => (
            <tr key={m.path}>
              <td className="mod-name">{m.name}</td>
              <td className="muted">{m.version ?? "—"}</td>
              <td>
                <span className="pill" style={tone(m.loader)}>
                  <span className="swatch" />
                  {MOD_LOADER_LABEL[m.loader]}
                </span>
              </td>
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
