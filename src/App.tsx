import { useCallback, useEffect, useRef, useState } from "react";
import { findGame, pickFolder, scanGame } from "./api";
import { ADVANCED_PAGES, Advanced, type AdvancedPage } from "./Advanced";
import backdrop from "./assets/backdrop.jpg";
import { PasteDialog, ShareDialog } from "./Dialogs";
import { Home } from "./Home";
import { Icon } from "./icons";
import logo from "./assets/logo.png";
import { HEADER } from "./modlist";
import type { Report } from "./types";
import "@fontsource-variable/inter";
import "./App.css";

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

// The hash names the screen: "" for home, or an Advanced page like "#mods".
type View = "home" | AdvancedPage;
function viewFromHash(): View {
  const h = window.location.hash.slice(1) as AdvancedPage;
  return ADVANCED_PAGES.includes(h) ? h : "home";
}

type Modal = { kind: "share" } | { kind: "paste"; text: string | null } | null;

export default function App() {
  const [dir, setDir] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setViewState] = useState<View>(viewFromHash);
  const [lastPage, setLastPage] = useState<AdvancedPage>("mods");
  const [found, setFound] = useState<string[] | null>(null);
  const [modal, setModal] = useState<Modal>(window.location.hash === "#share" ? { kind: "share" } : null);
  const scanning = useRef(false);

  const setView = (v: View) => {
    setViewState(v);
    if (v !== "home") setLastPage(v);
    history.replaceState(null, "", v === "home" ? window.location.pathname : "#" + v);
  };

  const load = useCallback(async (target: string, quiet = false) => {
    if (scanning.current) return;
    scanning.current = true;
    if (!quiet) setBusy(true);
    try {
      const r = await scanGame(target);
      setReport(r);
      setDir(target);
      saveDir(target);
      setError(null);
    } catch (e) {
      if (!quiet) setError(String(e));
    } finally {
      scanning.current = false;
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

  // Look again whenever the user comes back to the window, so it never shows stale facts.
  useEffect(() => {
    if (!dir) return;
    const again = () => load(dir, true);
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [dir, load]);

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
    const picked = await pickFolder();
    if (picked) load(picked);
  };

  const closeModal = useCallback(() => setModal(null), []);

  if (!report || !dir) {
    return <Welcome found={found} busy={busy} error={error} onPick={choose} onUse={(d) => load(d)} />;
  }

  return (
    <>
      {view === "home" ? (
        <Home
          report={report}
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
          onPage={setView}
          onBack={() => setView("home")}
          onChangeFolder={choose}
          onRescan={() => load(dir)}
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

      {modal?.kind === "share" && <ShareDialog report={report} onClose={closeModal} />}
      {modal?.kind === "paste" && <PasteDialog report={report} initial={modal.text} onClose={closeModal} />}
    </>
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
        <img src={logo} alt="" width={128} height={128} />
        <h1>Shroudling</h1>
        <p className="status">Mods for Enshrouded, without the mess.</p>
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
