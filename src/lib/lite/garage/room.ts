// The garage at HQ, as data: the nine things in the room, what each opens, and what the room looks
// like for one participant. Pure, shared by the drawing and by the controls beside it, so both always
// open the same things. See openspec/changes/lite-hq-garage/design.md decisions 1, 3 and 6.
import type { Condition } from "./condition";
import { MAX_TROPHIES, type Earned, type ItemId } from "./items";

export type PanelId = "bench" | "table" | "board" | "boxes" | "shelf" | "jar" | "calendar" | "fuse";
export type ObjectId = PanelId | "door";

export type RoomObject = {
  id: ObjectId;
  /** The name on its control. */
  label: string;
  /** Shown on hover and under the name: what it opens. */
  opens: string;
  /** Where the door leads. Every other object opens the panel with its own id. */
  href?: string;
  /** Centre of its base in the room, and its size (width along x, height, depth along z). The hit area and the outline. */
  at: [number, number, number];
  size: [number, number, number];
};

/** The room is ROOM_W wide (x) and ROOM_D deep (z), centred on the origin, with walls WALL_H high at the back and on the left. */
export const ROOM_W = 14;
export const ROOM_D = 10;
export const WALL_H = 4.4;

export const OBJECTS: readonly RoomObject[] = [
  { id: "bench", label: "workbench", opens: "today's work", at: [-6.05, 0, -2.3], size: [1.7, 2.1, 4] },
  { id: "table", label: "packing table", opens: "ship your project", at: [1.6, 0, 1.5], size: [3, 1.9, 1.8] },
  { id: "board", label: "whiteboard", opens: "your projects", at: [-2.6, 1.3, -4.85], size: [3.6, 2, 0.3] },
  { id: "boxes", label: "boxes", opens: "past ships", at: [5.5, 0, -3.7], size: [2.4, 2.3, 2.2] },
  { id: "shelf", label: "trophy shelf", opens: "approved ships", at: [3.9, 2.1, -4.75], size: [3.4, 1.3, 0.5] },
  { id: "jar", label: "alt coin jar", opens: "alt coins and payouts", at: [5.6, 0, 2.6], size: [1.1, 1.9, 1.1] },
  { id: "calendar", label: "calendar", opens: "streak and condition", at: [0.6, 1.7, -4.9], size: [1.1, 1.4, 0.2] },
  { id: "fuse", label: "fuse box", opens: "hackatime connection", at: [-6.2, 1.5, -4.85], size: [0.9, 1.2, 0.3] },
  { id: "door", label: "garage door", opens: "back to the city", href: "/dashboard", at: [-6.9, 0, 2.6], size: [0.3, 3.3, 3.8] },
];

/** Where a project is started: the packing table, showing the start form instead of the next ship. */
export const START_PROJECT = "/hq?at=table&start=1";

export const PANELS: readonly PanelId[] = OBJECTS.filter((o) => !o.href).map((o) => o.id as PanelId);
export const objectById = (id: ObjectId): RoomObject => OBJECTS.find((o) => o.id === id)!;
export const isPanel = (v: unknown): v is PanelId => typeof v === "string" && (PANELS as readonly string[]).includes(v);

/** Where the active project's next ship stands, as the packing table shows it. */
export type BoxState = "none" | "draft" | "review" | "changes";

/** What the room needs to know about the active project's ships. Null when there is no project. */
export type ShipFacts = {
  /** The number the next ship will have, or the number of the one being repacked. */
  number: number;
  status: "new" | "draft" | "needs_changes";
  /** The number of the ship waiting for a decision, if any. */
  inReview: number | null;
};

export type RoomView = {
  /** The condition, 0 to 7: what the props in the room look like. */
  level: number;
  /** False with no Hackatime connection: nothing electrical is on, whatever the level. */
  power: boolean;
  /** How lit the room is drawn: the level with power, 0 without. */
  glow: number;
  items: ItemId[];
  /** Trophies drawn on the shelf. */
  trophies: number;
  box: BoxState;
  /** The packing table in words, for its control. */
  table: string;
};

export function boxState(ship: ShipFacts | null): BoxState {
  if (!ship) return "none";
  if (ship.status === "needs_changes") return "changes";
  if (ship.status === "draft") return "draft";
  return ship.inReview !== null ? "review" : "none";
}

function tableText(ship: ShipFacts | null): string {
  if (!ship) return "start your project here";
  if (ship.status === "needs_changes") return `ship #${ship.number} needs changes`;
  const waiting = ship.inReview !== null ? `ship #${ship.inReview} is with the reviewer` : null;
  if (ship.status === "draft") return waiting ? `${waiting}. ship #${ship.number} is half packed` : `ship #${ship.number} is half packed`;
  return waiting ?? `pack ship #${ship.number}`;
}

export function roomView(facts: { condition: Condition; hackatimeConnected: boolean; earned: Earned; ship: ShipFacts | null }): RoomView {
  const { level } = facts.condition;
  return {
    level,
    power: facts.hackatimeConnected,
    glow: facts.hackatimeConnected ? level : 0,
    items: facts.earned.items,
    trophies: Math.min(MAX_TROPHIES, facts.earned.trophies),
    box: boxState(facts.ship),
    table: tableText(facts.ship),
  };
}
