import { useState, type ReactNode } from "react";
import { launchGame } from "./api";
import backdrop from "./assets/backdrop.jpg";
import { counts } from "./derive";
import { Icon } from "./icons";
import type { Report } from "./types";
import { Brand } from "./ui";

export function Home(props: {
  report: Report;
  onPlay?: () => Promise<void>;
  onAdvanced: (page?: "fixes") => void;
  onShare: () => void;
  onPaste: () => void;
  onError: (message: string) => void;
}) {
  const { report, onPlay, onAdvanced, onShare, onPaste, onError } = props;
  const [starting, setStarting] = useState(false);
  const c = counts(report);

  const play = async () => {
    setStarting(true);
    try {
      await (onPlay ? onPlay() : launchGame());
    } catch (e) {
      onError(String(e));
    }
    window.setTimeout(() => setStarting(false), 6000);
  };

  let status: ReactNode;
  if (report.gameRunning) {
    status = <p className="status">Enshrouded is running.</p>;
  } else if (c.problems > 0) {
    status = (
      <p className="status">
        {c.problems === 1 ? "1 thing needs" : `${c.problems} things need`} fixing before some mods will work.{" "}
        <button className="link" onClick={() => onAdvanced("fixes")}>See what</button>
      </p>
    );
  } else {
    status = (
      <p className="status">
        {c.mods === 0 ? "No mods yet." : c.mods === 1 ? "1 mod ready." : `${c.mods} mods ready.`}
        {c.warnings > 0 && (
          <>
            {" "}
            <button className="link" onClick={() => onAdvanced("fixes")}>
              {c.warnings === 1 ? "1 thing to know" : `${c.warnings} things to know`}
            </button>
          </>
        )}
      </p>
    );
  }

  return (
    <div className="home" style={{ backgroundImage: `url(${backdrop})` }}>
      <header className="home-top" data-tauri-drag-region>
        <Brand />
      </header>

      <main className="home-center">
        <button className="play" onClick={play} disabled={starting || report.gameRunning}>
          <Icon name="play" />
          {report.gameRunning ? "Playing" : starting ? "Starting" : "Play"}
        </button>
        {status}
        <div className="home-actions">
          <button className="soft" onClick={onShare}>
            <Icon name="share" /> Share my mods
          </button>
          <button className="soft" onClick={onPaste}>
            <Icon name="clipboard" /> Paste a mod list
          </button>
        </div>
      </main>

      <footer className="home-foot">
        <button className="soft small" onClick={() => onAdvanced()}>
          <Icon name="sliders" /> Advanced
        </button>
      </footer>
    </div>
  );
}
