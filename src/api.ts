import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";
import type { Report } from "./types";
import sample from "./sample.json";

// Outside the app (plain `npm run dev` in a browser) the UI shows sample data.
export const inApp = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function findGame(): Promise<string[]> {
  // `#welcome` in the browser preview shows the first-run screen.
  if (!inApp) return window.location.hash === "#welcome" ? [] : [(sample as Report).gameDir];
  return invoke<string[]>("find_game");
}

export async function scanGame(dir: string): Promise<Report> {
  if (!inApp) return sample as Report;
  return invoke<Report>("scan_game", { dir });
}

/** Whether Enshrouded is running right now. */
export async function isGameRunning(dir: string): Promise<boolean> {
  if (!inApp) return false;
  return invoke<boolean>("game_running", { dir });
}

/** Starts the game through Steam. */
export async function launchGame(): Promise<void> {
  if (inApp) await invoke("launch_game");
}

export async function pickFolder(): Promise<string | null> {
  if (!inApp) return null;
  const picked = await open({ directory: true, title: "Choose your Enshrouded folder" });
  return typeof picked === "string" ? picked : null;
}

export async function showInExplorer(path: string): Promise<void> {
  if (inApp) await revealItemInDir(path);
}

export async function openWebsite(url: string): Promise<void> {
  if (inApp) await openUrl(url);
  else window.open(url, "_blank", "noopener");
}

/** Copies text. Returns false when the clipboard refused, so the caller can ask for Ctrl+C. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
