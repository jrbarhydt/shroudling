import { useState, type CSSProperties } from "react";
import { launchGame, openWebsite, showInExplorer } from "./api";
import backdrop from "./assets/backdrop.jpg";
import logo from "./assets/logo.png";
import { INSTALLABLE, LOADER_ABOUT, LOADER_HOME, counts, formatBytes, formatWhen, isNewer, modStatus, modsStartedBy } from "./derive";
import { undoVerb } from "./engine";
import { Icon, type IconName } from "./icons";
import { shortVersion } from "./modlist";
import { DEFAULT_LOOK, type FixIconId, type HomeLook, type TitleTracking } from "./StyleLab";
import {
  KIND_LABEL,
  MOD_LOADER_LABEL,
  type ChangeView,
  type Finding,
  type History,
  type Loader,
  type LoaderId,
  type ModLoader,
  type Offer,
  type Report,
} from "./types";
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
  offers: Offer[] | null;
  history: History | null;
  /** Which action is being prepared, e.g. "install:ual", so its button can show it. */
  preparing: string | null;
  onInstall: (id: LoaderId) => void;
  onRemove: (id: LoaderId) => void;
  onUndo: (changeId: string) => void;
  onRestoreAll: () => void;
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
        {page === "loaders" && (
          <LoadersPage report={report} offers={props.offers} preparing={props.preparing} onInstall={props.onInstall} onRemove={props.onRemove} />
        )}
        {page === "fixes" && <FixesPage findings={report.findings} fixIcon={look.fixIcon} onFix={props.onFix} onFixAll={props.onFixAll} />}
        {page === "backups" && (
          <BackupsPage history={props.history} preparing={props.preparing} onUndo={props.onUndo} onRestoreAll={props.onRestoreAll} />
        )}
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
                const s = modStatus(m, mods);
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

type LoaderActions = {
  offers: Offer[] | null;
  preparing: string | null;
  onInstall: (id: LoaderId) => void;
  onRemove: (id: LoaderId) => void;
};

function LoadersPage({ report, ...actions }: { report: Report } & LoaderActions) {
  // ShroudForge already loads the mods folder, so EML isn't offered next to it.
  const sfInstalled = report.loaders.some((l) => l.id === "shroud-forge" && l.installed);
  const canInstall = (l: Loader) => INSTALLABLE.includes(l.id) && !(l.id === "eml" && sfInstalled);
  const shown = report.loaders.filter((l) => l.installed || canInstall(l));
  const hint = (l: Loader) =>
    l.id === "kiln" && !l.installed && sfInstalled
      ? "Installing Kiln replaces ShroudForge's dinput8.dll. Kiln then runs your ShroudForge mods too, and Undo in Backups switches back."
      : null;
  const others = report.loaders.filter((l) => !l.installed && !canInstall(l));
  const sfVersion = report.loaders.find((l) => l.id === "shroud-forge")?.version ?? null;
  return (
    <>
      <div className="page-head">
        <h1>Loaders</h1>
      </div>
      <p className="lede">Loaders start your mods. Shroudling installs them from their official GitHub pages.</p>
      <div className="cards">
        {shown.map((l) => (
          <LoaderCard key={l.id} l={l} mods={modsStartedBy(l, report.mods)} hint={hint(l)} {...actions} />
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

function LoaderCard({ l, mods, hint, offers, preparing, onInstall, onRemove }: { l: Loader; mods: number; hint: string | null } & LoaderActions) {
  const installable = INSTALLABLE.includes(l.id);
  const offer = offers?.find((o) => o.id === l.id);
  const latest = offer?.latest ?? null;
  const update = l.installed && isNewer(latest, l.version);
  const busy = preparing !== null;
  const installing = preparing === "install:" + l.id;
  const removing = preparing === "remove:" + l.id;

  const chip = !l.installed ? (
    <Chip tone="off">Not installed</Chip>
  ) : !l.complete ? (
    <Chip tone="warn">Incomplete</Chip>
  ) : update ? (
    <Chip tone="warn">Update available</Chip>
  ) : installable && latest ? (
    <Chip tone="ok">Up to date</Chip>
  ) : (
    <Chip tone="ok">Installed</Chip>
  );

  return (
    <div className="card">
      <div className="card-head">
        <h3>
          {l.name} <span className="muted">{shortVersion(l.version)}</span>
        </h3>
        {chip}
      </div>
      <p className="muted">{LOADER_ABOUT[l.id]}</p>
      {l.installed ? (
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
      ) : (
        mods > 0 && <p>{mods === 1 ? "1 mod needs it." : `${mods} mods need it.`}</p>
      )}
      {l.notes.map((n) => (
        <p key={n} className="note">{n}</p>
      ))}
      {hint && <p className="note">{hint}</p>}
      {installable && offer?.error && <p className="muted small">Couldn't check for updates. {offer.error}</p>}
      <div className="card-actions">
        {installable && (!l.installed || !l.complete || update) && (
          <button className="primary small" onClick={() => onInstall(l.id)} disabled={busy}>
            {installing ? (
              <>
                <Icon name="refresh" className="spin" /> Downloading…
              </>
            ) : update ? (
              `Update to ${shortVersion(latest)}`
            ) : l.installed ? (
              "Repair"
            ) : (
              `Install${latest ? " " + shortVersion(latest) : ""}`
            )}
          </button>
        )}
        {installable && l.installed && (
          <button className="soft small" onClick={() => onRemove(l.id)} disabled={busy}>
            {removing ? <Icon name="refresh" className="spin" /> : null} Remove
          </button>
        )}
        {LOADER_HOME[l.name] && (
          <button className="link" onClick={() => openWebsite(LOADER_HOME[l.name])}>
            Official page
          </button>
        )}
      </div>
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

  const runOne = async (f: Finding, key: string) => {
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

  const fixable = findings.filter((f) => f.fixable).length;

  return (
    <>
      <div className="page-head">
        <h1>Fixes</h1>
        {fixable > 1 && (
          <button className="primary" onClick={runAll} disabled={fixing !== null}>
            <Icon name={fixing === "all" ? "refresh" : fixIcon} className={fixing === "all" ? "spin" : ""} />
            {fixing === "all" ? "Getting ready…" : `Fix all ${fixable}`}
          </button>
        )}
      </div>
      {findings.length === 0 ? (
        <p className="empty">Nothing to fix. Your loaders and mods look right.</p>
      ) : (
        <>
          <p className="lede">
            {fixable > 0
              ? "Shroudling can fix the ones with a Fix button. You see every change first, and can undo it in Backups. The rest say what to do."
              : "Shroudling can't fix these for you yet. Each one says what to do."}
          </p>
          <div className="findings">
            {findings.map((f) => {
              const key = f.code + (f.subject ?? "") + f.title;
              const busy = fixing === "all" || fixing === key;
              const body = (
                <>
                  <Icon name={FINDING_ICON[f.level]} />
                  <div className="finding-body">
                    <div className="finding-title">{f.title}</div>
                    <p className="muted">{f.detail}</p>
                  </div>
                </>
              );
              if (!f.fixable) {
                return (
                  <div key={key} className={"finding " + f.level}>
                    {body}
                  </div>
                );
              }
              return (
                <button key={key} type="button" className={"finding fixable " + f.level} onClick={() => runOne(f, key)} disabled={fixing !== null}>
                  {body}
                  <span className="finding-action">
                    {busy ? (
                      <>
                        <Icon name="refresh" className="spin" /> Getting ready…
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

function BackupsPage(props: { history: History | null; preparing: string | null; onUndo: (id: string) => void; onRestoreAll: () => void }) {
  const { history, preparing, onUndo, onRestoreAll } = props;
  const [open, setOpen] = useState<string | null>(null);
  const changes = history?.changes ?? [];
  const anyLeft = changes.some((c) => c.status !== "rolled-back");

  return (
    <>
      <div className="page-head">
        <h1>Backups</h1>
      </div>
      {!history ? (
        <p className="empty">Reading the log…</p>
      ) : changes.length === 0 ? (
        <div className="empty-card">
          <Icon name="backups" />
          <h3>Nothing to undo yet</h3>
          <p className="muted">
            Shroudling hasn't changed your game folder. When it does, everything it replaces is saved here first, and you can undo any change.
          </p>
        </div>
      ) : (
        <>
          <p className="lede">
            Every file Shroudling replaces or removes is saved here first. {formatBytes(history.bytes)} in{" "}
            <button className="link" onClick={() => showInExplorer(history.folder)}>
              the backups folder
            </button>
            .
          </p>
          <ol className="timeline">
            {changes.map((c) => (
              <ChangeRow
                key={c.id}
                c={c}
                open={open === c.id}
                onToggle={() => setOpen(open === c.id ? null : c.id)}
                busy={preparing !== null}
                undoing={preparing === "undo:" + c.id}
                onUndo={() => onUndo(c.id)}
              />
            ))}
          </ol>
          {anyLeft && (
            <button className="soft restore-all" onClick={onRestoreAll} disabled={preparing !== null}>
              {preparing === "restore-all" && <Icon name="refresh" className="spin" />}
              Put my game folder back to how it was before Shroudling
            </button>
          )}
        </>
      )}
    </>
  );
}

const STEP_DONE = (s: ChangeView["steps"][number]) => (!s.before ? "Added" : !s.after ? "Removed" : "Replaced");

function ChangeRow(props: { c: ChangeView; open: boolean; onToggle: () => void; busy: boolean; undoing: boolean; onUndo: () => void }) {
  const { c, open } = props;
  const n = c.steps.length;
  const canUndo = c.status !== "rolled-back" && !c.undone;
  const chip =
    c.status === "rolled-back" ? (
      <Chip tone="off">Nothing changed</Chip>
    ) : c.status !== "done" ? (
      <Chip tone="warn">Didn't finish</Chip>
    ) : c.undone ? (
      <Chip tone="off">Undone</Chip>
    ) : null;

  return (
    <li className={"change" + (open ? " open" : "") + (canUndo ? "" : " past")}>
      <div className="change-head">
        <button className="change-toggle" onClick={props.onToggle} aria-expanded={open}>
          <span className="change-when">{formatWhen(c.time)}</span>
          <span className="change-title">{c.title}</span>
          <span className="muted">{n === 1 ? "1 file" : `${n} files`}</span>
        </button>
        {chip}
        {canUndo && (
          <button className="soft small" onClick={props.onUndo} disabled={props.busy}>
            {props.undoing && <Icon name="refresh" className="spin" />}
            {undoVerb(c)}
          </button>
        )}
      </div>
      {open && (
        <div className="change-body">
          {c.error && <p className="said bad">{c.error}</p>}
          <ul className="change-files">
            {c.steps.map((s, i) => (
              <li key={s.path}>
                <Icon name={c.unchanged[i] ? "check" : "alert"} className={c.unchanged[i] ? "ok" : "warn"} />
                <span className="mono">{s.path}</span>
                <span className="muted">
                  {STEP_DONE(s)}
                  {(s.after ?? s.before)?.what ? ` · ${(s.after ?? s.before)?.what}` : ""}
                </span>
                <span className={c.unchanged[i] ? "ok-text" : "warn-text"}>{c.unchanged[i] ? "Unchanged since" : "Changed since"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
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
