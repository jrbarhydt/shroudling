import { useState, type CSSProperties } from "react";
import { launchGame, openWebsite, showInExplorer } from "./api";
import backdrop from "./assets/backdrop.jpg";
import logo from "./assets/logo.png";
import { LOADER_ABOUT, LOADER_HOME, counts, modStatus, modsStartedBy } from "./derive";
import { Icon, type IconName } from "./icons";
import { shortVersion } from "./modlist";
import { DEFAULT_LOOK, type FixIconId, type HomeLook, type TitleTracking } from "./StyleLab";
import { KIND_LABEL, MOD_LOADER_LABEL, type Finding, type Loader, type ModLoader, type Report } from "./types";
import { Chip } from "./ui";

const TRACKING_EM: Record<TitleTracking, string> = {
  tight: "-0.02em",
  normal: "0.01em",
  wide: "0.08em",
  epic: "0.18em",
};

export type AdvancedPage = "mods" | "loaders" | "fixes" | "backups" | "settings";
export const ADVANCED_PAGES: AdvancedPage[] = ["mods", "loaders", "fixes", "backups", "settings"];

const NAV: { page: AdvancedPage; label: string; icon: IconName }[] = [
  { page: "mods", label: "Mods", icon: "mods" },
  { page: "loaders", label: "Loaders", icon: "loaders" },
  { page: "fixes", label: "Fixes", icon: "fixes" },
  { page: "backups", label: "Backups", icon: "backups" },
  { page: "settings", label: "Settings", icon: "settings" },
];

export function Advanced(props: {
  report: Report;
  dir: string;
  page: AdvancedPage;
  busy: boolean;
  look?: HomeLook;
  onPlay?: () => Promise<void>;
  onError: (message: string) => void;
  onPage: (p: AdvancedPage) => void;
  onBack: () => void;
  onChangeFolder: () => void;
  onRescan: () => void;
  onFix: (finding: Finding) => Promise<void>;
  onFixAll: () => Promise<void>;
}) {
  const { report, page, onPage, onPlay, onError } = props;
  const [starting, setStarting] = useState(false);
  const look = props.look ?? DEFAULT_LOOK;
  const problems = counts(report).problems;

  const play = async () => {
    setStarting(true);
    try {
      await (onPlay ? onPlay() : launchGame());
    } catch (e) {
      onError(String(e));
    }
    window.setTimeout(() => setStarting(false), 6000);
  };
  const isGrad = look.titleColor.startsWith("gradient-");
  const titleStyle: CSSProperties = {
    fontFamily: look.titleFont,
    fontSize: `${look.advTitleSize}px`,
    letterSpacing: TRACKING_EM[look.titleTracking],
    textTransform: look.titleUppercase ? "uppercase" : undefined,
    color: isGrad ? undefined : look.titleColor,
  };
  const subStyle: CSSProperties = {
    color: look.subtitleColor,
    fontSize: `${look.advSubSize}px`,
  };

  return (
    <div className="advanced" style={{ gridTemplateRows: `${look.advBandHeight}px 1fr` }}>
      <header className={"band adv-" + look.advLayout} style={{ backgroundImage: `url(${backdrop})` }} data-tauri-drag-region>
        <div className="band-brand">
          <img src={logo} alt="" width={look.advLogoSize} height={look.advLogoSize} />
          <div className="band-copy">
            <span className={"hero-title-text" + (isGrad ? " " + look.titleColor : "")} style={titleStyle}>
              Shroudling
            </span>
            {look.advShowSub && look.subtitleText.trim() && (
              <p className={"home-subtitle style-" + look.subtitleStyle} style={subStyle}>
                {look.subtitleText}
              </p>
            )}
          </div>
        </div>
      </header>
      <nav className="side">
        <button className="nav-item back" onClick={props.onBack}>
          <Icon name="back" /> Back to home
        </button>
        {NAV.map((n) => (
          <button key={n.page} className={"nav-item" + (page === n.page ? " active" : "")} onClick={() => onPage(n.page)}>
            <Icon name={n.page === "fixes" ? look.fixIcon : n.icon} />
            <span className="nav-label">{n.label}</span>
            {n.page === "fixes" && problems > 0 && <span className="badge">{problems}</span>}
          </button>
        ))}
        <button className="primary side-play" onClick={play} disabled={starting || report.gameRunning}>
          <Icon name={look.playIcon === "enshrouded" ? "enshrouded" : "play"} />
          {report.gameRunning ? "Playing" : starting ? "Starting" : "Play"}
        </button>
      </nav>
      <main className="page" key={page}>
        {page === "mods" && <ModsPage report={report} dir={props.dir} />}
        {page === "loaders" && <LoadersPage report={report} />}
        {page === "fixes" && <FixesPage findings={report.findings} fixIcon={look.fixIcon} onFix={props.onFix} onFixAll={props.onFixAll} />}
        {page === "backups" && <BackupsPage />}
        {page === "settings" && <SettingsPage {...props} />}
      </main>
    </div>
  );
}

function ModsPage({ report, dir }: { report: Report; dir: string }) {
  const [filter, setFilter] = useState<ModLoader | "all">("all");
  const [search, setSearch] = useState("");
  const mods = report.mods;
  const used = [...new Set(mods.map((m) => m.loader))];
  const q = search.trim().toLowerCase();
  const shown = mods.filter(
    (m) => (filter === "all" || m.loader === filter) && (!q || m.name.toLowerCase().includes(q) || m.path.toLowerCase().includes(q)),
  );

  return (
    <>
      <div className="page-head">
        <h1>Mods</h1>
        <button className="soft" onClick={() => showInExplorer(dir + "\\enshrouded.exe")}>
          <Icon name="folder" /> Open game folder
        </button>
      </div>
      {mods.length === 0 ? (
        <p className="empty">No mods found yet. Mods you install with Vortex or by hand show up here.</p>
      ) : (
        <>
          <label className="search">
            <Icon name="search" />
            <input id="mod-search" placeholder="Search mods" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          {used.length > 1 && (
            <div className="filters">
              <button className={"filter" + (filter === "all" ? " on" : "")} onClick={() => setFilter("all")}>
                All <span>{mods.length}</span>
              </button>
              {used.map((id) => (
                <button key={id} className={"filter" + (filter === id ? " on" : "")} onClick={() => setFilter(id)}>
                  {MOD_LOADER_LABEL[id]} <span>{mods.filter((m) => m.loader === id).length}</span>
                </button>
              ))}
            </div>
          )}
          <table className="table">
            <thead>
              <tr>
                <th>Mod</th>
                <th>Version</th>
                <th>Loader</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => {
                const s = modStatus(m);
                return (
                  <tr key={m.path}>
                    <td>
                      <div className="mod-name">{m.name}</div>
                      <div className="mono muted">{m.path}</div>
                    </td>
                    <td className="muted">{m.version ?? "—"}</td>
                    <td>
                      <Chip>{MOD_LOADER_LABEL[m.loader]}</Chip>
                    </td>
                    <td>
                      <Chip tone={s.tone}>{s.label}</Chip>
                    </td>
                  </tr>
                );
              })}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={4} className="muted">No mods match.</td>
                </tr>
              )}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}

const LOAD_NOTE = { always: null, tested: null, uncertain: "Only loads because another loader is installed" } as const;

function LoadersPage({ report }: { report: Report }) {
  const installed = report.loaders.filter((l) => l.installed);
  const others = report.loaders.filter((l) => !l.installed);
  const sfVersion = report.loaders.find((l) => l.id === "shroud-forge")?.version ?? null;
  return (
    <>
      <div className="page-head">
        <h1>Loaders</h1>
      </div>
      <p className="lede">Loaders start your mods. Each one takes the name of a Windows file the game loads.</p>
      <div className="cards">
        {installed.map((l) => (
          <LoaderCard key={l.id} l={l} mods={modsStartedBy(l, report.mods)} />
        ))}
      </div>
      {others.length > 0 && (
        <p className="also">
          Not installed:{" "}
          {others.map((l, i) => (
            <span key={l.id}>
              {i > 0 && ", "}
              {LOADER_HOME[l.name] ? (
                <button className="link" onClick={() => openWebsite(LOADER_HOME[l.name])}>{l.name}</button>
              ) : (
                l.name
              )}
            </span>
          ))}
        </p>
      )}

      <h2 className="section">File names</h2>
      {report.slots.length === 0 ? (
        <p className="empty">No loader files next to enshrouded.exe.</p>
      ) : (
        <div className="slots">
          <div className="slot exe">
            <Icon name="file" />
            <span className="mono">enshrouded.exe</span>
          </div>
          {report.slots.map((s) => {
            const kind = s.info?.kind ?? "unknown";
            const version = s.info?.version ?? (kind === "shroud-forge" ? shortVersion(sfVersion) : null);
            const note = s.error ?? LOAD_NOTE[s.loadedByGame];
            return (
              <div key={s.file} className={"slot" + (note ? " warn" : "")} title={version ? `Version ${version}` : undefined}>
                <span className="mono">{s.file}</span>
                <Chip tone={note ? "warn" : "plain"}>{KIND_LABEL[kind]}</Chip>
                {note && <span className="slot-note">{note}</span>}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function LoaderCard({ l, mods }: { l: Loader; mods: number }) {
  return (
    <div className="card">
      <div className="card-head">
        <h3>
          {l.name} <span className="muted">{shortVersion(l.version)}</span>
        </h3>
        <Chip tone={l.complete ? "ok" : "warn"}>{l.complete ? "Installed" : "Incomplete"}</Chip>
      </div>
      <p className="muted">{LOADER_ABOUT[l.id]}</p>
      <dl className="facts">
        {l.id !== "eml" && (
          <>
            <dt>Starts</dt>
            <dd>{mods === 1 ? "1 mod" : `${mods} mods`}</dd>
          </>
        )}
        <dt>Uses</dt>
        <dd className="mono">{l.files.join(", ")}</dd>
      </dl>
      {l.notes.map((n) => (
        <p key={n} className="note">{n}</p>
      ))}
      {LOADER_HOME[l.name] && (
        <button className="link" onClick={() => openWebsite(LOADER_HOME[l.name])}>
          Official page
        </button>
      )}
    </div>
  );
}

const FINDING_ICON = { problem: "x", warning: "alert", info: "info" } as const;

function FixesPage(props: {
  findings: Finding[];
  fixIcon: FixIconId;
  onFix: (finding: Finding) => Promise<void>;
  onFixAll: () => Promise<void>;
}) {
  const { findings, fixIcon, onFix, onFixAll } = props;
  const [fixing, setFixing] = useState<string | "all" | null>(null);

  const runOne = async (f: Finding) => {
    const key = f.code + f.title;
    setFixing(key);
    try {
      await onFix(f);
    } finally {
      setFixing(null);
    }
  };

  const runAll = async () => {
    setFixing("all");
    try {
      await onFixAll();
    } finally {
      setFixing(null);
    }
  };

  return (
    <>
      <div className="page-head">
        <h1>Fixes</h1>
        {findings.length > 0 && (
          <button className="primary" onClick={runAll} disabled={fixing !== null}>
            <Icon name={fixing === "all" ? "refresh" : fixIcon} className={fixing === "all" ? "spin" : ""} />
            {fixing === "all" ? "Fixing…" : "Fix all"}
          </button>
        )}
      </div>
      {findings.length === 0 ? (
        <p className="empty">Nothing to fix. Your loaders and mods look right.</p>
      ) : (
        <>
          <p className="lede">Click an item to fix it individually, or fix everything at once.</p>
          <div className="findings">
            {findings.map((f) => {
              const key = f.code + f.title;
              const busy = fixing === "all" || fixing === key;
              return (
                <button
                  key={key}
                  type="button"
                  className={"finding " + f.level}
                  onClick={() => runOne(f)}
                  disabled={fixing !== null}
                >
                  <Icon name={FINDING_ICON[f.level]} />
                  <div className="finding-body">
                    <div className="finding-title">{f.title}</div>
                    <p className="muted">{f.detail}</p>
                  </div>
                  <span className="finding-action">
                    {busy ? (
                      <>
                        <Icon name="refresh" className="spin" /> Fixing…
                      </>
                    ) : (
                      <>
                        <Icon name={fixIcon} /> Fix
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

function BackupsPage() {
  return (
    <>
      <div className="page-head">
        <h1>Backups</h1>
      </div>
      <div className="empty-card">
        <Icon name="backups" />
        <h3>Nothing to undo yet</h3>
        <p className="muted">
          Shroudling hasn't changed your game folder. When it does, everything it replaces is saved here first, and you can undo any change.
        </p>
      </div>
    </>
  );
}

function SettingsPage(props: { report: Report; dir: string; busy: boolean; onChangeFolder: () => void; onRescan: () => void }) {
  const v = props.report.vortex;
  const symlinks = v?.deploymentMethod?.includes("symlink");
  return (
    <>
      <div className="page-head">
        <h1>Settings</h1>
      </div>
      <div className="rows">
        <div className="row">
          <div>
            <div className="row-title">Game folder</div>
            <div className="mono muted">{props.dir}</div>
          </div>
          <div className="row-actions">
            <button className="soft" onClick={() => showInExplorer(props.dir + "\\enshrouded.exe")}>Open</button>
            <button className="soft" onClick={props.onChangeFolder}>Change</button>
          </div>
        </div>
        <div className="row">
          <div>
            <div className="row-title">Vortex</div>
            <div className="muted">
              {!v
                ? "Not used for this game."
                : symlinks
                  ? "Uses symlinks. ShroudForge can't read those. Switch Vortex to hardlinks."
                  : `Found. ${v.deployedFiles} files deployed${v.deploymentMethod?.includes("hardlink") ? " with hardlinks, which works with ShroudForge" : ""}.`}
            </div>
          </div>
          {v && <Chip tone={symlinks ? "bad" : "ok"}>{symlinks ? "Needs a change" : "OK"}</Chip>}
        </div>
        <div className="row">
          <div>
            <div className="row-title">Look again</div>
            <div className="muted">Shroudling checks the game folder whenever you come back to this window.</div>
          </div>
          <button className="soft" onClick={props.onRescan} disabled={props.busy}>
            <Icon name="refresh" className={props.busy ? "spin" : ""} /> Check now
          </button>
        </div>
      </div>
    </>
  );
}
