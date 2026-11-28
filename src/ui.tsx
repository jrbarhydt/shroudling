// Small pieces shared by every screen.

import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { inApp } from "./api";
import logo from "./assets/logo.png";
import { Icon } from "./icons";

export function TitleBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!inApp) return;
    const win = getCurrentWindow();
    const sync = () => {
      win.isMaximized().then(setMaximized).catch(() => {});
    };
    sync();
    let stop: (() => void) | undefined;
    win.onResized(sync).then((fn) => {
      stop = fn;
    });
    return () => stop?.();
  }, []);

  if (!inApp) return null;
  const win = getCurrentWindow();

  return (
    <div className="titlebar">
      <div className="titlebar-drag" data-tauri-drag-region />
      <div className="win-controls">
        <button className="win-btn" onClick={() => win.minimize()} aria-label="Minimize">
          <Icon name="winMin" />
        </button>
        <button className="win-btn" onClick={() => win.toggleMaximize()} aria-label={maximized ? "Restore" : "Maximize"}>
          <Icon name={maximized ? "winRestore" : "winMax"} />
        </button>
        <button className="win-btn close" onClick={() => win.close()} aria-label="Close">
          <Icon name="close" />
        </button>
      </div>
    </div>
  );
}

export function Brand({ size = 36 }: { size?: number }) {
  return (
    <div className="brand">
      <img src={logo} alt="" width={size} height={size} />
      <span>Shroudling</span>
    </div>
  );
}

export function Chip({ tone = "plain", children }: { tone?: "plain" | "ok" | "off" | "warn" | "bad"; children: ReactNode }) {
  return <span className={"chip " + tone}>{children}</span>;
}

/** A centred modal. Esc or the close button closes it; focus starts inside it. */
export function Dialog(props: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const { onClose } = props;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = box.current;
    const first = el?.querySelector<HTMLElement>("[autofocus], [data-autofocus]") ?? el?.querySelector<HTMLElement>("button.primary");
    first?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      before?.focus();
    };
  }, [onClose]);

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className={"dialog" + (props.wide ? " wide" : "")} role="dialog" aria-modal aria-label={props.title}>
        <div className="dialog-head">
          <h2>{props.title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {props.children}
      </div>
    </div>
  );
}
