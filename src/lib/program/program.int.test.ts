import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import { applications, programExits, programMessages, programMilestones, programThreads } from "@/db/schema";
import { jar } from "../../../test/cookie-jar";
import { resetDb } from "../../../test/db";
import { makeProgram, makeUser, signInAsAdmin } from "../../../test/factories";
import { fake, installFakeProviders } from "../../../test/fake-providers";

vi.mock("next/headers", async () => (await import("../../../test/cookie-jar")).nextHeadersMock());
const { programFor, programByApplication } = await import("./membership");
const admin = await import("./admin");
const team = await import("./team");
const { createSession } = await import("@/lib/auth/session");
const { resetSlackCache } = await import("@/lib/slack");
const { resetEnvCache } = await import("@/lib/env");

beforeEach(async () => {
  await resetDb();
  jar.clear();
  fake.reset();
  installFakeProviders();
  resetSlackCache();
});
afterAll(closeDb);

const ms = (title = "Ship a playable v1", amountCents: number | null = 20000) => ({ title, goal: "people outside the team can play it", amountCents });

async function milestoneIds(applicationId: string) {
  return (await db().select().from(programMilestones).where(eq(programMilestones.applicationId, applicationId))).map((m) => m.id);
}

describe("program membership", () => {
  it("resolves founder and partners of an approved project to the same program", async () => {
    const p = await makeProgram({ partners: 2 });
    const f = await programFor(p.founder.id);
    const partner = await programFor(p.partners[0].id);
    expect(f?.applicationId).toBe(p.applicationId);
    expect(f?.role).toBe("founder");
    expect(partner?.applicationId).toBe(p.applicationId);
    expect(partner?.role).toBe("partner");
    expect(f?.members.map((m) => m.role)).toEqual(["founder", "partner", "partner"]);
  });

  it("treats a solo founder as a team of one", async () => {
    const p = await makeProgram();
    expect((await programFor(p.founder.id))?.members).toHaveLength(1);
  });

  it("excludes aid, interview and rejected applications", async () => {
    for (const opts of [{ kind: "aid" as const }, { status: "interview" as const }, { status: "rejected_cut" as const }, { status: "submitted" as const }]) {
      const p = await makeProgram(opts);
      expect(await programFor(p.founder.id)).toBeNull();
      expect(await programByApplication(p.applicationId)).toBeNull();
    }
  });
});

describe("admin access", () => {
  it("refuses signed-out visitors and non-admins on every admin program function", async () => {
    const p = await makeProgram();
    const calls = [
      () => admin.listPrograms(),
      () => admin.getProgram(p.applicationId),
      () => admin.addNote(p.applicationId, "hi"),
      () => admin.addMilestone(p.applicationId, ms()),
      () => admin.markHit("00000000-0000-0000-0000-000000000000"),
      () => admin.markPaid("00000000-0000-0000-0000-000000000000", { amountCents: null, note: "" }),
      () => admin.replyAsAdmin("00000000-0000-0000-0000-000000000000", "hi"),
      () => admin.resolveThread("00000000-0000-0000-0000-000000000000"),
      () => admin.retrySlack("00000000-0000-0000-0000-000000000000"),
    ];
    for (const call of calls) await expect(call()).rejects.toThrow("Forbidden");
    const u = await makeUser("ident!not-admin");
    await createSession(u.id);
    for (const call of calls) await expect(call()).rejects.toThrow("Forbidden");
  });
});

describe("notes", () => {
  it("adds notes newest first with the author, and refuses blank ones", async () => {
    const me = await signInAsAdmin();
    const p = await makeProgram();
    expect(await admin.addNote(p.applicationId, "first")).toEqual({ ok: true });
    expect(await admin.addNote(p.applicationId, "second")).toEqual({ ok: true });
    expect((await admin.addNote(p.applicationId, "   ")).ok).toBe(false);
    const detail = await admin.getProgram(p.applicationId);
    expect(detail!.notes.map((n) => n.body)).toEqual(["second", "first"]);
    expect(detail!.notes[0].author).toBe(me.name);
  });

  it("never shows notes to the team", async () => {
    await signInAsAdmin();
    const p = await makeProgram({ partners: 1 });
    await admin.addNote(p.applicationId, "SECRET-ADMIN-NOTE");
    const seen = JSON.stringify(await team.portalProgram(p.partners[0].id));
    expect(seen).not.toContain("SECRET-ADMIN-NOTE");
  });

  it("refuses notes on applications that aren't in the program", async () => {
    await signInAsAdmin();
    const p = await makeProgram({ status: "interview" });
    expect(await admin.addNote(p.applicationId, "hi")).toEqual({ ok: false, error: "not_found" });
  });
});

describe("milestones", () => {
  it("adds funded and unpaid milestones and shows them to the team read-only", async () => {
    await signInAsAdmin();
    const p = await makeProgram({ partners: 1 });
    expect(await admin.addMilestone(p.applicationId, ms())).toEqual({ ok: true });
    expect(await admin.addMilestone(p.applicationId, ms("Launch on itch", null))).toEqual({ ok: true });
    const seen = await team.portalProgram(p.partners[0].id);
    expect(seen!.milestones).toEqual([
      expect.objectContaining({ title: "Ship a playable v1", amountCents: 20000, state: "open" }),
      expect.objectContaining({ title: "Launch on itch", amountCents: null, state: "open" }),
    ]);
    expect(Object.keys(seen!.milestones[0]).sort()).toEqual(["amountCents", "goal", "id", "state", "title"]);
  });

  it("validates title, goal and amount", async () => {
    await signInAsAdmin();
    const p = await makeProgram();
    expect((await admin.addMilestone(p.applicationId, { ...ms(), title: " " })).ok).toBe(false);
    expect((await admin.addMilestone(p.applicationId, { ...ms(), goal: "" })).ok).toBe(false);
    expect((await admin.addMilestone(p.applicationId, { ...ms(), amountCents: -5 })).ok).toBe(false);
  });

  it("moves open -> hit -> paid, records who and when, and allows undo", async () => {
    const me = await signInAsAdmin();
    const p = await makeProgram();
    await admin.addMilestone(p.applicationId, ms());
    const [id] = await milestoneIds(p.applicationId);

    expect(await admin.markPaid(id, { amountCents: null, note: "" })).toEqual({ ok: false, error: "wrong_state" });
    expect(await admin.markHit(id)).toEqual({ ok: true });
    let [m] = (await admin.getProgram(p.applicationId))!.milestones;
    expect(m).toMatchObject({ state: "hit", hitBy: me.name, owed: true });
    expect((await admin.listPrograms())[0].milestones).toMatchObject({ owed: 1, owedCents: 20000 });

    expect(await admin.markPaid(id, { amountCents: null, note: "PAID-NOTE" })).toEqual({ ok: true });
    [m] = (await admin.getProgram(p.applicationId))!.milestones;
    expect(m).toMatchObject({ state: "paid", paidAmountCents: 20000, paidBy: me.name, paidNote: "PAID-NOTE", owed: false });
    expect(JSON.stringify(await team.portalProgram(p.founder.id))).not.toContain("PAID-NOTE");

    expect(await admin.editMilestone(id, ms("changed"))).toEqual({ ok: false, error: "wrong_state" });
    expect(await admin.deleteMilestone(id)).toEqual({ ok: false, error: "wrong_state" });

    expect(await admin.undoPaid(id)).toEqual({ ok: true });
    expect(await admin.undoHit(id)).toEqual({ ok: true });
    [m] = (await admin.getProgram(p.applicationId))!.milestones;
    expect(m).toMatchObject({ state: "open", hitAt: null, paidAt: null, paidNote: null });
    expect(await admin.deleteMilestone(id)).toEqual({ ok: true });
  });

  it("records a different amount paid when given", async () => {
    await signInAsAdmin();
    const p = await makeProgram();
    await admin.addMilestone(p.applicationId, ms());
    const [id] = await milestoneIds(p.applicationId);
    await admin.markHit(id);
    await admin.markPaid(id, { amountCents: 15050, note: "" });
    expect((await admin.getProgram(p.applicationId))!.milestones[0].paidAmountCents).toBe(15050);
  });

  it("never marks an unpaid milestone paid", async () => {
    await signInAsAdmin();
    const p = await makeProgram();
    await admin.addMilestone(p.applicationId, ms("Unpaid", null));
    const [id] = await milestoneIds(p.applicationId);
    await admin.markHit(id);
    expect(await admin.markPaid(id, { amountCents: 100, note: "" })).toEqual({ ok: false, error: "no_amount" });
  });

  it("lets only one of two concurrent hits through", async () => {
    await signInAsAdmin();
    const p = await makeProgram();
    await admin.addMilestone(p.applicationId, ms());
    const [id] = await milestoneIds(p.applicationId);
    const results = await Promise.all([admin.markHit(id), admin.markHit(id)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });
});

describe("requests and threads", () => {
  it("lets a partner open a request that flags the team for admins", async () => {
    await signInAsAdmin();
    const p = await makeProgram({ partners: 1 });
    const other = await makeProgram();
    const r = await team.openRequest(p.partners[0].id, "resource", "intro to a publisher?");
    expect(r.ok).toBe(true);
    const list = await admin.listPrograms();
    expect(list[0]).toMatchObject({ applicationId: p.applicationId, flagged: true, unreadThreads: 1 });
    expect(list.find((x) => x.applicationId === other.applicationId)?.flagged).toBe(false);
    const founderView = await team.portalProgram(p.founder.id);
    expect(founderView!.threads).toEqual([expect.objectContaining({ kind: "resource", state: "open" })]);
  });

  it("refuses blank requests, unknown kinds and people outside the program", async () => {
    const p = await makeProgram();
    const outsider = await makeUser();
    expect((await team.openRequest(p.founder.id, "meeting", " ")).ok).toBe(false);
    expect((await team.openRequest(p.founder.id, "party", "hi")).ok).toBe(false);
    expect(await team.openRequest(outsider.id, "meeting", "hi")).toEqual({ ok: false, error: "not_in_program" });
  });

  it("keeps threads to the team: other people get nothing", async () => {
    const p = await makeProgram();
    const outsider = (await makeProgram()).founder;
    const r = await team.openRequest(p.founder.id, "meeting", "can we talk?");
    if (!r.ok) throw new Error("setup");
    expect(await team.teamThread(outsider.id, r.threadId)).toBeNull();
    expect(await team.replyAsTeam(outsider.id, r.threadId, "hi")).toEqual({ ok: false, error: "not_in_program" });
  });

  it("goes back and forth in order, with read markers on both sides", async () => {
    await signInAsAdmin();
    const p = await makeProgram({ partners: 1 });
    const r = await team.openRequest(p.partners[0].id, "meeting", "can we talk?");
    if (!r.ok) throw new Error("setup");

    const seen = await admin.getThread(p.applicationId, r.threadId);
    expect(seen!.thread.adminUnread).toBe(false);
    expect((await admin.listPrograms())[0].flagged).toBe(false);

    expect((await admin.replyAsAdmin(r.threadId, "sure, tuesday?")).ok).toBe(true);
    expect((await team.portalProgram(p.founder.id))!.threads[0].teamUnread).toBe(true);

    const t = await team.teamThread(p.founder.id, r.threadId);
    expect(t!.messages.map((m) => [m.fromTeam, m.body])).toEqual([
      [true, "can we talk?"],
      [false, "sure, tuesday?"],
    ]);
    expect(t!.messages[1].authorName).toBe("Fellows Fund team");
    expect((await team.portalProgram(p.partners[0].id))!.threads[0].teamUnread).toBe(false);

    expect(await team.replyAsTeam(p.founder.id, r.threadId, "tuesday works")).toEqual({ ok: true });
    expect((await admin.listPrograms())[0].flagged).toBe(true);
    expect((await admin.getThread(p.applicationId, r.threadId))!.messages).toHaveLength(3);
  });

  it("reopens a resolved thread when the team replies", async () => {
    await signInAsAdmin();
    const p = await makeProgram();
    const r = await team.openRequest(p.founder.id, "meeting", "can we talk?");
    if (!r.ok) throw new Error("setup");
    expect(await admin.resolveThread(r.threadId)).toEqual({ ok: true });
    expect(await admin.resolveThread(r.threadId)).toEqual({ ok: false, error: "wrong_state" });
    await team.replyAsTeam(p.founder.id, r.threadId, "one more thing");
    const [row] = await db().select().from(programThreads).where(eq(programThreads.id, r.threadId));
    expect(row.state).toBe("open");
    expect(await admin.resolveThread(r.threadId)).toEqual({ ok: true });
    expect(await admin.reopenThread(r.threadId)).toEqual({ ok: true });
  });

  it("only shows a thread on its own team's admin page", async () => {
    await signInAsAdmin();
    const p = await makeProgram();
    const other = await makeProgram();
    const r = await team.openRequest(p.founder.id, "meeting", "hi");
    if (!r.ok) throw new Error("setup");
    expect(await admin.getThread(other.applicationId, r.threadId)).toBeNull();
  });
});

describe("slack mirroring", () => {
  async function threadWithAdmin(opts: { adminSlack?: string | null; slackIds?: (string | null)[]; partners?: number } = {}) {
    await signInAsAdmin({ slackId: opts.adminSlack === undefined ? "UADMIN" : opts.adminSlack });
    const p = await makeProgram({ partners: opts.partners ?? 2, slackIds: opts.slackIds ?? ["U1", "U2", "U3"] });
    const r = await team.openRequest(p.founder.id, "resource", "need an intro");
    if (!r.ok) throw new Error("setup");
    return { ...p, threadId: r.threadId };
  }
  const lastAdminMessage = async (threadId: string) =>
    (await db().select().from(programMessages).where(eq(programMessages.threadId, threadId))).find((m) => m.authorRole === "admin")!;

  it("sends the token owner's reply to one group DM with the whole team, with a link back", async () => {
    const t = await threadWithAdmin();
    expect(await admin.replyAsAdmin(t.threadId, "here's the intro")).toEqual({ ok: true, slack: "sent" });
    expect(fake.slack.opened).toEqual([["U1", "U2", "U3"]]);
    expect(fake.slack.posts).toEqual([
      { channel: "G-U1-U2-U3", text: `here's the intro\n\n(reply on the platform: http://localhost:3000/submissions/requests/${t.threadId})` },
    ]);
    expect(await lastAdminMessage(t.threadId)).toMatchObject({ slackStatus: "sent", slackDetail: null, slackTs: "1.0001" });
  });

  it("uses a DM when only one member has a slack id, and counts who wasn't reached", async () => {
    const t = await threadWithAdmin({ slackIds: ["U1", null, null] });
    await admin.replyAsAdmin(t.threadId, "hi");
    expect(fake.slack.opened).toEqual([["U1"]]);
    expect(fake.slack.posts[0].channel).toBe("D-U1");
    expect(await lastAdminMessage(t.threadId)).toMatchObject({ slackStatus: "sent", slackDetail: "not_reached:2" });
  });

  it("keeps another admin's reply off slack", async () => {
    const t = await threadWithAdmin({ adminSlack: "USOMEONE-ELSE" });
    expect(await admin.replyAsAdmin(t.threadId, "hi")).toEqual({ ok: true, slack: "skipped" });
    expect(fake.slack.posts).toEqual([]);
    expect(await lastAdminMessage(t.threadId)).toMatchObject({ slackStatus: "skipped", slackDetail: "sender_not_token_owner" });
  });

  it("skips when nobody on the team has a slack id", async () => {
    const t = await threadWithAdmin({ slackIds: [null, null, null] });
    await admin.replyAsAdmin(t.threadId, "hi");
    expect(await lastAdminMessage(t.threadId)).toMatchObject({ slackStatus: "skipped", slackDetail: "no_member_slack_ids" });
  });

  it("skips when slack isn't configured", async () => {
    const t = await threadWithAdmin();
    const saved = process.env.SLACK_USER_TOKEN;
    process.env.SLACK_USER_TOKEN = "";
    resetEnvCache();
    try {
      expect(await admin.replyAsAdmin(t.threadId, "hi")).toEqual({ ok: true, slack: "skipped" });
    } finally {
      process.env.SLACK_USER_TOKEN = saved;
      resetEnvCache();
    }
    expect(await lastAdminMessage(t.threadId)).toMatchObject({ slackStatus: "skipped", slackDetail: "not_configured" });
  });

  it("saves the reply when slack fails, and a retry can send it", async () => {
    const t = await threadWithAdmin();
    fake.slack.failNext = "channel_not_found";
    expect(await admin.replyAsAdmin(t.threadId, "hello")).toEqual({ ok: true, slack: "failed" });
    const msg = await lastAdminMessage(t.threadId);
    expect(msg).toMatchObject({ slackStatus: "failed", slackDetail: "channel_not_found" });
    expect((await team.teamThread(t.founder.id, t.threadId))!.messages.map((m) => m.body)).toContain("hello");

    expect(await admin.retrySlack(msg.id)).toEqual({ ok: true, slack: "sent" });
    expect(fake.slack.posts).toHaveLength(1);
    expect(await admin.retrySlack(msg.id)).toEqual({ ok: false, error: "wrong_state" });
  });

  it("never posts team messages to slack", async () => {
    const t = await threadWithAdmin();
    await team.replyAsTeam(t.founder.id, t.threadId, "more detail");
    expect(fake.slack.posts).toEqual([]);
    const rows = await db().select().from(programMessages).where(eq(programMessages.threadId, t.threadId));
    expect(rows.every((r) => r.slackStatus === null)).toBe(true);
  });
});

describe("leaving the program", () => {
  it("refuses partners", async () => {
    const p = await makeProgram({ partners: 1 });
    expect(await team.leaveProgram(p.partners[0].id, "bye", true)).toEqual({ ok: false, error: "not_founder" });
    expect(await db().select().from(programExits)).toHaveLength(0);
  });

  it("needs a reason and the acknowledgement", async () => {
    const p = await makeProgram();
    expect((await team.leaveProgram(p.founder.id, "moving on", false)).ok).toBe(false);
    expect((await team.leaveProgram(p.founder.id, "moving on", "true")).ok).toBe(false);
    expect((await team.leaveProgram(p.founder.id, "  ", true)).ok).toBe(false);
    expect(await db().select().from(programExits)).toHaveLength(0);
  });

  it("ends the program for the whole team: threads close, requests stop, the application stays approved", async () => {
    await signInAsAdmin();
    const p = await makeProgram({ partners: 1 });
    const r = await team.openRequest(p.partners[0].id, "meeting", "hi");
    if (!r.ok) throw new Error("setup");
    await admin.addMilestone(p.applicationId, ms());
    await admin.addMilestone(p.applicationId, ms("Second"));
    const [owed, open] = await milestoneIds(p.applicationId);
    await admin.markHit(owed);

    expect(await team.leaveProgram(p.founder.id, "school got busy", true)).toEqual({ ok: true });
    expect(await team.leaveProgram(p.founder.id, "again", true)).toEqual({ ok: false, error: "already_left" });

    const [row] = await db().select().from(programThreads).where(eq(programThreads.id, r.threadId));
    expect(row.state).toBe("closed");
    expect((await team.portalProgram(p.partners[0].id))!.left).not.toBeNull();
    expect(await team.openRequest(p.partners[0].id, "meeting", "hi")).toEqual({ ok: false, error: "team_left" });
    expect(await team.replyAsTeam(p.partners[0].id, r.threadId, "hi")).toEqual({ ok: false, error: "closed" });
    expect(await admin.replyAsAdmin(r.threadId, "hi")).toEqual({ ok: false, error: "closed" });
    expect(await admin.resolveThread(r.threadId)).toEqual({ ok: false, error: "wrong_state" });

    expect(await admin.addMilestone(p.applicationId, ms())).toEqual({ ok: false, error: "team_left" });
    expect(await admin.markHit(open)).toEqual({ ok: false, error: "team_left" });
    expect(await admin.editMilestone(open, ms("x"))).toEqual({ ok: false, error: "team_left" });
    expect(await admin.markPaid(owed, { amountCents: null, note: "" })).toEqual({ ok: true });

    const [app] = await db().select().from(applications).where(eq(applications.id, p.applicationId));
    expect(app.status).toBe("approved");
  });

  it("flags the exit for admins until the team page is opened, with the reason", async () => {
    await signInAsAdmin();
    const p = await makeProgram();
    await team.leaveProgram(p.founder.id, "school got busy", true);
    expect((await admin.listPrograms())[0]).toMatchObject({ left: true, exitUnseen: true, flagged: true });
    const detail = await admin.getProgram(p.applicationId);
    expect(detail!.exit).toMatchObject({ reason: "school got busy", founderName: `Name ${p.founder.hcId}` });
    expect((await admin.listPrograms())[0]).toMatchObject({ left: true, exitUnseen: false, flagged: false });
  });
});
