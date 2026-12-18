import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { liteDays, liteLapseEntries, liteLapseTime, liteLedger, liteProjects, liteRates } from "@/db/schema";
import type { Tx } from "@/lib/locks";
import { balanceOf } from "./balance";
import { coinsFor, rateAt, type Rate } from "./coins";
import type { Participant } from "./participants";
import { computeStreak, type DayTotals, type Streak } from "./streak";
import { dayOf, startOfDay, type Day } from "./time";

type Conn = Db | Tx;

export type ProjectRow = typeof liteProjects.$inferSelect;
export type DayRow = typeof liteDays.$inferSelect;
export type LapseRow = typeof liteLapseEntries.$inferSelect;
export type LedgerRow = typeof liteLedger.$inferSelect;

/**
 * What one project's day is worth. A day is paid in up to two parts: its technical time when Ari
 * approves the ship, its business time once that has also been reviewed here. A paid part is frozen
 * from the ledger; an unpaid one is worked out from today's data.
 */
export type DayPrice = {
  day: Day;
  /** Everything Hackatime reports for the day, Lapse recordings included. */
  hackatimeSeconds: number;
  /** The part of it recorded with Lapse, whatever it was logged as. */
  lapseSeconds: number;
  /** Time carried by business entries the reviewer hasn't struck. */
  businessSeconds: number;
  /** What is paid that isn't business time. */
  technicalSeconds: number;
  /** Time carried by struck entries: paid nothing. */
  struckSeconds: number;
  /** What the day pays for: business plus technical. */
  seconds: number;
  rate: number;
  multiplier: number;
  /** Everything the day is worth: what was paid plus what is still pending. */
  coins: number;
  /** The technical part of `coins`. Less than the full price when Ari approved only part of the ship's time. */
  technicalCoins: number;
  businessCoins: number;
  /** The part of `coins` not paid yet. */
  pendingCoins: number;
  technicalPaid: boolean;
  businessPaid: boolean;
  productive: boolean;
  /** Nothing of the day is left to pay. */
  paid: boolean;
  /** The ship covering this day (under review or approved), if any. */
  shipId: string | null;
};

/**
 * Everything Lite knows about one participant, with the streak and prices worked out. Nothing about
 * the streak is stored for unpaid days: change the inputs (late Hackatime data, a struck entry) and
 * every number here follows. Paid days come from the ledger and never move.
 */
export type LiteState = {
  participant: Participant;
  today: Day;
  projects: ProjectRow[];
  lapse: LapseRow[];
  /** Entry id to the seconds its recording carries, over every day it was recorded on. */
  carried: Map<string, number>;
  ledger: LedgerRow[];
  streak: Streak;
  /** Technical and business seconds today, across projects. */
  todayTotals: DayTotals;
  /** Spendable coins in hundredths: paid days minus shop orders that weren't refunded. */
  balance: number;
  /** A project's days that have any record, oldest first. */
  daysOf(projectId: string): DayPrice[];
  /** A project's days with anything left to pay, oldest first. */
  unpaidOf(projectId: string): DayPrice[];
  pendingOf(projectId: string): number;
  lastSyncedAt(projectId: string): Date | null;
};

/** Entries from before time came from Hackatime still pay the minutes they stated, on top of the day. */
const legacySeconds = (e: LapseRow) => (e.struckAt || e.minutes === null ? 0 : e.minutes * 60);
const cell = (projectId: string, day: Day) => `${projectId}|${day}`;

export async function loadRates(conn: Conn): Promise<Rate[]> {
  const rows = await conn.select().from(liteRates).orderBy(asc(liteRates.effectiveAt), asc(liteRates.id));
  return rows.map((r) => ({ rate: r.coinsPerHour, effectiveAt: r.effectiveAt }));
}

export async function loadState(conn: Conn, participant: Participant, now: Date = new Date()): Promise<LiteState> {
  const tz = participant.timezone;
  const today = dayOf(now, tz);
  const projects = await conn
    .select()
    .from(liteProjects)
    .where(eq(liteProjects.userId, participant.userId))
    .orderBy(asc(liteProjects.createdAt));
  const ids = projects.map((p) => p.id);
  // One after another: `conn` may be a transaction, which runs on a single connection.
  const days: DayRow[] = ids.length ? await conn.select().from(liteDays).where(inArray(liteDays.projectId, ids)) : [];
  const lapse: LapseRow[] = ids.length
    ? await conn.select().from(liteLapseEntries).where(inArray(liteLapseEntries.projectId, ids)).orderBy(asc(liteLapseEntries.createdAt))
    : [];
  const ledger: LedgerRow[] = ids.length
    ? await conn.select().from(liteLedger).where(inArray(liteLedger.projectId, ids)).orderBy(asc(liteLedger.day))
    : [];
  const rates = await loadRates(conn);
  const balance = await balanceOf(conn, participant.userId);

  const entryIds = lapse.map((e) => e.id);
  const time = entryIds.length ? await conn.select().from(liteLapseTime).where(inArray(liteLapseTime.entryId, entryIds)) : [];
  const entryById = new Map(lapse.map((e) => [e.id, e]));
  const carried = new Map<string, number>();
  for (const t of time) carried.set(t.entryId, (carried.get(t.entryId) ?? 0) + t.seconds);

  const dayRows = new Map(days.map((d) => [cell(d.projectId, d.day), d]));
  // A day's payments: one `all` row from before days were paid in parts, or a technical and maybe a business row.
  type Paid = { all?: LedgerRow; technical?: LedgerRow; business?: LedgerRow };
  const paid = new Map<string, Paid>();
  for (const l of ledger) {
    const rows = paid.get(cell(l.projectId, l.day)) ?? {};
    rows[l.part] = l;
    paid.set(cell(l.projectId, l.day), rows);
  }

  // What entries carry on each project-day. A day in a ship only counts entries in that same ship,
  // so nothing added or deleted afterwards moves a day that is under review.
  const business = new Map<string, number>();
  const struck = new Map<string, number>();
  const add = (m: Map<string, number>, key: string, seconds: number) => m.set(key, (m.get(key) ?? 0) + seconds);
  for (const t of time) {
    const e = entryById.get(t.entryId)!;
    const key = cell(e.projectId, t.day);
    if ((dayRows.get(key)?.shipId ?? null) !== e.shipId) continue;
    if (e.struckAt) add(struck, key, t.seconds);
    else if (e.kind === "business") add(business, key, t.seconds);
  }
  const legacy = new Map<string, number>();
  for (const e of lapse) if (legacySeconds(e)) add(legacy, cell(e.projectId, e.day), legacySeconds(e));

  /** One unpaid project-day, split into what is paid as business, what is paid as technical and what was struck. */
  const split = (projectId: string, day: Day) => {
    const key = cell(projectId, day);
    const row = dayRows.get(key);
    const hackatimeSeconds = row?.hackatimeSeconds ?? 0;
    const struckSeconds = Math.min(hackatimeSeconds, struck.get(key) ?? 0);
    const fromHackatime = hackatimeSeconds - struckSeconds;
    const businessSeconds = Math.min(fromHackatime, business.get(key) ?? 0) + (legacy.get(key) ?? 0);
    const seconds = fromHackatime + (legacy.get(key) ?? 0);
    return { hackatimeSeconds, lapseSeconds: row?.lapseSeconds ?? 0, businessSeconds, technicalSeconds: seconds - businessSeconds, struckSeconds, seconds };
  };

  /** A project-day's two parts: each from the ledger once paid, from today's data until then. */
  const parts = (projectId: string, day: Day) => {
    const rows = paid.get(cell(projectId, day)) ?? {};
    const live = split(projectId, day);
    const technicalRow = rows.all ?? rows.technical ?? null;
    const businessRow = rows.all ?? rows.business ?? null;
    return {
      rows,
      live,
      technicalRow,
      businessRow,
      technicalSeconds: technicalRow ? technicalRow.hackatimeSeconds : live.technicalSeconds,
      businessSeconds: businessRow ? businessRow.lapseSeconds : live.businessSeconds,
    };
  };

  // The participant's day totals across projects decide what is productive. A paid day with no row left behind still counts.
  const totals = new Map<Day, DayTotals>();
  const cells = new Set<string>([...dayRows.keys(), ...legacy.keys(), ...paid.keys()]);
  for (const key of cells) {
    const [projectId, day] = key.split("|") as [string, Day];
    const part = parts(projectId, day);
    const t = totals.get(day) ?? { technicalSeconds: 0, businessSeconds: 0 };
    t.technicalSeconds += part.technicalSeconds;
    t.businessSeconds += part.businessSeconds;
    totals.set(day, t);
  }
  const streak = computeStreak(totals, today);

  const price = (projectId: string, day: Day): DayPrice => {
    const row = dayRows.get(cell(projectId, day));
    const { rows, live, technicalRow, businessRow, technicalSeconds, businessSeconds } = parts(projectId, day);
    const result = streak.byDay.get(day) ?? { productive: false, multiplier: 100 };
    const first = technicalRow ?? businessRow;
    // An unpaid part is priced at the rate in force when the day began for this participant, and at today's multiplier for it.
    const rate = rateAt(rates, startOfDay(day, tz));
    // The two parts of an unpaid day always add up to the day priced whole, so splitting it costs nobody a rounded-off hundredth.
    const whole = (r: number, m: number) => coinsFor(technicalSeconds + businessSeconds, r, m);
    const technicalCoins = rows.all
      ? Math.min(rows.all.coins, coinsFor(rows.all.hackatimeSeconds, rows.all.rate, rows.all.multiplier))
      : rows.technical
        ? rows.technical.coins
        : coinsFor(technicalSeconds, rate, result.multiplier);
    const businessCoins = rows.all
      ? rows.all.coins - technicalCoins
      : rows.business
        ? rows.business.coins
        : whole(rate, result.multiplier) - coinsFor(technicalSeconds, rate, result.multiplier);
    const legacyPaid = rows.all;
    return {
      day,
      hackatimeSeconds: legacyPaid ? (row?.hackatimeSeconds ?? legacyPaid.hackatimeSeconds + legacyPaid.lapseSeconds) : live.hackatimeSeconds,
      lapseSeconds: legacyPaid ? (row?.lapseSeconds ?? legacyPaid.lapseSeconds) : live.lapseSeconds,
      businessSeconds,
      technicalSeconds,
      struckSeconds: legacyPaid ? 0 : live.struckSeconds,
      seconds: technicalSeconds + businessSeconds,
      rate: first?.rate ?? rate,
      multiplier: first?.multiplier ?? result.multiplier,
      coins: technicalCoins + businessCoins,
      technicalCoins,
      businessCoins,
      pendingCoins: (technicalRow ? 0 : technicalCoins) + (businessRow ? 0 : businessCoins),
      technicalPaid: !!technicalRow,
      businessPaid: !!businessRow,
      productive: result.productive,
      paid: !!technicalRow && (!!businessRow || businessSeconds === 0),
      shipId: first?.shipId ?? row?.shipId ?? null,
    };
  };

  const daysOf = (projectId: string) => {
    const set = new Set<Day>();
    for (const d of days) if (d.projectId === projectId) set.add(d.day);
    for (const e of lapse) if (e.projectId === projectId && e.minutes !== null) set.add(e.day);
    for (const l of ledger) if (l.projectId === projectId) set.add(l.day);
    return [...set].sort().map((day) => price(projectId, day));
  };
  const unpaidOf = (projectId: string) => daysOf(projectId).filter((d) => !d.paid);

  return {
    participant,
    today,
    projects,
    lapse,
    carried,
    ledger,
    streak,
    todayTotals: totals.get(today) ?? { technicalSeconds: 0, businessSeconds: 0 },
    balance,
    daysOf,
    unpaidOf,
    pendingOf: (projectId) => daysOf(projectId).reduce((sum, d) => sum + d.pendingCoins, 0),
    lastSyncedAt: (projectId) =>
      days
        .filter((d) => d.projectId === projectId && d.syncedAt)
        .reduce<Date | null>((latest, d) => (!latest || d.syncedAt! > latest ? d.syncedAt : latest), null),
  };
}
