import { useState, type CSSProperties, type ReactNode } from "react";
import { launchGame } from "./api";
import backdrop from "./assets/backdrop.jpg";
import logo from "./assets/logo.png";
import { counts } from "./derive";
import { Icon } from "./icons";
import { DEFAULT_LOOK, type HomeLook, type TitleTracking } from "./StyleLab";
import type { Report } from "./types";
import { Brand } from "./ui";

const TRACKING_EM: Record<TitleTracking, string> = {
  tight: "-0.02em",
  normal: "0.01em",
  wide: "0.08em",
  epic: "0.18em",
};

export function Home(props: {
  report: Report;
  look?: HomeLook;
  onPlay?: () => Promise<void>;
  onFixAll: () => Promise<boolean>;
  onAdvanced: (page?: "fixes") => void;
  onShare: () => void;
  onPaste: () => void;
  onError: (message: string) => void;
}) {
  const { report, onPlay, onFixAll, onAdvanced, onShare, onPaste, onError } = props;
  const look = props.look ?? DEFAULT_LOOK;
  const [starting, setStarting] = useState(false);
  const [fixing, setFixing] = useState(false);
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

  const fixAll = async () => {
    setFixing(true);
    try {
      const ok = await onFixAll();
      if (!ok) onAdvanced("fixes");
    } finally {
      setFixing(false);
    }
  };

  let status: ReactNode;
  if (report.gameRunning) {
    status = <p className="status">Enshrouded is running.</p>;
  } else if (c.problems > 0) {
    status = (
      <p className="status">
        {c.problems === 1 ? "1 thing needs" : `${c.problems} things need`} fixing before some mods will work.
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

  const isGrad = look.titleColor.startsWith("gradient-");
  const titleStyle: CSSProperties = {
    fontFamily: look.titleFont,
    fontSize: `${look.titleSize}px`,
    letterSpacing: TRACKING_EM[look.titleTracking],
    textTransform: look.titleUppercase ? "uppercase" : undefined,
    color: isGrad ? undefined : look.titleColor,
  };

  const subtitleStyle: CSSProperties = {
    color: look.subtitleColor,
    fontSize: `${look.subtitleSize}px`,
  };

  const subtitleEl = look.subtitleText.trim() ? (
    <p className={"home-subtitle style-" + look.subtitleStyle} style={subtitleStyle}>
      {look.subtitleText}
    </p>
  ) : null;

  const titleWord = (
    <span className={"hero-title-text" + (isGrad ? " " + look.titleColor : "")} style={titleStyle}>
      Shroudling
    </span>
  );

  const titleInHeader = look.titlePlacement === "top-left" || look.titlePlacement === "top-center";
  const heroTitle = !titleInHeader ? (
    <div className={"home-hero place-" + look.titlePlacement}>
      {look.titlePlacement !== "wordmark" && (
        <img src={logo} alt="" width={look.logoSize} height={look.logoSize} />
      )}
      <div className="home-hero-copy">
        {titleWord}
        {look.subtitlePlacement === "under-title" && subtitleEl}
      </div>
    </div>
  ) : null;

  const playText = report.gameRunning ? "Playing" : starting ? "Starting" : look.playLabel;
  const playIconName = look.playIcon === "enshrouded" ? "enshrouded" : "play";
  const fixText =
    fixing
      ? "Fixing…"
      : look.fixLabel === "Fix (N)"
        ? `Fix (${c.problems})`
        : look.fixLabel;
  const needsFix = c.problems > 0;
  const playClasses = [
    "play",
    "play-" + look.playVariant,
    "shape-" + look.playShape,
    "size-" + look.playSize,
    look.playIcon === "outline" ? "icon-outline" : "",
    look.playLabel.length > 8 ? "label-long" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const splitClasses = [
    "play-split",
    "split-" + look.splitLayout,
    "shape-" + look.playShape,
    "size-" + look.playSize,
  ].join(" ");
  const fixClasses = [
    "play",
    "play-fix",
    "fix-" + look.fixTone,
    "shape-" + look.playShape,
    "size-" + look.playSize,
  ].join(" ");

  return (
    <div className={"home place-" + look.titlePlacement} style={{ backgroundImage: `url(${backdrop})` }}>
      <header className={"home-top place-" + look.titlePlacement} data-tauri-drag-region>
        {look.titlePlacement === "top-left" && (
          <div className="home-top-brand">
            <div className="brand">
              <img src={logo} alt="" width={look.logoSize} height={look.logoSize} />
              {titleWord}
            </div>
            {look.subtitlePlacement === "under-title" && subtitleEl}
          </div>
        )}
        {look.titlePlacement === "top-center" && (
          <div className="home-top-center">
            <div className="brand">
              <img src={logo} alt="" width={look.logoSize} height={look.logoSize} />
              {titleWord}
            </div>
            {look.subtitlePlacement === "under-title" && subtitleEl}
          </div>
        )}
        {look.titlePlacement === "wordmark" && <Brand size={look.logoSize} />}
      </header>

      <main className="home-center">
        {heroTitle}
        {look.subtitlePlacement === "above-play" && subtitleEl}
        {needsFix ? (
          <div className={splitClasses}>
            <button className={playClasses} onClick={play} disabled={starting || fixing || report.gameRunning}>
              {look.playIcon !== "none" && <Icon name={playIconName} />}
              {playText}
            </button>
            <button className={fixClasses} onClick={fixAll} disabled={fixing || starting}>
              <Icon name={fixing ? "refresh" : look.fixIcon} className={fixing ? "spin" : ""} />
              {fixText}
            </button>
          </div>
        ) : (
          <button className={playClasses} onClick={play} disabled={starting || report.gameRunning}>
            {look.playIcon !== "none" && <Icon name={playIconName} />}
            {playText}
          </button>
        )}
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
