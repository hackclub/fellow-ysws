import "server-only";
import { randomUUID } from "node:crypto";
import { desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { slackCampaigns, slackDms, users } from "@/db/schema";
import { decrypt } from "@/lib/crypto";
import { env } from "@/lib/env";
import { assertAdmin } from "@/lib/auth/guards";
import { piiBinding, type UserPii } from "@/lib/auth/session";
import { renderTemplate, templateErrorMessage, validateTemplate } from "./messages";
import { enqueue } from "./queue";
import { segmentMembers, type Segment, type SegmentFilter } from "./segments";

// Admin bulk DMs from the funnel page. Every export checks for an admin first.

export type CampaignInput = SegmentFilter & { template: string };

export type CampaignPreview = {
  /** Fresh id for the confirm step, so a double submit creates one campaign. */
  campaignId: string;
  willSend: number;
  skipped: { noSlackId: number; suppressed: number };
  recipients: { name: string; status: "send" | "no_slack_id" | "suppressed" }[];
  sample: string | null;
  error: string | null;
};

export async function previewCampaign(input: CampaignInput): Promise<CampaignPreview> {
  await assertAdmin();
  const invalid = validateTemplate(input.template);
  const members = await segmentMembers(db(), input);
  const recipients = members.map((m) => ({
    name: m.name?.trim() || m.firstName,
    status: m.suppressed ? ("suppressed" as const) : m.hasSlackId ? ("send" as const) : ("no_slack_id" as const),
  }));
  const first = members.find((m) => !m.suppressed && m.hasSlackId) ?? members[0];
  return {
    campaignId: randomUUID(),
    willSend: recipients.filter((r) => r.status === "send").length,
    skipped: {
      noSlackId: recipients.filter((r) => r.status === "no_slack_id").length,
      suppressed: recipients.filter((r) => r.status === "suppressed").length,
    },
    recipients,
    sample: invalid || !first ? null : renderTemplate(input.template, first, { appUrl: env().APP_URL }),
    error: invalid ? templateErrorMessage(invalid) : null,
  };
}

export type CreateCampaignResult =
  | { ok: true; queued: number; duplicate: boolean }
  | { ok: false; error: string };

/**
 * Records the campaign and queues one DM per recipient as the segment stands right now.
 * Re-sending the same id is a no-op. Opted-out people are left out; people without a Slack id are
 * queued and recorded as skipped by the sender.
 */
export async function createCampaign(input: CampaignInput & { id: string }): Promise<CreateCampaignResult> {
  const admin = await assertAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(input.id)) return { ok: false, error: "That preview expired. Preview again." };
  const invalid = validateTemplate(input.template);
  if (invalid) return { ok: false, error: templateErrorMessage(invalid) };
  return db().transaction(async (tx) => {
    const inserted = await tx
      .insert(slackCampaigns)
      .values({
        id: input.id,
        segment: input.segment,
        dateFrom: input.from ?? null,
        dateTo: input.to ?? null,
        template: input.template,
        createdByUserId: admin.id,
      })
      .onConflictDoNothing()
      .returning({ id: slackCampaigns.id });
    if (!inserted.length) {
      const [{ n }] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(slackDms)
        .where(eq(slackDms.campaignId, input.id));
      return { ok: true, queued: n, duplicate: true } as CreateCampaignResult;
    }
    const members = (await segmentMembers(tx, input)).filter((m) => !m.suppressed);
    if (!members.length) {
      // Nothing to send: don't keep an empty campaign around.
      await tx.delete(slackCampaigns).where(eq(slackCampaigns.id, input.id));
      return { ok: false, error: "No one in that segment can be messaged." } as CreateCampaignResult;
    }
    await enqueue(
      tx,
      members.map((m) => ({ userId: m.userId, kind: "campaign" as const, campaignId: input.id })),
    );
    return { ok: true, queued: members.length, duplicate: false } as CreateCampaignResult;
  });
}

export type CampaignSummary = {
  id: string;
  segment: Segment;
  dateFrom: Date | null;
  dateTo: Date | null;
  template: string;
  createdBy: string;
  createdAt: Date;
  queued: number;
  sent: number;
  failed: number;
  skipped: Record<string, number>;
};

/** Past campaigns, newest first, with delivery counts. No per-recipient message bodies. */
export async function listCampaigns(limit = 20): Promise<CampaignSummary[]> {
  await assertAdmin();
  const campaigns = await db().select().from(slackCampaigns).orderBy(desc(slackCampaigns.createdAt)).limit(limit);
  if (!campaigns.length) return [];
  const ids = campaigns.map((c) => c.id);
  const counts = await db()
    .select({ campaignId: slackDms.campaignId, state: slackDms.state, detail: slackDms.detail, n: sql<number>`count(*)::int` })
    .from(slackDms)
    .where(inArray(slackDms.campaignId, ids))
    .groupBy(slackDms.campaignId, slackDms.state, slackDms.detail);
  const creators = await db()
    .select({ id: users.id, piiEnc: users.piiEnc })
    .from(users)
    .where(inArray(users.id, [...new Set(campaigns.map((c) => c.createdByUserId))]));
  const names = new Map(
    creators.map((u) => {
      const pii = decrypt<UserPii>(u.piiEnc, piiBinding(u.id));
      return [u.id, pii.name ?? "an admin"];
    }),
  );
  return campaigns.map((c) => {
    const mine = counts.filter((r) => r.campaignId === c.id);
    const sum = (states: string[]) => mine.filter((r) => states.includes(r.state)).reduce((a, r) => a + r.n, 0);
    const skipped: Record<string, number> = {};
    for (const r of mine.filter((r) => r.state === "skipped")) skipped[r.detail ?? "other"] = (skipped[r.detail ?? "other"] ?? 0) + r.n;
    return {
      id: c.id,
      segment: c.segment,
      dateFrom: c.dateFrom,
      dateTo: c.dateTo,
      template: c.template,
      createdBy: names.get(c.createdByUserId) ?? "an admin",
      createdAt: c.createdAt,
      queued: sum(["queued", "sending"]),
      sent: sum(["sent"]),
      failed: sum(["failed"]),
      skipped,
    };
  });
}
