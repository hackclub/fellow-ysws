import "server-only";
import { eq } from "drizzle-orm";
import { db, type Db } from "@/db";
import { liteParticipants } from "@/db/schema";
import { isBanned } from "@/lib/applications/service";
import type { Tx } from "@/lib/locks";
import { assertAdmin } from "@/lib/auth/guards";
import { requireLite } from "./config";
import { isValidTimezone } from "./time";

type Conn = Db | Tx;

export type Participant = { userId: string; timezone: string; joinedAt: Date; tourSeenAt: Date | null; checklistDismissedAt: Date | null; activeProjectId: string | null };

export async function getParticipant(userId: string, conn: Conn = db()): Promise<Participant | null> {
  const [row] = await conn.select().from(liteParticipants).where(eq(liteParticipants.userId, userId)).limit(1);
  return row ?? null;
}

export type JoinResult = { ok: true } | { ok: false; error: string };

/**
 * Joins Fellows Lite: no application, just a timezone. The timezone is fixed from then on, so a
 * second join with a different one is refused. People banned from Fellows Fund for fraud can't join.
 */
export async function joinLite(user: { id: string }, timezone: unknown): Promise<JoinResult> {
  if (!isValidTimezone(timezone)) return { ok: false, error: "pick a timezone from the list" };
  if (await isBanned(db(), user.id)) return { ok: false, error: "you can't take part in fellows lite" };
  const inserted = await db()
    .insert(liteParticipants)
    .values({ userId: user.id, timezone })
    .onConflictDoNothing({ target: liteParticipants.userId })
    .returning({ userId: liteParticipants.userId });
  if (inserted.length) return { ok: true };
  const existing = await getParticipant(user.id);
  if (existing?.timezone === timezone) return { ok: true };
  return { ok: false, error: "your timezone was set when you joined and can't be changed. ask us if it's wrong" };
}

/** Admin only: corrects a participant's timezone. */
export async function setParticipantTimezone(userId: string, timezone: unknown): Promise<JoinResult> {
  requireLite();
  await assertAdmin();
  if (!isValidTimezone(timezone)) return { ok: false, error: "that isn't a timezone we know" };
  const updated = await db()
    .update(liteParticipants)
    .set({ timezone })
    .where(eq(liteParticipants.userId, userId))
    .returning({ userId: liteParticipants.userId });
  return updated.length ? { ok: true } : { ok: false, error: "that person hasn't joined fellows lite" };
}
