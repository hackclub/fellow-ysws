import "server-only";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { applicationMembers, applications, ships } from "@/db/schema";

// "Seen" markers for outreach segments ("needs changes, not looked at yet"). Set from the
// applicant's own pages when they render; an admin viewing an application never sets them.

/** Records that a member of the application opened its latest decision. First view only. */
export async function markDecisionSeen(userId: string, applicationId: string) {
  await db()
    .update(applications)
    .set({ decisionSeenAt: new Date() })
    .where(
      and(
        eq(applications.id, applicationId),
        isNull(applications.decisionSeenAt),
        ne(applications.status, "submitted"),
        sql`(${applications.userId} = ${userId} OR EXISTS (
          SELECT 1 FROM ${applicationMembers}
          WHERE ${applicationMembers.applicationId} = ${applications.id} AND ${applicationMembers.userId} = ${userId}
        ))`,
      ),
    );
}

/** Records that the founder saw their ships' "needs changes" note or rejection message. First view only. */
export async function markShipMessageSeen(userId: string, applicationId: string) {
  await db()
    .update(ships)
    .set({ messageSeenAt: new Date() })
    .where(
      and(
        eq(ships.applicationId, applicationId),
        inArray(ships.status, ["needs_changes", "rejected"]),
        isNull(ships.messageSeenAt),
        sql`EXISTS (SELECT 1 FROM ${applications} WHERE ${applications.id} = ${ships.applicationId} AND ${applications.userId} = ${userId})`,
      ),
    );
}
