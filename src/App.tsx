import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { findGame, inApp, isGameRunning, pickFolder, scanGame } from "./api";
import { ADVANCED_PAGES, Advanced, type AdvancedPage } from "./Advanced";
import backdrop from "./assets/backdrop.jpg";
import { PasteDialog, PlanDialog, ShareDialog } from "./Dialogs";
import { realEngine, undoVerb, type Engine } from "./engine";
import { Home } from "./Home";
import { Icon } from "./icons";
import logo from "./assets/logo.png";
import { createMockEngine } from "./mockEngine";
import { getMockPreset, MOCK_PRESETS, SAMPLE_FRIEND_LIST, type MockPresetId } from "./mock";
import { HEADER } from "./modlist";
import { DEFAULT_LOOK, getAccentDown, getPalette, StyleStudio, type HomeLook } from "./StyleLab";
import type { Finding, History, LoaderId, Offer, Plan, Report } from "./types";
import { TitleBar } from "./ui";
import "@fontsource-variable/inter";
import "@fontsource-variable/syne";
import "./App.css";

const SAVED_DIR = "shroudling.gameDir";
const IS_DEV = import.meta.env.DEV;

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

// The hash names the screen: "" for home, or an Advanced page like "#mods".
type View = "home" | AdvancedPage;
function viewFromHash(): View {
  const h = window.location.hash.slice(1) as AdvancedPage;
  return ADVANCED_PAGES.includes(h) ? h : "home";
}

type Modal = { kind: "share" } | { kind: "paste"; text: string | null } | { kind: "plan"; plan: Plan } | null;

/** A short "done" message, with a way to undo what was just done. */
type Notice = { text: string; changeId: string; verb: "Undo" | "Redo" };

export default function App() {
  const [dir, setDir] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setViewState] = useState<View>(viewFromHash);
  const [lastPage, setLastPage] = useState<AdvancedPage>("mods");
  const [found, setFound] = useState<string[] | null>(null);
  const [modal, setModal] = useState<Modal>(window.location.hash === "#share" ? { kind: "share" } : null);
  const [mockId, setMockId] = useState<MockPresetId | null>(null);
  const [failFixes, setFailFixes] = useState(false);
  const [look, setLook] = useState<HomeLook>(DEFAULT_LOOK);
  const [labOpen, setLabOpen] = useState(false);
  const scanning = useRef(false);
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [changeLog, setChangeLog] = useState<History | null>(null);
  const [preparing, setPreparing] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const reportRef = useRef(report);
  reportRef.current = report;
  const failFixesRef = useRef(failFixes);
  failFixesRef.current = failFixes;

  // The real engine changes the game folder through Rust. Dev presets and the browser preview get a pretend one.
  const engine = useMemo<Engine | null>(() => {
    if (!dir) return null;
    if (mockId || !inApp) return createMockEngine(() => reportRef.current!, setReport, () => failFixesRef.current);
    return realEngine(dir);
  }, [dir, mockId]);

  const setView = (v: View) => {
    setViewState(v);
    if (v !== "home") setLastPage(v);
    history.replaceState(null, "", v === "home" ? window.location.pathname : "#" + v);
  };

  const applyMock = useCallback((id: MockPresetId) => {
    const preset = getMockPreset(id);
    setMockId(id);
    setError(null);
    setBusy(false);
    if (preset.report) {
      setReport(preset.report);
      setDir(preset.report.gameDir);
    } else {
      setReport(null);
      setDir(null);
      setFound(preset.found ?? []);
    }
  }, []);

  const load = useCallback(async (target: string, quiet = false): Promise<boolean> => {
    if (scanning.current) return false;
    scanning.current = true;
    if (!quiet) setBusy(true);
    try {
      const r = await scanGame(target);
      setReport(r);
      setDir(target);
      saveDir(target);
      setError(null);
      return true;
    } catch (e) {
      if (!quiet) setError(String(e));
      return false;
    } finally {
      scanning.current = false;
      setBusy(false);
    }
  }, []);

  const detectReal = useCallback(async () => {
    setMockId(null);
    const remembered = savedDir();
    if (remembered) {
      const ok = await load(remembered);
      if (ok) return;
    }
    const dirs = await findGame();
    if (dirs.length === 1) {
      await load(dirs[0]);
    } else if (dirs.length === 0 && IS_DEV) {
      applyMock("showcase");
    } else {
      setReport(null);
      setDir(null);
      setFound(dirs);
    }
  }, [applyMock, load]);

  useEffect(() => {
    if (!inApp && IS_DEV) {
      applyMock(window.location.hash === "#welcome" ? "welcome-none" : "showcase");
      return;
    }
    detectReal();
  }, [applyMock, detectReal]);

  // Look again whenever the user comes back to the window, so it never shows stale facts.
  useEffect(() => {
    if (!dir || mockId) return;
    const again = () => load(dir, true);
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [dir, mockId, load]);

  // Notice the game starting and closing while the window is in the background, so Play turns into
  // "Playing" and back. Asking costs one file check; a full look only happens when the answer changes.
  useEffect(() => {
    if (!dir || mockId || !inApp) return;
    const id = window.setInterval(async () => {
      const running = await isGameRunning(dir).catch(() => null);
      if (running !== null && running !== reportRef.current?.gameRunning) load(dir, true);
    }, 3000);
    return () => window.clearInterval(id);
  }, [dir, mockId, load]);

  // Sync Style Studio theme variables across Home, Advanced, and Dialogs.
  useEffect(() => {
    if (!IS_DEV) return;
    const root = document.documentElement;
    const s = root.style;
    const p = getPalette(look.palette);
    s.setProperty("--night", p.night);
    s.setProperty("--panel", p.panel);
    s.setProperty("--raised", p.raised);
    s.setProperty("--line", p.line);
    s.setProperty("--ember", look.accentColor);
    s.setProperty("--ember-down", getAccentDown(look.accentColor));
    s.setProperty("--mist", look.mutedColor);
    s.setProperty("--heading-font", look.headingFont === "display" ? "var(--font-display)" : "var(--font-body)");
    s.setProperty("--heading-color", look.headingColor);
    s.setProperty("--card-heading-font", look.cardHeadingFont === "display" ? "var(--font-display)" : "var(--font-body)");
    s.setProperty("--card-heading-color", look.cardHeadingColor);
    s.setProperty("--radius", `${look.radius}px`);
    root.dataset.borders = look.surfaceBorder;
    root.dataset.density = look.density;
  }, [look]);

  // Ctrl+V anywhere on Home with a mod list in the clipboard opens it straight away.
  useEffect(() => {
    if (view !== "home" || modal) return;
    const paste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData("text") ?? "";
      if (text.trim().toLowerCase().startsWith(HEADER.toLowerCase())) setModal({ kind: "paste", text });
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [view, modal]);

  const choose = async () => {
    if (mockId) {
      applyMock("showcase");
      return;
    }
    const picked = await pickFolder();
    if (picked) load(picked);
  };

  const rescan = () => {
    if (mockId) {
      setBusy(true);
      window.setTimeout(() => setBusy(false), 450);
      return;
    }
    if (dir) load(dir);
  };

  const playMock = async () => {
    await new Promise((r) => window.setTimeout(r, 700));
    setReport((prev) => (prev ? { ...prev, gameRunning: true } : prev));
  };


  // A new folder or preset starts with a fresh log and update check.
  useEffect(() => {
    setOffers(null);
    setChangeLog(null);
    setNotice(null);
  }, [engine]);

  // Ask GitHub for the latest loader versions once, when the Loaders page is first opened.
  useEffect(() => {
    if (!engine || view !== "loaders" || offers) return;
    let live = true;
    engine.offers().then((o) => live && setOffers(o), () => live && setOffers([]));
    return () => {
      live = false;
    };
  }, [engine, view, offers]);

  const refreshHistory = useCallback(async () => {
    if (!engine) return;
    try {
      setChangeLog(await engine.history());
    } catch (e) {
      setError(String(e));
    }
  }, [engine]);

  useEffect(() => {
    if (view === "backups") refreshHistory();
  }, [view, refreshHistory]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 10_000);
    return () => window.clearTimeout(t);
  }, [notice]);

  /** Builds a plan (downloading if needed) and shows it. Nothing changes until it is confirmed. */
  const prepare = async (key: string, make: (e: Engine) => Promise<Plan>) => {
    if (!engine || preparing) return;
    setPreparing(key);
    setError(null);
    setNotice(null);
    try {
      setModal({ kind: "plan", plan: await make(engine) });
    } catch (e) {
      setError(String(e));
    } finally {
      setPreparing(null);
    }
  };

  const confirmPlan = async (plan: Plan) => {
    if (!engine || !dir) return;
    try {
      const change = await engine.apply(plan);
      setModal(null);
      setNotice({ text: change.title + ".", changeId: change.id, verb: undoVerb(change) });
    } finally {
      // Look again either way: a failed change may still have been logged.
      if (!mockId && inApp) await load(dir, true);
      await refreshHistory();
    }
  };

  const fixOne = (finding: Finding) => prepare("fix:" + finding.code + (finding.subject ?? ""), (e) => e.planFixes([finding]));

  /** Previews fixing everything Shroudling can fix. False when nothing can be, so the caller can show the list. */
  const fixAll = async (): Promise<boolean> => {
    const fixable = report?.findings.filter((f) => f.fixable) ?? [];
    if (fixable.length === 0) return false;
    await prepare("fix-all", (e) => e.planFixes(fixable));
    return true;
  };

  const install = (id: LoaderId) => prepare("install:" + id, (e) => e.planInstall(id));
  const remove = (id: LoaderId) => prepare("remove:" + id, (e) => e.planRemove(id));
  const undo = (changeId: string) => prepare("undo:" + changeId, (e) => e.planUndo(changeId));
  const restoreAll = () => prepare("restore-all", (e) => e.planRestoreAll());

  const closeModal = useCallback(() => setModal(null), []);

  const openSampleCompare = () => {
    if (!report) applyMock("showcase");
    setModal({ kind: "paste", text: SAMPLE_FRIEND_LIST });
  };

  const openStyleStudio = () => {
    if (!report) applyMock("showcase");
    setLabOpen((o) => !o);
  };

  const devDock = IS_DEV ? (
    <DevDock
      mockId={mockId}
      failFixes={failFixes}
      onToggleFailFixes={() => setFailFixes((f) => !f)}
      labOpen={labOpen}
      onToggleLab={openStyleStudio}
      onPreset={applyMock}
      onLive={inApp ? () => { setMockId(null); setReport(null); setDir(null); findGame().then((d) => { setFound(d); if (d.length === 1) load(d[0]); }); } : undefined}
      onSampleCompare={openSampleCompare}
      onSampleError={() => setError("Could not read mods\\broken-mod: Access is denied (mock error).")}
    />
  ) : null;

  if (!report || !dir) {
    return (
      <>
        <TitleBar />
        <Welcome
          found={found}
          busy={busy}
          error={error}
          onPick={choose}
          onUse={(d) => (mockId ? applyMock("showcase") : load(d))}
        />
        {devDock}
      </>
    );
  }

  return (
    <>
      <TitleBar />
      {view === "home" ? (
        <Home
          report={report}
          look={IS_DEV ? look : undefined}
          onPlay={mockId ? playMock : undefined}
          onFixAll={fixAll}
          onAdvanced={(page) => setView(page ?? lastPage)}
          onShare={() => setModal({ kind: "share" })}
          onPaste={() => setModal({ kind: "paste", text: null })}
          onError={setError}
        />
      ) : (
        <Advanced
          report={report}
          dir={dir}
          page={view}
          busy={busy}
          look={IS_DEV ? look : undefined}
          onPlay={mockId ? playMock : undefined}
          onError={setError}
          onPage={setView}
          onBack={() => setView("home")}
          onChangeFolder={choose}
          onRescan={rescan}
          onFix={fixOne}
          onFixAll={async () => { await fixAll(); }}
          offers={offers}
          history={changeLog}
          preparing={preparing}
          onInstall={install}
          onRemove={remove}
          onUndo={undo}
          onRestoreAll={restoreAll}
        />
      )}

      {error && (
        <div className="toast bad" role="alert">
          <Icon name="x" />
          <span>{error}</span>
          <button className="icon-button" onClick={() => setError(null)} aria-label="Dismiss">
            <Icon name="close" />
          </button>
        </div>
      )}

      {notice && !error && (
        <div className="toast ok" role="status">
          <Icon name="check" />
          <span>{notice.text}</span>
          <button className="link" onClick={() => undo(notice.changeId)} disabled={preparing !== null}>
            {notice.verb}
          </button>
          <button className="icon-button" onClick={() => setNotice(null)} aria-label="Dismiss">
            <Icon name="close" />
          </button>
        </div>
      )}

      {modal?.kind === "plan" && <PlanDialog plan={modal.plan} gameRunning={report.gameRunning} onConfirm={confirmPlan} onClose={closeModal} />}
      {modal?.kind === "share" && <ShareDialog report={report} onClose={closeModal} />}
      {modal?.kind === "paste" && <PasteDialog report={report} initial={modal.text} onClose={closeModal} />}
      {IS_DEV && <StyleStudio open={labOpen} look={look} onChange={setLook} onClose={() => setLabOpen(false)} />}
      {devDock}
    </>
  );
}

function DevDock(props: {
  mockId: MockPresetId | null;
  failFixes: boolean;
  onToggleFailFixes: () => void;
  labOpen: boolean;
  onToggleLab: () => void;
  onPreset: (id: MockPresetId) => void;
  onLive?: () => void;
  onSampleCompare: () => void;
  onSampleError: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        setHidden((h) => !h);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (hidden) return null;
  const active = props.mockId ? getMockPreset(props.mockId).label : "Live";

  return (
    <div className="dev-dock">
      {open && (
        <div className="dev-panel" role="region" aria-label="Mock data switcher">
          <div className="dev-head">
            <span>Mock data</span>
            <button className="icon-button" onClick={() => setOpen(false)} aria-label="Close mock switcher">
              <Icon name="close" />
            </button>
          </div>
          <div className="dev-list">
            {MOCK_PRESETS.map((p) => (
              <button
                key={p.id}
                className={"dev-item" + (props.mockId === p.id ? " on" : "")}
                title={p.hint}
                onClick={() => props.onPreset(p.id)}
              >
                <span>{p.label}</span>
                {props.mockId === p.id && <Icon name="check" />}
              </button>
            ))}
            {props.onLive && (
              <button
                className={"dev-item" + (props.mockId === null ? " on" : "")}
                title="Scan the real filesystem via Rust"
                onClick={props.onLive}
              >
                <span>Live (real disk)</span>
                {props.mockId === null && <Icon name="check" />}
              </button>
            )}
          </div>
          <div className="dev-actions">
            <button className="soft" onClick={props.onSampleCompare}>Compare dialog</button>
            <button className="soft" onClick={props.onSampleError}>Error toast</button>
            <button className={"soft" + (props.failFixes ? " dev-toggle-on" : "")} onClick={props.onToggleFailFixes}>
              {props.failFixes ? "Fix fails: ON" : "Fix fails: OFF"}
            </button>
          </div>
          <span className="dev-foot">Dev-only · Ctrl+Shift+D hides</span>
        </div>
      )}
      <div className="dev-pills">
        <button
          className={"dev-pill" + (props.labOpen ? " on" : "")}
          onClick={props.onToggleLab}
          title="Open Style Studio to explore fonts, colors, placements, and buttons"
        >
          Style Studio
        </button>
        <button className="dev-pill" onClick={() => setOpen((o) => !o)} title="Switch mock UI scenarios (Ctrl+Shift+D to hide)">
          DEV · {active}
        </button>
      </div>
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
    <div className="home welcome" style={{ backgroundImage: `url(${backdrop})` }}>
      <main className="home-center">
        <div className="home-hero place-hero-inline">
          <img src={logo} alt="" width={76} height={76} />
          <div className="home-hero-copy">
            <h1>Shroudling</h1>
            <p className="home-subtitle">Mods for Enshrouded, without the mess</p>
          </div>
        </div>
        {busy && <p className="status">Looking at your game folder…</p>}
        {!busy && found && found.length > 1 && (
          <div className="found">
            <p className="status">Enshrouded is in more than one place. Pick one:</p>
            {found.map((d) => (
              <button key={d} className="soft mono" onClick={() => onUse(d)}>{d}</button>
            ))}
          </div>
        )}
        {!busy && found && found.length === 0 && <p className="status">Steam didn't tell us where Enshrouded is.</p>}
        {error && <p className="said bad">{error}</p>}
        {!busy && (
          <button className="primary big" onClick={onPick}>
            <Icon name="folder" /> Choose game folder
          </button>
        )}
      </main>
    </div>
  );
}
