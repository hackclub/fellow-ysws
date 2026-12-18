import "server-only";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { liteRates } from "@/db/schema";
import { loadUser } from "@/lib/auth/session";
import { parseRate } from "./coins";
import { assertLiteAdmin } from "./guards";

export type RateResult = { ok: true; rate: number } | { ok: false; error: string };

/**
 * Admin only. Adds a new hourly rate from now. Rates are never edited: a day is priced at the rate
 * in force when it began for the participant, so this only affects days that begin afterwards.
 */
export async function setRate(raw: string, now: Date = new Date()): Promise<RateResult> {
  const admin = await assertLiteAdmin();
  const rate = parseRate(raw);
  if (rate === null) return { ok: false, error: "enter alt coins per hour as a number, like 10 or 12.50" };
  await db().insert(liteRates).values({ coinsPerHour: rate, effectiveAt: now, setByUserId: admin.id });
  return { ok: true, rate };
}

export type RateView = { id: number; rate: number; effectiveAt: Date; setBy: string };

/** Admin only. Every rate ever set, newest first. */
export async function listRates(): Promise<RateView[]> {
  await assertLiteAdmin();
  const rows = await db().select().from(liteRates).orderBy(desc(liteRates.effectiveAt), desc(liteRates.id));
  const names = new Map<string, string>();
  for (const id of new Set(rows.map((r) => r.setByUserId))) names.set(id, (await loadUser(id))?.name ?? "(no name)");
  return rows.map((r) => ({ id: r.id, rate: r.coinsPerHour, effectiveAt: r.effectiveAt, setBy: names.get(r.setByUserId)! }));
}
