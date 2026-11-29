import { useEffect, useMemo, useState } from "react";
import { copyText, openWebsite } from "./api";
import { LOADER_HOME, nexusSearch } from "./derive";
import { planVerb } from "./engine";
import { Icon } from "./icons";
import { compareList, formatList, itemsFromReport, parseList, type ComparedItem } from "./modlist";
import type { Plan, Report, Step } from "./types";
import { Chip, Dialog } from "./ui";

export function ShareDialog({ report, onClose }: { report: Report; onClose: () => void }) {
  const text = useMemo(() => formatList(itemsFromReport(report)), [report]);
  const [copied, setCopied] = useState<boolean | null>(null);

  const copy = async () => setCopied(await copyText(text));
  useEffect(() => {
    copy();
    // Copy once when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Dialog title="Share my mods" onClose={onClose}>
      {copied === true && (
        <p className="said ok">
          <Icon name="check" /> Copied to clipboard
        </p>
      )}
      {copied === false && <p className="said warn">Select the text and press Ctrl+C to copy it.</p>}
      <textarea className="listbox" readOnly value={text} rows={Math.min(14, text.split("\n").length)} onFocus={(e) => e.currentTarget.select()} />
      <p className="hint">Send this to a friend. They click Paste a mod list in Shroudling to compare it with theirs.</p>
      <div className="dialog-buttons">
        <button className="soft" onClick={copy}>
          <Icon name="copy" /> Copy again
        </button>
        <button className="primary" onClick={onClose}>Done</button>
      </div>
    </Dialog>
  );
}

const STATE_CHIP = {
  have: { tone: "ok", label: "You have it" },
  different: { tone: "warn", label: "" },
  missing: { tone: "bad", label: "Not installed" },
} as const;

export function PasteDialog(props: { report: Report; initial: string | null; onClose: () => void }) {
  const { report, onClose } = props;
  const [text, setText] = useState(props.initial ?? "");
  const compared = useMemo(() => {
    const items = text.trim() ? parseList(text) : null;
    return items ? compareList(items, itemsFromReport(report)) : null;
  }, [text, report]);

  if (!compared) {
    return (
      <Dialog title="Paste a mod list" onClose={onClose}>
        <p className="hint">Press Ctrl+V to paste the list a friend sent you.</p>
        <textarea
          className="listbox"
          rows={8}
          autoFocus
          placeholder="Shroudling mod list"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {text.trim() && <p className="said warn">That isn't a Shroudling mod list. It should start with the line "Shroudling mod list".</p>}
        <div className="dialog-buttons">
          <button className="soft" onClick={onClose}>Cancel</button>
        </div>
      </Dialog>
    );
  }

  const loaders = compared.filter((i) => i.kind === "loader").length;
  const mods = compared.length - loaders;
  const missing = compared.filter((i) => i.state === "missing").length;
  const different = compared.filter((i) => i.state === "different").length;

  return (
    <Dialog title="Paste a mod list" onClose={onClose} wide>
      <p className="hint">
        Their list: {loaders} {loaders === 1 ? "loader" : "loaders"}, {mods} {mods === 1 ? "mod" : "mods"}.{" "}
        {missing === 0 && different === 0
          ? "You have everything on it."
          : [missing && `${missing} you don't have`, different && `${different} in a different version`].filter(Boolean).join(", ") + "."}
      </p>
      <ul className="compare">
        {compared.map((item) => (
          <CompareRow key={item.kind + item.name} item={item} />
        ))}
      </ul>
      {missing + different > 0 && (
        <p className="hint">Shroudling can't download mods yet. Use Find to open each one's page, then install it as usual.</p>
      )}
      <div className="dialog-buttons">
        <button className="soft" onClick={() => setText("")}>Paste another</button>
        <button className="primary" onClick={onClose}>Done</button>
      </div>
    </Dialog>
  );
}

function CompareRow({ item }: { item: ComparedItem }) {
  const chip = STATE_CHIP[item.state];
  const url = item.kind === "loader" ? LOADER_HOME[item.name] ?? nexusSearch(item.name) : nexusSearch(item.name);
  return (
    <li>
      <span className="compare-name">
        {item.name} {item.version && <span className="muted">{item.version}</span>}
        {item.kind === "loader" && <span className="muted small"> loader</span>}
      </span>
      <Chip tone={chip.tone}>{item.state === "different" ? `You have ${item.yours}` : chip.label}</Chip>
      {item.state !== "have" ? (
        <button className="soft small" onClick={() => openWebsite(url)}>
          <Icon name="link" /> Find
        </button>
      ) : (
        <span className="find-space" />
      )}
    </li>
  );
}

/** Shows exactly what a change will do to the game folder, and does it only when confirmed. */
export function PlanDialog(props: { plan: Plan; gameRunning: boolean; onConfirm: (plan: Plan) => Promise<void>; onClose: () => void }) {
  const { plan, gameRunning, onConfirm, onClose } = props;
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const empty = plan.steps.length === 0;
  const n = plan.steps.length;

  const confirm = async () => {
    setWorking(true);
    try {
      await onConfirm(plan);
    } catch (e) {
      setFailed(String(e));
      setWorking(false);
    }
  };

  return (
    <Dialog title={plan.title} onClose={working ? () => {} : onClose} wide>
      {empty ? (
        <p className="hint">Nothing to change. The files are already like that.</p>
      ) : (
        <>
          <p className="hint">{n === 1 ? "This changes 1 file" : `This changes ${n} files`} in your game folder:</p>
          <ul className="plan-steps">
            {groupSteps(plan.steps).map((g) =>
              g.folder ? <PlanGroup key={g.folder} folder={g.folder} steps={g.steps} /> : <PlanStep key={g.steps[0].path} step={g.steps[0]} />,
            )}
          </ul>
          {plan.notes.map((note) => (
            <p key={note} className="note">{note}</p>
          ))}
          <p className="hint">Every file it replaces or removes is backed up first. You can undo this in Backups.</p>
        </>
      )}
      {gameRunning && !empty && !failed && <p className="said warn">Close Enshrouded first. Its files are locked while it runs.</p>}
      {failed && (
        <p className="said bad">
          <Icon name="x" /> {failed}
        </p>
      )}
      <div className="dialog-buttons">
        <button className="soft" onClick={onClose} disabled={working} data-autofocus>
          {empty || failed ? "Close" : "Cancel"}
        </button>
        {!empty && !failed && (
          <button className="primary" onClick={confirm} disabled={working || gameRunning}>
            {working ? (
              <>
                <Icon name="refresh" className="spin" /> Working…
              </>
            ) : (
              planVerb(plan)
            )}
          </button>
        )}
      </div>
    </Dialog>
  );
}

const STEP_VERB = { add: "Add", replace: "Replace", remove: "Remove" } as const;

const stepKind = (step: Step) => (!step.before ? "add" : !step.after ? "remove" : "replace");

/** Folders with many files become one row, so a big install reads as a few lines. */
function groupSteps(steps: Step[]): { folder: string | null; steps: Step[] }[] {
  const groups: { folder: string | null; steps: Step[] }[] = [];
  for (const s of steps) {
    const cut = s.path.indexOf("\\");
    const folder = cut < 0 ? null : s.path.slice(0, cut);
    const g = folder ? groups.find((x) => x.folder === folder) : undefined;
    if (g) g.steps.push(s);
    else groups.push({ folder, steps: [s] });
  }
  return groups.flatMap((g) => (g.folder && g.steps.length > 4 ? [g] : g.steps.map((s) => ({ folder: null, steps: [s] }))));
}

function PlanGroup({ folder, steps }: { folder: string; steps: Step[] }) {
  const counts = { add: 0, replace: 0, remove: 0 };
  steps.forEach((s) => counts[stepKind(s)]++);
  const kinds = (Object.keys(counts) as (keyof typeof counts)[]).filter((k) => counts[k] > 0);
  const kind = kinds.length === 1 ? kinds[0] : "replace";
  const said = { add: "added", replace: "replaced", remove: "removed" };
  const summary = kinds.length === 1 ? `${steps.length} files` : kinds.map((k) => `${counts[k]} ${said[k]}`).join(", ");
  return (
    <li className={"plan-step plan-group " + kind}>
      <details>
        <summary>
          <span className="plan-verb">{kinds.length === 1 ? STEP_VERB[kind] : "Change"}</span>
          <span className="mono">{folder}\</span>
          <span className="muted">{summary}</span>
        </summary>
        <ul className="plan-steps">
          {steps.map((s) => (
            <PlanStep key={s.path} step={s} label={s.path.slice(folder.length + 1)} />
          ))}
        </ul>
      </details>
    </li>
  );
}

function PlanStep({ step, label }: { step: Step; label?: string }) {
  const kind = stepKind(step);
  const what =
    kind === "add"
      ? step.after?.what
      : kind === "remove"
        ? step.before?.what
        : `${step.before?.what ?? "Another file"} → ${step.after?.what ?? "a new file"}`;
  return (
    <li className={"plan-step " + kind}>
      <span className="plan-verb">{STEP_VERB[kind]}</span>
      <span className="mono">{label ?? step.path}</span>
      <span className="muted">{what}</span>
    </li>
  );
}
