import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, type Db } from "@/db";
import { hackatimeGrants, programBans } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/crypto";
import { env } from "@/lib/env";
import type { Tx } from "@/lib/locks";

// People's own Hackatime access, kept so their linked projects can be read while they're away.
// Encrypted and bound to its row. The token never goes in a log, a page or an error.
// See openspec/changes/daily-metrics-and-funnels/design.md decision 1.

type Conn = Db | Tx;

const tokenBinding = (userId: string) => ({ table: "hackatime_grants", column: "token_enc", rowId: userId });

/** Whether access is kept and read in the background at all. */
export const hackatimeSyncOn = () => env().HACKATIME_SYNC === "on";

/**
 * Keeps the access someone just gave, replacing what we had. Lite asks people to connect often, so a
 * reconnect doesn't start their history over unless we had lost access. Someone banned is never kept.
 */
export async function saveGrant(userId: string, accessToken: string, now: Date = new Date()) {
  if (!hackatimeSyncOn()) return;
  const [ban] = await db().select({ userId: programBans.userId }).from(programBans).where(eq(programBans.userId, userId)).limit(1);
  if (ban) return;
  const tokenEnc = encrypt(accessToken, tokenBinding(userId));
  const g = hackatimeGrants;
  await db()
    .insert(g)
    .values({ userId, tokenEnc, connectedAt: now, nextReadAt: now })
    .onConflictDoUpdate({
      target: g.userId,
      set: {
        tokenEnc,
        connectedAt: now,
        failures: 0,
        needsReconnectAt: null,
        fullRead: sql`${g.fullRead} OR ${g.tokenEnc} IS NULL`,
        nextReadAt: sql`CASE WHEN ${g.tokenEnc} IS NULL OR ${g.failures} > 0 THEN ${now.toISOString()}::timestamptz ELSE ${g.nextReadAt} END`,
      },
    });
}

/** The stored token for the background reader, or null when there is none or it can't be read. */
export function openGrant(row: { userId: string; tokenEnc: string | null }): string | null {
  if (!row.tokenEnc) return null;
  try {
    return decrypt<string>(row.tokenEnc, tokenBinding(row.userId));
  } catch {
    return null;
  }
}

/** Forgets someone's access. The hours already counted stay. */
export async function deleteGrant(userId: string, conn: Conn = db()) {
  await conn.delete(hackatimeGrants).where(eq(hackatimeGrants.userId, userId));
}

/** Whether we hold access for someone, for showing them the way to take it back. */
export async function hasGrant(userId: string): Promise<boolean> {
  const [row] = await db().select({ tokenEnc: hackatimeGrants.tokenEnc }).from(hackatimeGrants).where(eq(hackatimeGrants.userId, userId)).limit(1);
  return !!row?.tokenEnc;
}

/** They linked a Hackatime project: read it from its start at the next chance. Does nothing for someone we hold no access for. */
export async function linkedMore(userId: string, conn: Conn = db()) {
  await conn.update(hackatimeGrants).set({ fullRead: true, nextReadAt: new Date() }).where(eq(hackatimeGrants.userId, userId));
}
