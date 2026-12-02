import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, db } from "@/db";
import { applications, funnelEvents, programBans, ships } from "@/db/schema";
import { hcIdHash } from "@/lib/crypto";
import { resetDb } from "../../../test/db";
import { makeProgram, makeUser } from "../../../test/factories";
import { suppress } from "./queue";
import { segmentMembers, segmentUserIds, SEGMENTS, type Segment } from "./segments";

beforeEach(resetDb);
afterAll(closeDb);

const day = 86_400_000;

async function signedIn(opts: { daysAgo?: number; started?: boolean; slackId?: string | null } = {}) {
  const u = await makeUser(undefined, { slackId: opts.slackId ?? null });
  const at = new Date(Date.now() - (opts.daysAgo ?? 0) * day);
  await db().insert(funnelEvents).values({ step: "signed_in", userId: u.id, createdAt: at });
  if (opts.started) await db().insert(funnelEvents).values({ step: "form_started", userId: u.id, createdAt: at });
  return u;
}

let shipNumber = 0;
async function shipFor(applicationId: string, status: "draft" | "submitted" | "needs_changes", reviewerId: string, daysAgo = 0) {
  const at = new Date(Date.now() - daysAgo * day);
  await db().insert(ships).values({
    id: randomUUID(),
    applicationId,
    number: status === "draft" ? null : ++shipNumber,
    status,
    contentEnc: "x",
    savedAt: at,
    submittedAt: status === "draft" ? null : at,
    reviewedAt: status === "needs_changes" ? at : null,
    reviewedByUserId: status === "needs_changes" ? reviewerId : null,
    messageEnc: status === "needs_changes" ? "x" : null,
  });
}

async function membership() {
  const out: Record<Segment, string[]> = Object.fromEntries(SEGMENTS.map((s) => [s, []])) as unknown as Record<Segment, string[]>;
  for (const s of SEGMENTS) out[s] = (await segmentUserIds(db(), { segment: s })).sort();
  return out;
}

describe("outreach segments", () => {
  it("puts each person in exactly the segments they match", async () => {
    const reviewer = await makeUser();
    const onlySignedIn = await signedIn();
    const started = await signedIn({ started: true });
    const submitted = await makeProgram({ status: "submitted" });
    const unseen = await makeProgram({ status: "rejected_malformed" });
    const seen = await makeProgram({ status: "rejected_malformed" });
    await db().update(applications).set({ decisionSeenAt: new Date() }).where(eq(applications.id, seen.applicationId));
    const draft = await makeProgram({ partners: 1 });
    await shipFor(draft.applicationId, "draft", reviewer.id);
    const shipped = await makeProgram();
    await shipFor(shipped.applicationId, "submitted", reviewer.id);
    const changes = await makeProgram();
    await shipFor(changes.applicationId, "needs_changes", reviewer.id);
    // Shipped, but not in the last 7 days.
    const stale = await makeProgram();
    await shipFor(stale.applicationId, "submitted", reviewer.id, 8);
    const banned = await signedIn();
    await db().insert(programBans).values({ userId: banned.id });
    // A founder who submitted after signing in is no longer "not started".
    await db().insert(funnelEvents).values({ step: "signed_in", userId: submitted.founder.id });

    expect(await membership()).toEqual({
      signed_in_not_started: [onlySignedIn.id],
      started_not_submitted: [started.id],
      app_needs_changes_unseen: [unseen.founder.id],
      prototype_needs_changes_unseen: [changes.founder.id],
      approved_no_prototype: [draft.founder.id, stale.founder.id].sort(),
    });
  });

  it("limits to people who first signed in within the date range", async () => {
    const old = await signedIn({ daysAgo: 10 });
    const recent = await signedIn({ daysAgo: 1 });
    const ids = await segmentUserIds(db(), {
      segment: "signed_in_not_started",
      from: new Date(Date.now() - 3 * day),
      to: new Date(Date.now() + day),
    });
    expect(ids).toEqual([recent.id]);
    expect((await segmentUserIds(db(), { segment: "signed_in_not_started" })).sort()).toEqual([old.id, recent.id].sort());
  });

  it("reports names, Slack ids and opt-outs for the preview", async () => {
    const withSlack = await signedIn({ slackId: "U1", daysAgo: 2 });
    const noSlack = await signedIn({ daysAgo: 1 });
    await suppress(db(), hcIdHash(noSlack.hcId), "stop");
    const members = await segmentMembers(db(), { segment: "signed_in_not_started" });
    expect(members).toEqual([
      expect.objectContaining({ userId: withSlack.id, name: `Name ${withSlack.hcId}`, firstName: "Name", hasSlackId: true, suppressed: false }),
      expect.objectContaining({ userId: noSlack.id, hasSlackId: false, suppressed: true }),
    ]);
  });
});
