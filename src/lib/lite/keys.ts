import "server-only";
import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { env } from "@/lib/env";
import type { Tx } from "@/lib/locks";

/** Keyed hash for lookups and uniqueness without storing the value in the clear. */
export function liteKey(kind: "hackatime-project" | "lapse-link", value: string): string {
  return createHmac("sha256", Buffer.from(env().LOOKUP_KEY, "base64")).update(`lite-${kind}|${value}`, "utf8").digest("base64url");
}

/** Serialises one participant's Lite writes (create, log, submit, review) so they can't interleave. */
export async function lockParticipant(tx: Tx, userId: string) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"lite:" + userId}))`);
}

export const projectBinding = (column: "name_enc" | "description_enc" | "hackatime_project_enc" | "hackatime_id_enc", id: string) => ({
  table: "lite_projects",
  column,
  rowId: id,
});
export const lapseBinding = (column: "url_enc" | "journal_enc", id: string) => ({ table: "lite_lapse_entries", column, rowId: id });
export const shipBinding = (column: "content_enc" | "message_enc" | "justification_enc", id: string) => ({
  table: "lite_ships",
  column,
  rowId: id,
});
export const reviewBinding = (column: "message_enc" | "justification_enc" | "reviewer_enc", id: string) => ({ table: "lite_ship_reviews", column, rowId: id });
export const orderBinding = (id: string) => ({ table: "lite_shop_orders", column: "address_enc", rowId: id });
