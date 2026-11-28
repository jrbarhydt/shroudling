// Everything that changes the game folder. The real engine asks Rust; the mock one
// (browser preview and dev presets) pretends, so the screens can be worked on anywhere.

import { invoke } from "@tauri-apps/api/core";
import type { Change, Finding, History, LoaderId, Offer, Plan } from "./types";

export interface Engine {
  /** The latest version of each loader Shroudling can install. */
  offers(): Promise<Offer[]>;
  /** Downloads a loader and previews installing or updating it. */
  planInstall(id: LoaderId): Promise<Plan>;
  planRemove(id: LoaderId): Promise<Plan>;
  /** One plan that fixes all of these findings. May download a loader. */
  planFixes(findings: Finding[]): Promise<Plan>;
  planUndo(changeId: string): Promise<Plan>;
  planRestoreAll(): Promise<Plan>;
  /** Carries out a plan shown with one of the calls above. */
  apply(plan: Plan): Promise<Change>;
  history(): Promise<History>;
}

export function realEngine(dir: string): Engine {
  return {
    offers: () => invoke<Offer[]>("loader_offers"),
    planInstall: (id) => invoke<Plan>("plan_install", { dir, id }),
    planRemove: (id) => invoke<Plan>("plan_remove", { dir, id }),
    planFixes: (findings) => invoke<Plan>("plan_fixes", { dir, keys: findings.map((f) => ({ code: f.code, subject: f.subject })) }),
    planUndo: (changeId) => invoke<Plan>("plan_undo", { dir, changeId }),
    planRestoreAll: () => invoke<Plan>("plan_restore_all", { dir }),
    apply: (plan) => invoke<Change>("apply_plan", { planId: plan.id }),
    history: () => invoke<History>("change_history", { dir }),
  };
}

/** "Install Greeneye Loader 1.2.4" gives "Install". The word on the confirm button. */
export function planVerb(plan: Plan): string {
  if (plan.title.startsWith("Put ")) return "Put it back";
  return plan.title.split(/[ :]/)[0];
}

/** Undo or Redo, for a logged change. */
export function undoVerb(c: { title: string }): "Undo" | "Redo" {
  return c.title.startsWith("Undo: ") ? "Redo" : "Undo";
}
