import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

/**
 * Everyone who has signed up for Fellows Fund or Fellows Lite. Both sites create the same account
 * on first sign-in, so this is one row per person, however many times or places they signed in.
 */
export async function countSignups(): Promise<number> {
  const [{ n }] = await db().select({ n: sql<number>`count(*)::int` }).from(users);
  return n;
}
