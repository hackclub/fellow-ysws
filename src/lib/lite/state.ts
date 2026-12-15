import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { liteDays, liteLapseEntries, liteLedger, liteProjects, liteRates } from "@/db/schema";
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

/** What one project's day is worth. Frozen when `paid`, otherwise worked out from today's data. */
export type DayPrice = {
  day: Day;
  hackatimeSeconds: number;
  lapseSeconds: number;
  rate: number;
  multiplier: number;
  coins: number;
  productive: boolean;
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
  ledger: LedgerRow[];
  streak: Streak;
  /** Seconds today from each source, across projects. */
  todayTotals: DayTotals;
  /** Spendable coins in hundredths: paid days minus shop orders that weren't refunded. */
  balance: number;
  /** A project's days that have any record, oldest first. */
  daysOf(projectId: string): DayPrice[];
  /** A project's unpaid days, oldest first. */
  unpaidOf(projectId: string): DayPrice[];
  pendingOf(projectId: string): number;
  lastSyncedAt(projectId: string): Date | null;
};

const lapseSeconds = (e: LapseRow) => (e.struckAt ? 0 : e.minutes * 60);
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

  // The participant's day totals across projects decide what is productive.
  const totals = new Map<Day, DayTotals>();
  const bump = (day: Day, key: keyof DayTotals, seconds: number) => {
    const t = totals.get(day) ?? { hackatimeSeconds: 0, lapseSeconds: 0 };
    t[key] += seconds;
    totals.set(day, t);
  };
  for (const d of days) bump(d.day, "hackatimeSeconds", d.hackatimeSeconds);
  for (const e of lapse) bump(e.day, "lapseSeconds", lapseSeconds(e));
  const streak = computeStreak(totals, today);

  const dayRows = new Map(days.map((d) => [cell(d.projectId, d.day), d]));
  const paid = new Map(ledger.map((l) => [cell(l.projectId, l.day), l]));
  const lapseByCell = new Map<string, number>();
  for (const e of lapse) lapseByCell.set(cell(e.projectId, e.day), (lapseByCell.get(cell(e.projectId, e.day)) ?? 0) + lapseSeconds(e));

  const price = (projectId: string, day: Day): DayPrice => {
    const row = dayRows.get(cell(projectId, day));
    const l = paid.get(cell(projectId, day));
    if (l) {
      return {
        day,
        hackatimeSeconds: l.hackatimeSeconds,
        lapseSeconds: l.lapseSeconds,
        rate: l.rate,
        multiplier: l.multiplier,
        coins: l.coins,
        productive: streak.byDay.get(day)?.productive ?? false,
        paid: true,
        shipId: l.shipId,
      };
    }
    const hackatimeSeconds = row?.hackatimeSeconds ?? 0;
    const lapsed = lapseByCell.get(cell(projectId, day)) ?? 0;
    const result = streak.byDay.get(day) ?? { productive: false, multiplier: 100 };
    // A day is priced at the rate in force when it began for this participant.
    const rate = rateAt(rates, startOfDay(day, tz));
    return {
      day,
      hackatimeSeconds,
      lapseSeconds: lapsed,
      rate,
      multiplier: result.multiplier,
      coins: coinsFor(hackatimeSeconds + lapsed, rate, result.multiplier),
      productive: result.productive,
      paid: false,
      shipId: row?.shipId ?? null,
    };
  };

  const daysOf = (projectId: string) => {
    const set = new Set<Day>();
    for (const d of days) if (d.projectId === projectId) set.add(d.day);
    for (const e of lapse) if (e.projectId === projectId) set.add(e.day);
    for (const l of ledger) if (l.projectId === projectId) set.add(l.day);
    return [...set].sort().map((day) => price(projectId, day));
  };
  const unpaidOf = (projectId: string) => daysOf(projectId).filter((d) => !d.paid);

  return {
    participant,
    today,
    projects,
    lapse,
    ledger,
    streak,
    todayTotals: totals.get(today) ?? { hackatimeSeconds: 0, lapseSeconds: 0 },
    balance,
    daysOf,
    unpaidOf,
    pendingOf: (projectId) => unpaidOf(projectId).reduce((sum, d) => sum + d.coins, 0),
    lastSyncedAt: (projectId) =>
      days
        .filter((d) => d.projectId === projectId && d.syncedAt)
        .reduce<Date | null>((latest, d) => (!latest || d.syncedAt! > latest ? d.syncedAt : latest), null),
  };
}
