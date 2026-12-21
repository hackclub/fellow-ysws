import "server-only";
import { inArray, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db";
import { outreachSegment, users } from "@/db/schema";
import { decrypt } from "@/lib/crypto";
import { piiBinding, type UserPii } from "@/lib/auth/session";
import type { Tx } from "@/lib/locks";
import { firstName } from "./messages";
import { suppressedHashes } from "./queue";

type Conn = Db | Tx;
export type Segment = (typeof outreachSegment.enumValues)[number];
export const SEGMENTS = outreachSegment.enumValues;

export const SEGMENT_LABEL: Record<Segment, string> = {
  signed_in_not_started: "Signed in, never started the form",
  started_not_submitted: "Started the form, never submitted",
  app_needs_changes_unseen: "Application needs changes, not seen yet",
  prototype_needs_changes_unseen: "Ship needs changes, not seen yet",
  approved_no_prototype: "Accepted, no ship in the last 7 days",
};

export const isSegment = (v: unknown): v is Segment => typeof v === "string" && (SEGMENTS as readonly string[]).includes(v);

export type SegmentFilter = { segment: Segment; from?: Date | null; to?: Date | null };

// Fund only. Without the program, someone who only signed in to Fellows Lite would be DMed about the Fund.
const hasStep = (step: string) =>
  sql`EXISTS (SELECT 1 FROM funnel_events fe WHERE fe.user_id = u.id AND fe.step = ${step} AND fe.program = 'fund')`;
const noApplication = sql`NOT EXISTS (SELECT 1 FROM applications a WHERE a.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM application_members am WHERE am.user_id = u.id)`;

const CONDITION: Record<Segment, SQL> = {
  // Partners join through an invite and never fill the form, so active partners aren't "not started".
  signed_in_not_started: sql`${hasStep("signed_in")} AND NOT ${hasStep("form_started")} AND ${noApplication}
    AND NOT EXISTS (SELECT 1 FROM team_members tm WHERE tm.user_id = u.id AND tm.role = 'partner' AND tm.released_at IS NULL)`,
  started_not_submitted: sql`${hasStep("form_started")} AND ${noApplication}`,
  app_needs_changes_unseen: sql`EXISTS (SELECT 1 FROM applications a WHERE a.user_id = u.id
    AND a.superseded_by_id IS NULL AND a.status = 'rejected_malformed' AND a.decision_seen_at IS NULL)`,
  // Keys predate ships (they're a database enum); the conditions are about ships.
  prototype_needs_changes_unseen: sql`EXISTS (SELECT 1 FROM ships s JOIN applications a ON a.id = s.application_id
    WHERE a.user_id = u.id AND s.status = 'needs_changes' AND s.message_seen_at IS NULL)`,
  approved_no_prototype: sql`EXISTS (SELECT 1 FROM applications a WHERE a.user_id = u.id
    AND a.superseded_by_id IS NULL AND a.status = 'approved'
    AND NOT EXISTS (SELECT 1 FROM program_exits pe WHERE pe.application_id = a.id)
    AND NOT EXISTS (SELECT 1 FROM ships s WHERE s.application_id = a.id AND s.submitted_at > now() - interval '7 days'))`,
};

/** User ids in the segment, oldest sign-in first. Banned users are never included. */
export async function segmentUserIds(conn: Conn, f: SegmentFilter): Promise<string[]> {
  const range = sql`${f.from ? sql`AND si.created_at >= ${f.from}` : sql``} ${f.to ? sql`AND si.created_at < ${f.to}` : sql``}`;
  const result = await conn.execute(sql`
    SELECT u.id
    FROM users u
    LEFT JOIN LATERAL (
      SELECT min(created_at) AS created_at FROM funnel_events WHERE user_id = u.id AND step = 'signed_in' AND program = 'fund'
    ) si ON true
    WHERE NOT EXISTS (SELECT 1 FROM program_bans pb WHERE pb.user_id = u.id)
      AND ${CONDITION[f.segment]}
      ${f.from || f.to ? sql`AND si.created_at IS NOT NULL ${range}` : sql``}
    ORDER BY si.created_at ASC NULLS LAST, u.id
  `);
  return result.rows.map((r) => String((r as { id: string }).id));
}

export type SegmentMember = {
  userId: string;
  name: string | null;
  givenName: string | null;
  firstName: string;
  hasSlackId: boolean;
  suppressed: boolean;
};

const BATCH = 500;

/** The segment with each person's display name, whether they have a Slack id, and whether they opted out. */
export async function segmentMembers(conn: Conn, f: SegmentFilter): Promise<SegmentMember[]> {
  const ids = await segmentUserIds(conn, f);
  const out: SegmentMember[] = [];
  for (let i = 0; i < ids.length; i += BATCH) {
    const chunk = ids.slice(i, i + BATCH);
    const rows = await conn
      .select({ id: users.id, hcIdHash: users.hcIdHash, piiEnc: users.piiEnc })
      .from(users)
      .where(inArray(users.id, chunk));
    const opted = await suppressedHashes(conn, rows.map((r) => r.hcIdHash));
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const id of chunk) {
      const r = byId.get(id);
      if (!r) continue;
      const pii = decrypt<UserPii>(r.piiEnc, piiBinding(r.id));
      out.push({
        userId: r.id,
        name: pii.name,
        givenName: pii.givenName ?? null,
        firstName: firstName({ name: pii.name, givenName: pii.givenName }),
        hasSlackId: !!pii.slackId,
        suppressed: opted.has(r.hcIdHash),
      });
    }
  }
  return out;
}
