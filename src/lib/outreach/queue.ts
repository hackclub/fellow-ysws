import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { slackDms, slackSuppressions, users } from "@/db/schema";
import type { Tx } from "@/lib/locks";

type Conn = Db | Tx;
export type DmKind = (typeof slackDms.$inferInsert)["kind"];

/**
 * Queues a DM. Call it inside the transaction of the event that causes it, so the DM exists only if
 * that change commits. Duplicates the unique indexes forbid (a second welcome, a second queued review
 * update, a second DM in one campaign) are silently dropped.
 */
export async function enqueue(conn: Conn, rows: { userId: string; kind: DmKind; campaignId?: string }[]) {
  if (!rows.length) return;
  await conn
    .insert(slackDms)
    .values(rows.map((r) => ({ userId: r.userId, kind: r.kind, campaignId: r.campaignId ?? null })))
    .onConflictDoNothing();
}

export async function suppressionsOf(conn: Conn, hcIdHash: string): Promise<Set<"stop" | "deleted">> {
  const rows = await conn
    .select({ reason: slackSuppressions.reason })
    .from(slackSuppressions)
    .where(eq(slackSuppressions.hcIdHash, hcIdHash));
  return new Set(rows.map((r) => r.reason));
}

export async function isSuppressed(conn: Conn, hcIdHash: string): Promise<boolean> {
  return (await suppressionsOf(conn, hcIdHash)).size > 0;
}

/** hc_id_hashes (of the given ones) that have any suppression. */
export async function suppressedHashes(conn: Conn, hashes: string[]): Promise<Set<string>> {
  if (!hashes.length) return new Set();
  const rows = await conn
    .selectDistinct({ h: slackSuppressions.hcIdHash })
    .from(slackSuppressions)
    .where(inArray(slackSuppressions.hcIdHash, hashes));
  return new Set(rows.map((r) => r.h));
}

export async function suppress(conn: Conn, hcIdHash: string, reason: "stop" | "deleted") {
  await conn.insert(slackSuppressions).values({ hcIdHash, reason }).onConflictDoNothing();
}

/** Lifts a delete-suppression (the person submitted again). A STOP suppression is never lifted. */
export async function unsuppressDeleted(conn: Conn, hcIdHash: string) {
  await conn
    .delete(slackSuppressions)
    .where(and(eq(slackSuppressions.hcIdHash, hcIdHash), eq(slackSuppressions.reason, "deleted")));
}

export async function hcIdHashOf(conn: Conn, userId: string): Promise<string | null> {
  const [row] = await conn.select({ h: users.hcIdHash }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.h ?? null;
}

/** Marks every still-queued DM for a user as skipped (they opted out). */
export async function skipQueuedFor(conn: Conn, userId: string, reason: string) {
  await conn
    .update(slackDms)
    .set({ state: "skipped", detail: reason, updatedAt: sql`now()` })
    .where(and(eq(slackDms.userId, userId), eq(slackDms.state, "queued")));
}
