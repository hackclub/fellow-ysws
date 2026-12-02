import { sql } from "drizzle-orm";
import { db } from "@/db";

/** Empties every table between integration tests. */
export async function resetDb() {
  await db().execute(
    sql`TRUNCATE slack_suppressions, outreach_status, slack_dms, slack_poll_cursors, slack_campaigns, funnel_events, sessions, application_members, team_members, applications, teams, aid_claims, users RESTART IDENTITY CASCADE`,
  );
}
