import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, db, pool } from "@/db";
import { outreachStatus, programBans, slackCampaigns, slackDms, slackPollCursors } from "@/db/schema";
import { hcIdHash } from "@/lib/crypto";
import { resetEnvCache } from "@/lib/env";
import { resetSlackCache } from "@/lib/slack";
import { resetDb } from "../../../test/db";
import { makeUser } from "../../../test/factories";
import { fake, installFakeProviders } from "../../../test/fake-providers";
import { enqueue, suppress } from "./queue";
import { tick } from "./worker";

const fast = { sendGapMs: 0 };

beforeEach(async () => {
  await resetDb();
  fake.reset();
  installFakeProviders();
  resetSlackCache();
});
afterAll(closeDb);

async function rows() {
  return db().select().from(slackDms).orderBy(slackDms.createdAt);
}
async function stateOf(id: string) {
  const [r] = await db().select().from(slackDms).where(eq(slackDms.id, id));
  return r;
}
async function queue(userId: string, kind: "welcome" | "review_update" | "stop_confirm") {
  await enqueue(db(), [{ userId, kind }]);
  const [r] = await db().select().from(slackDms).where(eq(slackDms.userId, userId)).orderBy(sql`${slackDms.createdAt} DESC`).limit(1);
  return r.id;
}
async function campaignFor(userIds: string[], template = "hi {first_name}") {
  const admin = await makeUser();
  const id = crypto.randomUUID();
  await db().insert(slackCampaigns).values({ id, segment: "signed_in_not_started", template, createdByUserId: admin.id });
  await enqueue(
    db(),
    userIds.map((userId) => ({ userId, kind: "campaign" as const, campaignId: id })),
  );
  return id;
}

describe("outreach sender", () => {
  it("sends a welcome DM as a one-to-one DM and starts watching the channel", async () => {
    const u = await makeUser("ident!ada", { slackId: "U1" });
    const id = await queue(u.id, "welcome");
    const res = await tick(fast);
    expect(res).toMatchObject({ ran: true, processed: 1 });
    expect(fake.slack.opened).toEqual([["U1"]]);
    expect(fake.slack.posts).toHaveLength(1);
    expect(fake.slack.posts[0].channel).toBe("D-U1");
    expect(fake.slack.posts[0].text).toMatch(/^hey Name! I'm super excited/);
    expect(fake.slack.posts[0].text).toContain("/apply");
    expect(await stateOf(id)).toMatchObject({ state: "sent", channelId: "D-U1", slackTs: "1.0001", attempts: 1 });
    expect(await db().select().from(slackPollCursors)).toMatchObject([{ channelId: "D-U1", userId: u.id, oldestTs: "1.0001" }]);
  });

  it("renders a campaign template per recipient", async () => {
    const u = await makeUser("ident!grace", { slackId: "U2" });
    await campaignFor([u.id], "yo {first_name}: {dashboard_url}");
    await tick(fast);
    expect(fake.slack.posts[0].text).toMatch(/^yo Name: http.*\/submissions$/);
  });

  it("records every skip reason without sending", async () => {
    const noSlack = await makeUser("ident!noslack");
    const self = await makeUser("ident!self", { slackId: "UADMIN" });
    const opted = await makeUser("ident!opted", { slackId: "U3" });
    const banned = await makeUser("ident!banned", { slackId: "U4" });
    const old = await makeUser("ident!old", { slackId: "U5" });
    await suppress(db(), hcIdHash(opted.hcId), "deleted");
    await db().insert(programBans).values({ userId: banned.id });
    const a = await queue(noSlack.id, "welcome");
    const b = await queue(self.id, "welcome");
    const c = await queue(opted.id, "review_update");
    await campaignFor([banned.id]);
    const e = await queue(old.id, "welcome");
    await db().update(slackDms).set({ createdAt: new Date(Date.now() - 25 * 3600_000) }).where(eq(slackDms.id, e));
    // A banned person still gets their neutral review update; only campaigns skip them.
    const f = await queue(banned.id, "review_update");

    await tick(fast);
    const all = await rows();
    const detail = (id: string) => all.find((r) => r.id === id)?.detail;
    expect(detail(a)).toBe("no_slack_id");
    expect(detail(b)).toBe("self");
    expect(detail(c)).toBe("suppressed");
    expect(all.find((r) => r.kind === "campaign")).toMatchObject({ state: "skipped", detail: "banned" });
    expect(detail(e)).toBe("expired");
    expect((await stateOf(f)).state).toBe("sent");
    expect(fake.slack.posts).toHaveLength(1);
  });

  it("skips everything as not_configured without a token", async () => {
    const u = await makeUser("ident!x", { slackId: "U1" });
    const id = await queue(u.id, "welcome");
    const saved = process.env.SLACK_USER_TOKEN;
    process.env.SLACK_USER_TOKEN = "";
    resetEnvCache();
    try {
      await tick(fast);
    } finally {
      process.env.SLACK_USER_TOKEN = saved;
      resetEnvCache();
    }
    expect(await stateOf(id)).toMatchObject({ state: "skipped", detail: "not_configured" });
  });

  it("retries a Slack error with backoff, then leaves it failed", async () => {
    const u = await makeUser("ident!x", { slackId: "U1" });
    const id = await queue(u.id, "welcome");
    fake.slack.failAll = "channel_not_found";
    let t = Date.now() + 1000; // a little ahead, so the row (stamped by the database clock) is due
    await tick({ ...fast, now: () => new Date(t) });
    expect(await stateOf(id)).toMatchObject({ state: "queued", attempts: 1, detail: "channel_not_found" });
    await tick({ ...fast, now: () => new Date(t) });
    expect((await stateOf(id)).attempts).toBe(1); // not due yet
    t += 3 * 60_000;
    await tick({ ...fast, now: () => new Date(t) });
    expect(await stateOf(id)).toMatchObject({ state: "queued", attempts: 2 });
    t += 5 * 60_000;
    await tick({ ...fast, now: () => new Date(t) });
    expect(await stateOf(id)).toMatchObject({ state: "failed", attempts: 3, detail: "channel_not_found" });
    const [status] = await db().select().from(outreachStatus);
    expect(status.lastSendError).toBe("channel_not_found");
  });

  it("fails a row stuck in sending instead of re-sending it", async () => {
    const u = await makeUser("ident!x", { slackId: "U1" });
    const id = await queue(u.id, "welcome");
    await db().update(slackDms).set({ state: "sending", updatedAt: new Date(Date.now() - 20 * 60_000) }).where(eq(slackDms.id, id));
    await tick(fast);
    expect(await stateOf(id)).toMatchObject({ state: "failed", detail: "interrupted" });
    expect(fake.slack.posts).toHaveLength(0);
  });

  it("sends each row once when ticks overlap", async () => {
    const ids = [];
    for (let i = 0; i < 5; i++) {
      const u = await makeUser(`ident!c${i}`, { slackId: `U${i + 10}` });
      ids.push(await queue(u.id, "welcome"));
    }
    const [a, b] = await Promise.all([tick(fast), tick(fast)]);
    expect([a.ran, b.ran].filter(Boolean)).toHaveLength(1);
    expect(fake.slack.posts).toHaveLength(5);
  });

  it("does nothing while another process holds the lock", async () => {
    const u = await makeUser("ident!x", { slackId: "U1" });
    await queue(u.id, "welcome");
    const other = await pool().connect();
    try {
      await other.query("SELECT pg_advisory_lock(hashtext('slack-outreach'))");
      expect((await tick(fast)).ran).toBe(false);
      expect(fake.slack.posts).toHaveLength(0);
      await other.query("SELECT pg_advisory_unlock(hashtext('slack-outreach'))");
    } finally {
      other.release();
    }
    expect((await tick(fast)).ran).toBe(true);
    expect(fake.slack.posts).toHaveLength(1);
  });
});

describe("STOP replies", () => {
  async function sentWelcome(hcId = "ident!ada", slackId = "U1") {
    const u = await makeUser(hcId, { slackId });
    await queue(u.id, "welcome");
    await tick(fast);
    return u;
  }

  it("suppresses on STOP TEXTING ME, skips queued DMs, and confirms once", async () => {
    const u = await sentWelcome();
    await campaignFor([u.id]);
    fake.slackReply("D-U1", "U1", "STOP TEXTING ME");
    const res = await tick(fast);
    expect(res.stopped).toBe(1);
    const all = await rows();
    expect(all.find((r) => r.kind === "campaign")).toMatchObject({ state: "skipped", detail: "suppressed" });
    expect(all.find((r) => r.kind === "stop_confirm")).toMatchObject({ state: "sent" });
    expect(fake.slack.posts.map((p) => p.text)).toEqual([
      expect.stringMatching(/^hey Name!/),
      "got it, you won't get any more messages from me here.",
    ]);

    // Later DMs never go out, and another "stop" doesn't send a second confirmation.
    await queue(u.id, "review_update");
    fake.slackReply("D-U1", "U1", "stop");
    await tick(fast);
    expect(fake.slack.posts).toHaveLength(2);
    expect((await rows()).filter((r) => r.kind === "stop_confirm")).toHaveLength(1);
  });

  it("ignores ordinary replies, words containing stop, and the admin's own messages", async () => {
    const u = await sentWelcome();
    fake.slackReply("D-U1", "U1", "thanks, I'll check it out");
    fake.slackReply("D-U1", "U1", "nonstop excitement");
    fake.slackReply("D-U1", "UADMIN", "please stop by the call later");
    await tick(fast);
    await queue(u.id, "review_update");
    await tick(fast);
    expect(fake.slack.posts).toHaveLength(2);
    // The cursor moved past what was read, so the next poll asks only for newer messages.
    const [cursor] = await db().select().from(slackPollCursors);
    expect(Number(cursor.oldestTs)).toBeGreaterThanOrEqual(4);
  });

  it("keeps sending when the token can't read history, and reports why", async () => {
    await sentWelcome();
    fake.slack.historyError = "missing_scope";
    const u2 = await makeUser("ident!b", { slackId: "U2" });
    await queue(u2.id, "welcome");
    await tick(fast);
    expect(fake.slack.posts).toHaveLength(2);
    const [status] = await db().select().from(outreachStatus);
    expect(status.lastPollError).toBe("missing_scope");
    fake.slack.historyError = null;
    await tick(fast);
    expect((await db().select().from(outreachStatus))[0].lastPollError).toBeNull();
  });

  it("never stores reply text", async () => {
    await sentWelcome();
    fake.slackReply("D-U1", "U1", "SECRET-REPLY-TEXT please stop");
    fake.slackReply("D-U1", "U1", "SECRET-OTHER-REPLY");
    await tick(fast);
    const tables = ["slack_dms", "slack_suppressions", "slack_poll_cursors", "outreach_status", "slack_campaigns", "users"];
    const dump = (await Promise.all(tables.map((t) => db().execute(sql.raw(`SELECT row_to_json(x)::text AS j FROM ${t} x`)))))
      .flatMap((r) => r.rows.map((row) => String((row as { j: string }).j)))
      .join("\n");
    expect(dump.length).toBeGreaterThan(50);
    expect(dump).not.toContain("SECRET-REPLY-TEXT");
    expect(dump).not.toContain("SECRET-OTHER-REPLY");
  });
});
