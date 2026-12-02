import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import { funnelEvents, slackCampaigns, slackDms } from "@/db/schema";
import { hcIdHash } from "@/lib/crypto";
import { jar } from "../../../test/cookie-jar";
import { resetDb } from "../../../test/db";
import { makeUser, signInAsAdmin } from "../../../test/factories";

vi.mock("next/headers", async () => (await import("../../../test/cookie-jar")).nextHeadersMock());
const { createCampaign, listCampaigns, previewCampaign } = await import("./campaigns");
const { suppress } = await import("./queue");
const { createSession } = await import("@/lib/auth/session");

beforeEach(async () => {
  await resetDb();
  jar.clear();
});
afterAll(closeDb);

async function signedIn(slackId: string | null = null) {
  const u = await makeUser(undefined, { slackId });
  await db().insert(funnelEvents).values({ step: "signed_in", userId: u.id });
  return u;
}

const input = (template = "hey {first_name}: {dashboard_url}") => ({ segment: "signed_in_not_started" as const, template });

describe("campaigns", () => {
  it("refuses non-admins everywhere", async () => {
    const u = await makeUser();
    await createSession(u.id);
    await expect(previewCampaign(input())).rejects.toThrow();
    await expect(createCampaign({ ...input(), id: crypto.randomUUID() })).rejects.toThrow();
    await expect(listCampaigns()).rejects.toThrow();
    expect(await db().select().from(slackCampaigns)).toHaveLength(0);
  });

  it("previews counts, names, a rendered sample and template errors", async () => {
    await signInAsAdmin();
    const a = await signedIn("U1");
    await signedIn(null);
    const c = await signedIn("U3");
    await suppress(db(), hcIdHash(c.hcId), "stop");
    const p = await previewCampaign(input());
    expect(p).toMatchObject({ willSend: 1, skipped: { noSlackId: 1, suppressed: 1 }, error: null });
    expect(p.recipients.map((r) => r.status).sort()).toEqual(["no_slack_id", "send", "suppressed"]);
    expect(p.recipients).toContainEqual({ name: `Name ${a.hcId}`, status: "send" });
    expect(p.sample).toMatch(/^hey Name: http.*\/submissions$/);

    const bad = await previewCampaign(input("hi {frist_name}"));
    expect(bad.error).toMatch(/Unknown placeholder: \{frist_name\}/);
    expect(bad.sample).toBeNull();
  });

  it("queues once per person, ignores a double submit, and leaves out opted-out people", async () => {
    await signInAsAdmin();
    await signedIn("U1");
    await signedIn(null);
    const opted = await signedIn("U3");
    await suppress(db(), hcIdHash(opted.hcId), "deleted");
    const id = crypto.randomUUID();
    expect(await createCampaign({ ...input(), id })).toEqual({ ok: true, queued: 2, duplicate: false });
    expect(await createCampaign({ ...input(), id })).toEqual({ ok: true, queued: 2, duplicate: true });
    const rows = await db().select().from(slackDms);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.kind === "campaign" && r.campaignId === id)).toBe(true);
    expect(rows.map((r) => r.userId)).not.toContain(opted.id);

    // Someone joining the segment later isn't added by a resubmit.
    await signedIn("U9");
    await createCampaign({ ...input(), id });
    expect(await db().select().from(slackDms)).toHaveLength(2);
  });

  it("refuses a bad template or an empty segment, and queues nothing", async () => {
    await signInAsAdmin();
    expect(await createCampaign({ ...input("{nope}"), id: crypto.randomUUID() })).toMatchObject({ ok: false });
    expect(await createCampaign({ ...input(), id: crypto.randomUUID() })).toMatchObject({ ok: false });
    expect(await db().select().from(slackCampaigns)).toHaveLength(0);
    expect(await db().select().from(slackDms)).toHaveLength(0);
  });

  it("lists campaigns with delivery counts", async () => {
    const admin = await signInAsAdmin();
    await signedIn("U1");
    await signedIn(null);
    const id = crypto.randomUUID();
    await createCampaign({ ...input(), id });
    const [first] = await db().select().from(slackDms);
    await db().update(slackDms).set({ state: "skipped", detail: "no_slack_id" }).where(eq(slackDms.id, first.id));
    const [c] = await listCampaigns();
    expect(c).toMatchObject({ id, segment: "signed_in_not_started", createdBy: admin.name, queued: 1, sent: 0, failed: 0, skipped: { no_slack_id: 1 } });
  });
});
