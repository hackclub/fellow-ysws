import "../../../test/fake-screenshots";
import { screenshotFixture, withScreenshot } from "../../../test/screenshot-fixture";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import { applications, funnelEvents, shipReviews, ships, slackDms } from "@/db/schema";
import { jar } from "../../../test/cookie-jar";
import { resetDb } from "../../../test/db";
import { aidInput, forceDecision, makeProgram, makeUser, projectInput, signInAsAdmin } from "../../../test/factories";
import { fake, installFakeProviders } from "../../../test/fake-providers";

vi.mock("next/headers", async () => (await import("../../../test/cookie-jar")).nextHeadersMock());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const { decide, getApplicationDetail, listApplications } = await import("./service");
const { decideAction } = await import("@/app/admin/actions");
const { requireAdmin, requireAdminForAction } = await import("@/lib/auth/guards");
const { createSession } = await import("@/lib/auth/session");
const { getApplicantState, submitApplication: submitRaw } = await import("@/lib/applications/service");
const submitApplication = withScreenshot(submitRaw);
const { funnelReport } = await import("./funnel");
const { countPendingSync, syncReviewsToAirtable } = await import("@/lib/airtable/sync");
const { decideShip, getShipDetail, shipFeedRows } = await import("@/lib/prototypes/admin");
const { addMyHours, saveShip, portalShips } = await import("@/lib/prototypes/service");
const { decideShipAction } = await import("@/app/admin/actions");

/** Every admin data-layer function, called with harmless arguments. */
const adminDataCalls = (id: string) => ({
  listApplications: () => listApplications({}),
  getApplicationDetail: () => getApplicationDetail(id),
  decide: () => decide(id, "approve", "", "solid work"),
  funnelReport: () => funnelReport(new Date(0), new Date()),
  countPendingSync: () => countPendingSync(),
  syncReviewsToAirtable: () => syncReviewsToAirtable(),
  decideShip: () => decideShip(id, "approve", "", "solid work"),
  getShipDetail: () => getShipDetail(id),
  shipFeedRows: () => shipFeedRows(),
});

beforeEach(async () => {
  await resetDb();
  jar.clear();
  fake.reset();
  installFakeProviders();
});
afterAll(closeDb);

const admin = signInAsAdmin;

async function projectApp() {
  const u = await makeUser();
  fake.tokens.set(`t-${u.id}`, { sub: u.hcId });
  fake.projects.set(u.hcId, [{ name: "big-project", total_seconds: 9000 }]);
  const r = await submitApplication(u, projectInput, `t-${u.id}`);
  if (!r.ok) throw new Error("setup");
  return { user: u, id: r.id };
}

async function aidApp() {
  const u = await makeUser();
  const r = await submitApplication(u, aidInput, null);
  if (!r.ok) throw new Error("setup");
  return { user: u, id: r.id };
}

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("admin access", () => {
  it("refuses non-admins on every admin action and page guard", async () => {
    const u = await makeUser("ident!not-admin");
    await createSession(u.id);
    await expect(requireAdminForAction()).rejects.toThrow("Forbidden");
    await expect(decideAction(null, form({ id: "x", decision: "approve" }))).rejects.toThrow("Forbidden");
    await expect(requireAdmin()).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });

  it("refuses signed-out visitors", async () => {
    await expect(decideAction(null, form({ id: "x", decision: "approve" }))).rejects.toThrow("Forbidden");
    await expect(requireAdmin()).rejects.toThrow(/NEXT_REDIRECT/);
  });

  it("refuses signed-out visitors and non-admins in the data layer, not just the pages", async () => {
    const { id } = await aidApp();
    for (const [name, call] of Object.entries(adminDataCalls(id))) {
      jar.clear();
      await expect(call(), `${name} signed out`).rejects.toThrow("Forbidden");
      await createSession((await makeUser()).id);
      await expect(call(), `${name} as non-admin`).rejects.toThrow("Forbidden");
    }
    // Nothing was decided along the way.
    await signInAsAdmin();
    expect((await getApplicationDetail(id))?.app.status).toBe("submitted");
  });

  it("records the signed-in admin as the decider", async () => {
    const a = await signInAsAdmin();
    const { id } = await aidApp();
    await decide(id, "approve", "", "solid work");
    expect((await getApplicationDetail(id))?.decidedBy).toBe(`Name ident!admin1`);
    expect(a.isAdmin).toBe(true);
  });

  it("allows allowlisted admins", async () => {
    const a = await admin();
    await createSession(a.id);
    expect((await requireAdminForAction()).id).toBe(a.id);
  });
});

describe("review list", () => {
  it("filters by type and status", async () => {
    await admin();
    const p = await projectApp();
    const pendingAid = await aidApp();
    const decidedAid = await aidApp();
    await decide(decidedAid.id, "approve", "", "solid work");
    const rows = await listApplications({ kind: "aid", status: "submitted" });
    expect(rows.map((r) => r.id)).toEqual([pendingAid.id]);
    expect((await listApplications({})).map((r) => r.id).sort()).toEqual([p.id, pendingAid.id, decidedAid.id].sort());
  });
});

describe("decisions", () => {
  it("approves into an interview, recording who and when, and emits a decided event", async () => {
    await admin();
    const { id, user } = await projectApp();
    expect(await decide(id, "approve", "", "solid work")).toEqual({ ok: true });
    const d = await getApplicationDetail(id);
    expect(d?.app.status).toBe("interview");
    expect(d?.decidedBy).toBe("Name ident!admin1");
    expect(d?.app.decidedAt).toBeInstanceOf(Date);
    expect(d?.round2).toBeNull();
    const state = await getApplicantState(user);
    expect(state.live?.status).toBe("interview");
    // still under consideration: no new application, no deleting
    expect(state.canSubmit).toBe(false);
    const events = await db().select().from(funnelEvents);
    expect(events.find((e) => e.step === "decided")?.meta).toEqual({ decision: "interview" });
  });

  it.each(["reject_cut", "reject_malformed"] as const)("refuses %s with an empty note", async (decision) => {
    const a = await admin();
    const { id } = await projectApp();
    expect(await decide(id, decision, "   ")).toEqual({ ok: false, error: "note_required" });
    await createSession(a.id);
    expect(await decideAction(null, form({ id, decision, note: "" }))).toEqual({ error: expect.stringMatching(/required/) });
    expect((await getApplicationDetail(id))?.app.status).toBe("submitted");
  });

  it("refuses a second decision", async () => {
    await admin();
    const { id } = await projectApp();
    await decide(id, "reject_cut", "not this time", "too thin");
    expect(await decide(id, "approve", "", "solid work")).toEqual({ ok: false, error: "already_decided" });
    expect((await getApplicationDetail(id))?.app.status).toBe("rejected_cut");
  });

  it("malformed shows Needs changes with the note and allows resubmitting", async () => {
    await admin();
    const { id, user } = await aidApp();
    await decide(id, "reject_malformed", "the video is private");
    const state = await getApplicantState(user);
    expect(state.live).toMatchObject({ status: "rejected_malformed", note: "the video is private" });
    expect(state.canSubmit).toBe(true);
  });

  it("shows replaced applications as history on the resubmission", async () => {
    await admin();
    const { id, user } = await aidApp();
    await decide(id, "reject_malformed", "fix the link");
    const again = await submitApplication(user, aidInput, null);
    if (!again.ok) throw new Error("resubmit");
    const d = await getApplicationDetail(again.id);
    expect(d?.history.map((h) => [h.id, h.note])).toEqual([[id, "fix the link"]]);
    expect((await getApplicationDetail(id))?.live).toBe(false);
    // the replaced application can't be decided again
    expect(await decide(id, "approve", "", "solid work")).toEqual({ ok: false, error: "already_decided" });
  });
});

describe("four decision types", () => {
  it("requires a justification to approve or cut, and keeps it internal", async () => {
    await admin();
    const { id, user } = await projectApp();
    expect(await decide(id, "approve", "", "  ")).toEqual({ ok: false, error: "justification_required" });
    expect(await decide(id, "reject_cut", "not this time")).toEqual({ ok: false, error: "justification_required" });
    expect(await decide(id, "approve", "", "great demo, hours check out")).toEqual({ ok: true });
    expect((await getApplicationDetail(id))?.justification).toBe("great demo, hours check out");
    // the applicant's view never carries it
    expect(JSON.stringify((await getApplicantState(user)).live)).not.toContain("great demo");
  });

  it("needs changes takes a note and no justification", async () => {
    await admin();
    const { id } = await projectApp();
    expect(await decide(id, "reject_malformed", "fix the link", "ignored")).toEqual({ ok: true });
    expect((await getApplicationDetail(id))?.justification).toBeNull();
  });

  it("fraud bans the applicant: no reapplying, no aid, no note to them", async () => {
    await admin();
    const { id, user } = await projectApp();
    expect(await decide(id, "reject_fraud", "", "")).toEqual({ ok: false, error: "justification_required" });
    expect(await decide(id, "reject_fraud", "you cheated", "hours were faked with a script")).toEqual({ ok: true });
    const d = await getApplicationDetail(id);
    expect(d).toMatchObject({ banned: true, justification: "hours were faked with a script" });
    expect(d?.app).toMatchObject({ status: "rejected_fraud", note: null });
    expect(await getApplicantState(user)).toMatchObject({ canSubmit: false, aidAvailable: false, banned: true });
    const again = await submitApplication(user, projectInput, `t-${user.id}`);
    expect(again).toMatchObject({ ok: false, errors: { form: /can't apply/ } });
  });
});

describe("second-round interview", () => {
  async function invited(note = "") {
    await admin();
    const app = await projectApp();
    expect(await decide(app.id, "approve", note, "first pass")).toEqual({ ok: true });
    return app;
  }

  it("selects after the interview, keeping both rounds on record", async () => {
    const { id, user } = await invited("see you on the call");
    expect(await decide(id, "select", "great call", "strong interview")).toEqual({ ok: true });
    const d = await getApplicationDetail(id);
    expect(d?.app.status).toBe("approved");
    expect(d?.app.round2).toBe(true);
    expect(d?.app.note).toBe("great call");
    expect(d?.firstNote).toBe("see you on the call");
    expect(d?.justification).toBe("first pass");
    expect(d?.round2).toMatchObject({ decidedBy: "Name ident!admin1", note: "great call", justification: "strong interview" });
    expect(d?.round2?.decidedAt).toBeInstanceOf(Date);
    expect(d?.app.decidedAt).toEqual(d?.round2?.decidedAt);
    expect((await getApplicantState(user)).live?.status).toBe("approved");
    const events = await db().select().from(funnelEvents);
    expect(events.filter((e) => e.step === "decided").map((e) => e.meta)).toEqual([{ decision: "interview" }]);
    expect(events.filter((e) => e.step === "interviewed").map((e) => e.meta)).toEqual([{ decision: "approved" }]);
  });

  it("shows no note after selecting without one, even if the invite had one", async () => {
    const { id } = await invited("see you on the call");
    await decide(id, "select", "", "strong interview");
    expect((await getApplicationDetail(id))?.app.note).toBeNull();
  });

  it("cuts after the interview with a required note, and lets them apply again", async () => {
    const { id, user } = await invited();
    expect(await decide(id, "reject_cut", " ", "weak call")).toEqual({ ok: false, error: "note_required" });
    expect(await decide(id, "reject_cut", "not this round", "weak call")).toEqual({ ok: true });
    const state = await getApplicantState(user);
    expect(state.live).toMatchObject({ status: "rejected_cut", note: "not this round", round2: true });
    expect(state.canSubmit).toBe(true);
    expect((await getApplicationDetail(id))?.justification).toBe("first pass");
  });

  it("refuses needs changes and a second approve in round two", async () => {
    const { id } = await invited();
    expect(await decide(id, "reject_malformed", "fix it")).toEqual({ ok: false, error: "wrong_round" });
    expect(await decide(id, "approve", "", "again")).toEqual({ ok: false, error: "already_decided" });
    expect((await getApplicationDetail(id))?.app.status).toBe("interview");
  });

  it("refuses select before the interview stage", async () => {
    const a = await admin();
    const { id } = await projectApp();
    expect(await decide(id, "select", "", "skip ahead")).toEqual({ ok: false, error: "wrong_round" });
    await createSession(a.id);
    expect(await decideAction(null, form({ id, decision: "select", justification: "x" }))).toEqual({
      error: expect.stringMatching(/stage/),
    });
    expect((await getApplicationDetail(id))?.app.status).toBe("submitted");
  });

  it("leaves applications approved before interviews existed as final", async () => {
    const a = await admin();
    const { id } = await projectApp();
    await forceDecision(id, "approved", a.id);
    expect(await decide(id, "select", "", "x")).toEqual({ ok: false, error: "already_decided" });
    expect(await decide(id, "reject_cut", "n", "x")).toEqual({ ok: false, error: "already_decided" });
  });

  it("decides round two only once", async () => {
    const { id } = await invited();
    const results = await Promise.all([decide(id, "select", "", "a"), decide(id, "reject_cut", "n", "b")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({ ok: false, error: "already_decided" });
  });

  it("rejects for fraud after the interview and bans the founder", async () => {
    const { id, user } = await invited();
    expect(await decide(id, "reject_fraud", "", "faked hours")).toEqual({ ok: true });
    const d = await getApplicationDetail(id);
    expect(d?.app.status).toBe("rejected_fraud");
    expect(d?.banned).toBe(true);
    expect((await getApplicantState(user)).canSubmit).toBe(false);
  });
});

/** An accepted aid team (founder + 1 partner) with a ship: both add hours, the founder saves or submits. */
async function shippedShip({ submit = true } = {}) {
  const { applicationId, founder, partners } = await makeProgram({ kind: "aid", partners: 1 });
  const tokens: string[] = [];
  for (const [i, u] of [founder, partners[0]].entries()) {
    const token = `t-${u.id}`;
    fake.tokens.set(token, { sub: u.hcId });
    fake.projects.set(u.hcId, [{ name: `proto-${i}`, total_seconds: 15 * 3600 }]);
    fake.hackatimeIds.set(u.hcId, 9100 + Math.floor(Math.random() * 100000));
    expect((await addMyHours(u, `proto-${i}`, token)).ok).toBe(true);
    tokens.push(token);
  }
  const input = { codeUrl: "https://github.com/orpheus/proto", playableUrl: "https://proto.example.com", description: "the prototype" };
  const r = await saveShip(founder, { ...input, ackScreenshot: true }, screenshotFixture(), {}, { submit, hackatimeToken: tokens[0] });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  const [row] = await db().select().from(ships).where(eq(ships.applicationId, applicationId));
  return { id: row.id, applicationId, founder, partner: partners[0], tokens, input };
}

describe("ship review", () => {
  it("approves with a justification, recording who and when, and queues each member's record", async () => {
    const a = await signInAsAdmin();
    const { id } = await shippedShip();
    const before = await countPendingSync();
    expect(await decideShip(id, "approve", "", "real prototype, hours hold up")).toEqual({ ok: true });
    const d = (await getShipDetail(id))!;
    expect(d.ship.status).toBe("approved");
    expect(d.justification).toBe("real prototype, hours hold up");
    expect(d.reviews).toEqual([expect.objectContaining({ decision: "approve", justification: "real prototype, hours hold up", decidedBy: a.name ?? expect.any(String) })]);
    expect(await countPendingSync()).toBe(before + 2);
  });

  it("asks for changes with a note the whole team sees, and the founder resubmits the same number", async () => {
    await signInAsAdmin();
    const { id, founder, partner, tokens, input } = await shippedShip();
    expect(await decideShip(id, "needs_changes", "the playable link is down", "")).toEqual({ ok: true });
    expect((await portalShips(partner.id))!.working).toMatchObject({ status: "needs_changes", message: "the playable link is down" });
    const r = await saveShip(founder, { ...input, playableUrl: "https://fixed.example.com", ackScreenshot: true }, null, {}, { submit: true, hackatimeToken: tokens[0] });
    expect(r).toEqual({ ok: true, status: "submitted", number: 1 });
    expect((await shipFeedRows("submitted")).map((p) => p.id)).toEqual([id]);
    const d = (await getShipDetail(id))!;
    expect(d.reviews.map((x) => [x.decision, x.message])).toEqual([["needs_changes", "the playable link is down"]]);
  });

  it("rejects with a message every member sees", async () => {
    await signInAsAdmin();
    const { id, partner } = await shippedShip();
    expect(await decideShip(id, "reject", "the playable link is a placeholder", "")).toEqual({ ok: true });
    jar.clear();
    const seen = (await portalShips(partner.id))!;
    expect(seen.history[0]).toMatchObject({ status: "rejected", message: "the playable link is a placeholder" });
    expect(seen.working).toBeNull();
  });

  it("requires a message for changes and rejection, and a justification for approval", async () => {
    await signInAsAdmin();
    const { id } = await shippedShip();
    expect(await decideShip(id, "needs_changes", "  ", "")).toEqual({ ok: false, error: "message_required" });
    expect(await decideShip(id, "reject", "", "")).toEqual({ ok: false, error: "message_required" });
    expect(await decideShip(id, "approve", "", " ")).toEqual({ ok: false, error: "justification_required" });
    expect((await getShipDetail(id))!.ship.status).toBe("submitted");
  });

  it("decides each submission once", async () => {
    await signInAsAdmin();
    const { id } = await shippedShip();
    const results = await Promise.all([decideShip(id, "approve", "", "first"), decideShip(id, "reject", "second", "")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, error: "already_decided" }]);
    expect(await db().select().from(shipReviews)).toHaveLength(1);
  });

  it("can't review a draft", async () => {
    await signInAsAdmin();
    const { id } = await shippedShip({ submit: false });
    expect(await decideShip(id, "approve", "", "x")).toEqual({ ok: false, error: "already_decided" });
  });

  it("reports errors through the action", async () => {
    await signInAsAdmin();
    const { id } = await shippedShip();
    expect(await decideShipAction(null, form({ id, decision: "reject", message: "" }))).toEqual({
      error: "write a message to the team — it's required to ask for changes or reject",
    });
    expect(await decideShipAction(null, form({ id, decision: "approve", justification: "ok" }))).toEqual({ done: true });
  });

  it("refuses non-admins", async () => {
    const { id } = await shippedShip();
    for (const call of [() => decideShip(id, "approve", "", "x"), () => getShipDetail(id), () => shipFeedRows()]) {
      jar.clear();
      await expect(call()).rejects.toThrow("Forbidden");
      await createSession((await makeUser()).id);
      await expect(call()).rejects.toThrow("Forbidden");
    }
    await signInAsAdmin();
    expect((await getShipDetail(id))!.ship.status).toBe("submitted");
  });
});

describe("admin feed with ships", () => {
  it("lists submitted ships next to applications, never drafts", async () => {
    await signInAsAdmin();
    const app = await aidApp();
    const draft = await shippedShip({ submit: false });
    const sub = await shippedShip();
    const all = await listApplications({});
    expect(all.filter((r) => r.kind === "ship").map((r) => r.id)).toEqual([sub.id]);
    expect(all.some((r) => r.id === draft.id)).toBe(false);
    expect(all.find((r) => r.id === app.id)?.href).toBe(`/admin/applications/${app.id}`);
    expect(all.find((r) => r.id === sub.id)).toMatchObject({
      href: `/admin/ships/${sub.id}`,
      label: "Ship #1",
      statusLabel: "Pending",
      creditedSeconds: 30 * 3600,
    });
  });

  it("filters by type ship and status, including rejected", async () => {
    await signInAsAdmin();
    await aidApp();
    const a = await shippedShip();
    const b = await shippedShip();
    await decideShip(b.id, "reject", "not real", "");
    expect((await listApplications({ kind: "ship", status: "submitted" })).map((r) => r.id)).toEqual([a.id]);
    expect((await listApplications({ kind: "ship", status: "rejected" })).map((r) => r.id)).toEqual([b.id]);
    expect((await listApplications({ kind: "ship" })).map((r) => r.id).sort()).toEqual([a.id, b.id].sort());
    expect((await listApplications({ kind: "aid" })).every((r) => r.kind === "aid")).toBe(true);
  });
});

describe("review update DMs", () => {
  const queuedFor = async () =>
    (await db().select().from(slackDms))
      .filter((d) => d.kind === "review_update" && d.state === "queued")
      .map((d) => d.userId)
      .sort();

  it("queues one for every member on every application decision, and resets seen", async () => {
    await admin();
    const p = await makeProgram({ partners: 2, status: "submitted" });
    await db().update(applications).set({ decisionSeenAt: new Date() }).where(eq(applications.id, p.applicationId));
    expect(await decide(p.applicationId, "reject_malformed", "fix the link")).toEqual({ ok: true });
    expect(await queuedFor()).toEqual([p.founder.id, ...p.partners.map((x) => x.id)].sort());
    const [row] = await db().select().from(applications).where(eq(applications.id, p.applicationId));
    expect(row.decisionSeenAt).toBeNull();
  });

  it("queues one after fraud and after the interview-round decision", async () => {
    await admin();
    const fraud = await projectApp();
    expect(await decide(fraud.id, "reject_fraud", "", "faked hours")).toEqual({ ok: true });
    expect(await queuedFor()).toEqual([fraud.user.id]);

    await db().update(slackDms).set({ state: "sent" });
    const app = await projectApp();
    expect(await decide(app.id, "approve", "", "first pass")).toEqual({ ok: true });
    await db().update(slackDms).set({ state: "sent" });
    expect(await decide(app.id, "approve", "", "selected", null)).toMatchObject({ ok: false });
    expect(await decide(app.id, "reject_cut", "not this time", "weak")).toEqual({ ok: true });
    expect(await queuedFor()).toEqual([app.user.id]);
  });

  it("queues nothing for a refused decision", async () => {
    await admin();
    const { id } = await projectApp();
    expect(await decide(id, "reject_malformed", "")).toEqual({ ok: false, error: "note_required" });
    expect(await decide(id, "approve", "", "ok")).toEqual({ ok: true });
    await db().delete(slackDms);
    expect(await decide(id, "reject_malformed", "x")).toMatchObject({ ok: false });
    expect(await queuedFor()).toEqual([]);
  });

  it("queues one for the founder and every member who put hours in, on each ship review", async () => {
    await signInAsAdmin();
    const { id, founder, partner } = await shippedShip();
    await db().update(ships).set({ messageSeenAt: new Date() }).where(eq(ships.id, id));
    expect(await decideShip(id, "needs_changes", "link is down", "")).toEqual({ ok: true });
    expect(await queuedFor()).toEqual([founder.id, partner.id].sort());
    const [row] = await db().select().from(ships).where(eq(ships.id, id));
    expect(row.messageSeenAt).toBeNull();
    // Another review lands before the sender runs: still one DM each.
    await db().insert(slackDms).values({ userId: founder.id, kind: "review_update" }).onConflictDoNothing();
    expect((await db().select().from(slackDms)).filter((d) => d.userId === founder.id)).toHaveLength(1);
  });

  it("queues them when a ship is approved or rejected", async () => {
    await signInAsAdmin();
    const { id, founder, partner } = await shippedShip();
    expect(await decideShip(id, "reject", "not yet", "")).toEqual({ ok: true });
    expect(await queuedFor()).toEqual([founder.id, partner.id].sort());
  });
});
