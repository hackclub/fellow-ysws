// What a participant's approved ships have added to the garage for good. Pure. These come from the
// ledger, which only ever grows, so nothing here can be lost to a broken streak.
// See openspec/changes/lite-hq-garage/design.md decision 4.

export type ItemId = "workbench" | "monitor" | "pegboard" | "couch";
export type Item = { id: ItemId; hours: number; label: string };

/** Furniture, and the shipped hours that bring it. */
export const ITEMS: readonly Item[] = [
  { id: "workbench", hours: 10, label: "a proper workbench" },
  { id: "monitor", hours: 25, label: "a second monitor" },
  { id: "pegboard", hours: 50, label: "a pegboard tool wall" },
  { id: "couch", hours: 100, label: "a couch and rug" },
];

/** The shelf draws at most this many trophies; the panel still counts them all. */
export const MAX_TROPHIES = 12;

/** One paid day, as the ledger records it. */
export type PaidDay = { shipId: string; hackatimeSeconds: number; lapseSeconds: number };

export type Earned = {
  shippedSeconds: number;
  /** Approved ships: one trophy each. */
  trophies: number;
  items: ItemId[];
  /** The next thing to earn and how far away it is, or null once everything is earned. */
  next: { item: Item; secondsLeft: number } | null;
};

export function earned(ledger: readonly PaidDay[]): Earned {
  const shippedSeconds = ledger.reduce((sum, l) => sum + l.hackatimeSeconds + l.lapseSeconds, 0);
  const next = ITEMS.find((i) => shippedSeconds < i.hours * 3600) ?? null;
  return {
    shippedSeconds,
    trophies: new Set(ledger.map((l) => l.shipId)).size,
    items: ITEMS.filter((i) => shippedSeconds >= i.hours * 3600).map((i) => i.id),
    next: next && { item: next, secondsLeft: next.hours * 3600 - shippedSeconds },
  };
}
