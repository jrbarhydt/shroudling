// Flat line icons on a 24px grid. One stroke weight everywhere.

const PATHS = {
  play: "M8 5.5v13l10.5-6.5z",
  enshrouded:
    "M10.55 6.68L8.05 2.4L8.69 5.80A6.25 6.25 0 0 0 6.63 7.90L2.2 7.4L5.89 9.80A6.25 6.25 0 0 0 5.93 12.60L2.6 15.3L6.76 14.50A6.25 6.25 0 0 0 8.85 16.50L11.2 22.0L11.2 15.68A4.65 4.65 0 0 1 10.55 6.68ZM13.45 6.68L15.95 2.4L15.31 5.80A6.25 6.25 0 0 1 17.37 7.90L21.8 7.4L18.11 9.80A6.25 6.25 0 0 1 18.07 12.60L21.4 15.3L17.24 14.50A6.25 6.25 0 0 1 15.15 16.50L12.8 22.0L12.8 15.68A4.65 4.65 0 0 0 13.45 6.68Z",
  share: "M18 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM6 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM18 16a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4",
  clipboard: "M9 4h6v3H9zM9 5.5H6.5a1.5 1.5 0 0 0-1.5 1.5v12.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V7a1.5 1.5 0 0 0-1.5-1.5H15",
  sliders: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5",
  back: "M19 12H5M11 6l-6 6 6 6",
  mods: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  loaders: "M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5",
  fixes:
    "M16.5 3c-.96 0-1.9.25-2.73.69L12 9h3l-3 10 1-9h-3l1.54-5.39C10.47 3.61 9.01 3 7.5 3 4.42 3 2 5.42 2 8.5c0 4.13 4.16 7.18 10 12.5 5.47-4.94 10-8.26 10-12.5C22 5.42 19.58 3 16.5 3z",
  fixWrench:
    "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z",
  fixSpark:
    "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z",
  fixShield: "M12 3l7.5 3v5.5c0 4.7-3.2 8.4-7.5 9.5-4.3-1.1-7.5-4.8-7.5-9.5V6L12 3zM9.2 12.2l2 2 3.8-4.2",
  backups: "M3 12a9 9 0 1 0 2.6-6.4M3 4v4h4M12 7.5V12l3 2",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7.5 7.5 0 0 1-2.1 1.2L14.7 21h-4l-.3-2.4a7.5 7.5 0 0 1-2.1-1.2l-1.9.7-2-3.4 1.6-1.2a7.6 7.6 0 0 1 0-3L4.4 9.3l2-3.4 1.9.7a7.5 7.5 0 0 1 2.1-1.2L10.7 3h4l.3 2.4a7.5 7.5 0 0 1 2.1 1.2l1.9-.7 2 3.4-1.6 1.2a7.6 7.6 0 0 1 0 3z",
  search: "M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM20 20l-4-4",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  refresh: "M20 11a8 8 0 0 0-14.6-4.5M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5M20 20v-4h-4",
  copy: "M9 9h10v11H9zM5 15V4h10",
  link: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  check: "M5 12.5l4.5 4.5L19 7.5",
  alert: "M12 4l9 16H3zM12 10v4M12 17.5v.01",
  x: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM9 9l6 6M15 9l-6 6",
  info: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 11v5M12 7.5v.01",
  close: "M6 6l12 12M18 6L6 18",
  winMin: "M6 12h12",
  winMax: "M6.5 6.5h11v11h-11z",
  winRestore: "M8.5 8.5h9v9h-9zM6.5 14.5v-8h8",
  file: "M6 3h8l4 4v14H6zM14 3v4h4",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className }: { name: IconName; className?: string }) {
  const solid = name === "enshrouded" || name === "fixes";
  const filled = solid || name === "play";
  return (
    <svg
      className={"icon" + (className ? " " + className : "")}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke={solid ? "none" : "currentColor"}
      strokeWidth={filled ? 1.5 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
