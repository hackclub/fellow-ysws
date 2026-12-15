import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, type Db } from "@/db";
import { users } from "@/db/schema";
import { decrypt } from "@/lib/crypto";
import { piiBinding, type UserPii } from "@/lib/auth/session";
import type { Tx } from "@/lib/locks";
import { lookupEmail, unifiedConfig } from "./lookup";

// Who is new to Hack Club, as stored on `users` (openspec/changes/auto-aid-for-newcomers/design.md).
// A person is looked up once. Until a lookup succeeds they have no result, which counts as "not new".

/**
 * Looks the person up in the unified database unless they already have a result, and stores the
 * answer. A lookup that couldn't be made stores nothing, so it's tried again next time.
 * Never throws: nothing that calls this may fail because of it.
 */
export async function ensureNewcomerChecked(userId: string): Promise<void> {
  try {
    if (!unifiedConfig()) return;
    const [row] = await db()
      .select({ piiEnc: users.piiEnc, checkedAt: users.newcomerCheckedAt })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!row || row.checkedAt) return;
    const { email } = decrypt<UserPii>(row.piiEnc, piiBinding(userId));
    const result = await lookupEmail(email);
    if (result === "unavailable") return;
    // Only the first answer is kept, whichever of two simultaneous checks gets here first.
    await db()
      .update(users)
      .set({ newcomer: result === "new", newcomerCheckedAt: new Date() })
      .where(and(eq(users.id, userId), isNull(users.newcomerCheckedAt)));
  } catch {
    // Not knowing is safe: the person just isn't treated as new.
  }
}

/** Which of these people are stored as new to Hack Club. */
export async function teamNewcomers(conn: Db | Tx, userIds: string[]): Promise<string[]> {
  if (!userIds.length) return [];
  const rows = await conn
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, userIds), eq(users.newcomer, true)));
  return rows.map((r) => r.id);
}
