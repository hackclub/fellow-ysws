import "server-only";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { liteParticipants, liteProjects, liteShips, liteShopOrders } from "@/db/schema";
import type { OnboardingFacts } from "./checklist";
import { liteActionUser } from "./guards";
import type { LiteState } from "./state";

// What the dashboard's tour and checklist need from the database. The two flags live on the
// participant's own row; everything else is read from what they have actually done.

/** The checklist's facts. `state` and the Hackatime check are already loaded by the dashboard; this adds two small queries. */
export async function loadOnboardingFacts(userId: string, state: LiteState, hackatimeConnected: boolean): Promise<OnboardingFacts> {
  const [ships, orders] = await Promise.all([
    // A ship that was ever submitted counts, whatever a reviewer decided.
    db()
      .select({ id: liteShips.id })
      .from(liteShips)
      .innerJoin(liteProjects, eq(liteProjects.id, liteShips.projectId))
      .where(and(eq(liteProjects.userId, userId), isNotNull(liteShips.submittedAt)))
      .limit(1),
    // An order counts even if it was refunded: they have been through the shop.
    db().select({ id: liteShopOrders.id }).from(liteShopOrders).where(eq(liteShopOrders.userId, userId)).limit(1),
  ]);
  return {
    hackatimeConnected,
    hasProject: state.projects.length > 0,
    hasProductiveDay: [...state.streak.byDay.values()].some((d) => d.productive),
    hasShip: ships.length > 0,
    hasOrder: orders.length > 0,
  };
}

/** Sets one of the participant's own onboarding flags, once. False when there is no signed-in participant. */
async function mark(column: "tourSeenAt" | "checklistDismissedAt", now: Date): Promise<boolean> {
  const user = await liteActionUser();
  if (!user) return false;
  const rows = await db()
    .update(liteParticipants)
    .set({ [column]: sql`coalesce(${liteParticipants[column]}, ${now})` })
    .where(eq(liteParticipants.userId, user.id))
    .returning({ userId: liteParticipants.userId });
  return rows.length > 0;
}

/** Records that the signed-in participant finished or skipped the tour. */
export const markTourSeen = (now: Date = new Date()) => mark("tourSeenAt", now);

/** Records that the signed-in participant dismissed the checklist. */
export const dismissChecklist = (now: Date = new Date()) => mark("checklistDismissedAt", now);
