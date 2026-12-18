// What the room shows of a form while it is being filled in: the box on the packing table and the
// monitor on the workbench. The forms write here from their change handlers and the scene reads it;
// neither knows about the other, so the forms work the same when the room is never drawn. Nothing
// here is sent anywhere. See openspec/changes/lite-journal-and-guided-tour/design.md decision 9.
import { useSyncExternalStore } from "react";

/** The box while a project is being started: its name and the Hackatime project chosen for it. */
export type StartDraft = { mode: "start"; name: string; hackatimeProject: string };
/** The box while a ship is being packed: what each stage has put on it so far. */
export type PackDraft = {
  mode: "pack";
  /** The project's name, written on the box. */
  name: string;
  /** The slip in the box: where the code and the playable version are. */
  codeUrl: string;
  playableUrl: string;
  /** The picture fixed to the box: an object URL for a file just chosen, or the stored one. */
  photoUrl: string | null;
  /** What is written on the label. */
  description: string;
  /** Closed and taped. */
  sealed: boolean;
};
export type BoxDraft = StartDraft | PackDraft;
export type MonitorDraft = { text: string; kind: "business" | "technical" | null };

export type Draft = { box: BoxDraft | null; monitor: MonitorDraft | null };
/** The panel that is open in the garage, `null` for none, or `any` when no garage is keeping track (a form on its own). */
export type DraftPanel = "table" | "bench" | "any" | null;

const EMPTY: Draft = { box: null, monitor: null };

// What the forms last said, whether or not their panel is open: a panel stays mounted while hidden and keeps what was typed.
let written: Draft = EMPTY;
let panel: DraftPanel = "any";
// What the room shows: the box only while the packing table is open, the monitor only while the workbench is.
let shown: Draft = EMPTY;
const listeners = new Set<() => void>();

const same = (a: object | null, b: object | null) =>
  a === b || (!!a && !!b && Object.keys({ ...a, ...b }).every((k) => (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k]));

function update() {
  const box = panel === "any" || panel === "table" ? written.box : null;
  const monitor = panel === "any" || panel === "bench" ? written.monitor : null;
  if (box === shown.box && monitor === shown.monitor) return;
  shown = { box, monitor };
  for (const l of listeners) l();
}

/** Sets or clears what the box shows. */
export function setBoxDraft(box: BoxDraft | null) {
  if (same(written.box, box)) return;
  written = { ...written, box };
  update();
}

/** Sets or clears what the monitor shows. */
export function setMonitorDraft(monitor: MonitorDraft | null) {
  if (same(written.monitor, monitor)) return;
  written = { ...written, monitor };
  update();
}

/** Told by the garage which panel is open: closing a panel clears what its form put in the room, and opening it again brings that back. */
export function setDraftPanel(open: string | null | "any") {
  panel = open === "any" || open === "table" || open === "bench" ? open : null;
  update();
}

/** What the room shows right now. */
export const getDraft = () => shown;
export function subscribeDraft(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The current draft, for a component that draws it. */
export const useDraft = () => useSyncExternalStore(subscribeDraft, getDraft, () => EMPTY);
