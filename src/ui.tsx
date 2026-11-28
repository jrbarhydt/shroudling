// Small pieces shared by every screen.

import { useEffect, useRef, type ReactNode } from "react";
import logo from "./assets/logo.png";
import { Icon } from "./icons";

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
    const first = el?.querySelector<HTMLElement>("[autofocus]") ?? el?.querySelector<HTMLElement>("button.primary");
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
