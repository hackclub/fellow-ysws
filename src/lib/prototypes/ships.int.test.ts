import { screenshotStore } from "../../../test/fake-screenshots";
import { screenshotFixture, withScreenshot } from "../../../test/screenshot-fixture";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import { programExits, shipContributions, ships, shipSubmissions } from "@/db/schema";
import { decrypt } from "@/lib/crypto";
import type { ShipInput } from "@/lib/applications/shared";
import { jar } from "../../../test/cookie-jar";
import { resetDb } from "../../../test/db";
import { forceDecision, makeProgram, makeUser, projectInput, signInAsAdmin } from "../../../test/factories";
import { fake, installFakeProviders } from "../../../test/fake-providers";

vi.mock("next/headers", async () => (await import("../../../test/cookie-jar")).nextHeadersMock());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const svc = await import("./service");
const { decideShip } = await import("./admin");
const { submitApplication: submitRaw } = await import("@/lib/applications/service");
const submitApplication = withScreenshot(submitRaw);
const { createSession } = await import("@/lib/auth/session");
const { saveHackatimeToken } = await import("@/lib/hackatime");
const { saveShipAction, addMyHoursAction } = await import("@/app/submissions/ship-actions");

const H = 3600;

beforeEach(async () => {
  await resetDb();
  jar.clear();
  fake.reset();
  installFakeProviders();
  screenshotStore.putScreenshot.mockClear();
});
afterAll(closeDb);

let nextHackatimeId = 7000;

/** Gives a user a Hackatime account with these projects; returns their token. */
function hackatime(u: { id: string; hcId: string }, projects: { name: string; total_seconds: number }[]) {
  const token = `tok-${u.id}`;
  fake.tokens.set(token, { sub: u.hcId });
  fake.projects.set(u.hcId, projects);
  if (!fake.hackatimeIds.has(u.hcId)) fake.hackatimeIds.set(u.hcId, nextHackatimeId++);
  return token;
}

const content = (over: ShipInput = {}): ShipInput => ({
  codeUrl: "https://github.com/orpheus/synth",
  playableUrl: "https://synth.example.com",
  description: "PLAINTEXT-SHIP",
  ackScreenshot: true,
  ...over,
});

/** An accepted aid team (no application hours to subtract) with `partners` partners. */
async function aidTeam(partners = 1) {
  const t = await makeProgram({ kind: "aid", partners });
  const founderToken = hackatime(t.founder, [{ name: "synth", total_seconds: 30 * H }]);
  const partnerTokens = t.partners.map((p) => hackatime(p, [{ name: "synth-p", total_seconds: 30 * H }]));
  return { ...t, founderToken, partnerTokens };
}

const shipRows = async (applicationId: string) =>
  db().select().from(ships).where(eq(ships.applicationId, applicationId)).orderBy(ships.createdAt);

async function approve(shipId: string) {
  await signInAsAdmin();
  const r = await decideShip(shipId, "approve", "", "real work");
  jar.clear();
  return r;
}

describe("who can ship", () => {
  it.each(["interview", "rejected_cut"] as const)("refuses an application in %s", async (status) => {
    const u = await makeUser();
    const token = hackatime(u, [{ name: "big-project", total_seconds: 20 * H }]);
    const r = await submitApplication(u, projectInput, token);
    if (!r.ok) throw new Error("setup");
    await forceDecision(r.id, status, (await makeUser()).id);
    expect(await svc.addMyHours(u, "big-project", token)).toEqual({ ok: false, errors: { form: svc.SHIP_REFUSED.not_accepted } });
    expect(await svc.portalShips(u.id)).toBeNull();
  });

  it("refuses a team that left the program, but still shows its history", async () => {
    const t = await aidTeam(0);
    await db().insert(programExits).values({ applicationId: t.applicationId, founderUserId: t.founder.id, reasonEnc: "x", acknowledgedAt: new Date() });
    expect(await svc.addMyHours(t.founder, "synth", t.founderToken)).toEqual({ ok: false, errors: { form: svc.SHIP_REFUSED.exited } });
    expect(await svc.saveShip(t.founder, content(), screenshotFixture(), {}, { submit: false })).toEqual({
      ok: false,
      errors: { form: svc.SHIP_REFUSED.exited },
    });
    expect((await svc.portalShips(t.founder.id))?.exited).toBe(true);
  });

  it("refuses someone who isn't on the accepted application", async () => {
    await aidTeam(0);
    const stranger = await makeUser();
    expect(await svc.addMyHours(stranger, "x", hackatime(stranger, [{ name: "x", total_seconds: H }]))).toEqual({
      ok: false,
      errors: { form: svc.SHIP_REFUSED.not_accepted },
    });
  });

  it("lets a partner add hours, but not save or submit", async () => {
    const t = await aidTeam(1);
    expect((await svc.addMyHours(t.partners[0], "synth-p", t.partnerTokens[0])).ok).toBe(true);
    expect(await svc.saveShip(t.partners[0], content(), screenshotFixture(), {}, { submit: true })).toEqual({
      ok: false,
      errors: { form: svc.SHIP_REFUSED.not_founder },
    });
  });

  it("goes through the server actions as the signed-in member", async () => {
    const t = await aidTeam(1);
    await createSession(t.partners[0].id);
    await saveHackatimeToken(t.partners[0].id, t.partnerTokens[0]);
    const hours = new FormData();
    hours.set("hackatimeProject", "synth-p");
    await expect(addMyHoursAction(null, hours)).rejects.toThrow(/NEXT_REDIRECT/);
    const form = new FormData();
    for (const [k, v] of Object.entries(content())) form.set(k, v === true ? "on" : String(v));
    form.set("screenshot", screenshotFixture());
    form.set("intent", "submit");
    expect(await saveShipAction(null, form)).toEqual({ errors: { form: svc.SHIP_REFUSED.not_founder } });
  });
});

describe("hours", () => {
  it("reads each member's hours with their own token and refuses without Hackatime", async () => {
    const t = await aidTeam(1);
    expect(await svc.addMyHours(t.partners[0], "synth-p", null)).toEqual({
      ok: false,
      errors: { hackatimeProject: "reconnect hackatime so we can confirm your hours, then try again" },
    });
    expect(await svc.addMyHours(t.partners[0], "synth-p", t.founderToken)).toEqual({
      ok: false,
      errors: { hackatimeProject: "that project isn't one of your hackatime projects" },
    });
    expect(await svc.addMyHours(t.partners[0], "synth-p", t.partnerTokens[0])).toEqual({ ok: true, availableSeconds: 30 * H });
  });

  it("doesn't count the founder's application hours again", async () => {
    const u = await makeUser();
    const token = hackatime(u, [{ name: "big-project", total_seconds: 12 * H }]);
    const r = await submitApplication(u, projectInput, token);
    if (!r.ok) throw new Error("setup");
    await forceDecision(r.id, "approved", (await makeUser()).id);
    fake.projects.set(u.hcId, [{ name: "big-project", total_seconds: 40 * H }]);
    expect(await svc.addMyHours(u, "big-project", token)).toEqual({ ok: true, availableSeconds: 28 * H });
  });

  it("refreshes hours and lowers the founder's amount when less is available", async () => {
    const t = await aidTeam(1);
    await svc.addMyHours(t.partners[0], "synth-p", t.partnerTokens[0]);
    const [draft] = await shipRows(t.applicationId);
    const contribution = async () => (await db().select().from(shipContributions).where(eq(shipContributions.shipId, draft.id)))[0];
    expect((await contribution()).putInSeconds).toBe(30 * H);
    fake.projects.set(t.partners[0].hcId, [{ name: "synth-p", total_seconds: 20 * H }]);
    await svc.addMyHours(t.partners[0], "synth-p", t.partnerTokens[0]);
    expect((await contribution()).putInSeconds).toBe(20 * H);
  });
});

describe("several Hackatime projects added together", () => {
  /** A solo accepted team whose founder's work is spread over three Hackatime projects. */
  async function spread() {
    const t = await makeProgram({ kind: "aid", partners: 0 });
    const token = hackatime(t.founder, [
      { name: "app", total_seconds: 6 * H },
      { name: "api", total_seconds: 5 * H },
      { name: "docs", total_seconds: 2 * H },
    ]);
    return { ...t, token };
  }
  const mine = async (t: { founder: { id: string } }) => (await svc.portalShips(t.founder.id))!.working!.contributions[0];

  it("adds the hours on every project picked, and keeps each one's own numbers", async () => {
    const t = await spread();
    expect(await svc.addMyHours(t.founder, ["app", "api"], t.token)).toEqual({ ok: true, availableSeconds: 11 * H });
    const c = await mine(t);
    expect(c).toMatchObject({ project: "app and api", loggedSeconds: 11 * H, availableSeconds: 11 * H, putInSeconds: 11 * H });
    expect(c.projects.map((p) => [p.name, p.loggedSeconds, p.putInSeconds])).toEqual([["app", 6 * H, 6 * H], ["api", 5 * H, 5 * H]]);
  });

  it("reaches the 10h a ship needs with projects that are each too small", async () => {
    const t = await spread();
    await svc.addMyHours(t.founder, "app", t.token);
    const alone = await svc.saveShip(t.founder, content(), screenshotFixture(), {}, { submit: true, hackatimeToken: t.token });
    expect(!alone.ok && alone.errors.split).toMatch(/6\.0h of the 10h/);
    await svc.addMyHours(t.founder, ["app", "api"], t.token);
    expect(await svc.saveShip(t.founder, content(), screenshotFixture(), { [t.founder.id]: 11 * H }, { submit: true, hackatimeToken: t.token })).toEqual({ ok: true, status: "submitted", number: 1 });
  });

  it("claims each project's own share once the ship is approved, so none is counted again", async () => {
    const t = await spread();
    await svc.addMyHours(t.founder, ["app", "api"], t.token);
    // 10h of the 11h: all 6h of app, and 4h of api.
    await svc.saveShip(t.founder, content(), screenshotFixture(), { [t.founder.id]: 10 * H }, { submit: true, hackatimeToken: t.token });
    await approve((await shipRows(t.applicationId))[0].id);
    const claims = await svc.claimsOf(db(), t.founder.id);
    expect(claims.map((c) => [c.project, c.seconds, c.source])).toEqual([["app", 6 * H, "ship"], ["api", 4 * H, "ship"]]);

    // Next ship: app has nothing left, api has its last hour, docs is untouched.
    expect(await svc.addMyHours(t.founder, ["app", "api", "docs"], t.token)).toEqual({ ok: true, availableSeconds: 3 * H });
    expect((await mine(t)).projects.map((p) => [p.name, p.availableSeconds])).toEqual([["app", 0], ["api", H], ["docs", 2 * H]]);
    // And picking one of them alone still knows what it has left.
    expect(await svc.addMyHours(t.founder, "api", t.token)).toEqual({ ok: true, availableSeconds: H });
  });

  it("re-reads every one of the founder's projects on submit", async () => {
    const t = await spread();
    await svc.addMyHours(t.founder, ["app", "api"], t.token);
    fake.projects.set(t.founder.hcId, [{ name: "app", total_seconds: 9 * H }, { name: "api", total_seconds: 5 * H }]);
    expect((await svc.saveShip(t.founder, content(), screenshotFixture(), { [t.founder.id]: 14 * H }, { submit: true, hackatimeToken: t.token })).ok).toBe(true);
    const [c] = await db().select().from(shipContributions);
    expect(c).toMatchObject({ loggedSeconds: 14 * H, claimedSeconds: 0, putInSeconds: 14 * H });
    expect(svc.contributionProjects(c).map((p) => [p.name, p.loggedSeconds, p.putInSeconds])).toEqual([["app", 9 * H, 9 * H], ["api", 5 * H, 5 * H]]);
  });

  it("lowers the founder's amount to what's left when the picked projects change", async () => {
    const t = await spread();
    await svc.addMyHours(t.founder, ["app", "api"], t.token);
    expect(await svc.addMyHours(t.founder, ["docs"], t.token)).toEqual({ ok: true, availableSeconds: 2 * H });
    expect(await mine(t)).toMatchObject({ project: "docs", putInSeconds: 2 * H });
  });

  it("refuses a project that isn't theirs, naming it, and ignores repeats and blanks", async () => {
    const t = await spread();
    expect(await svc.addMyHours(t.founder, ["app", "someone-elses"], t.token)).toEqual({
      ok: false,
      errors: { hackatimeProject: "someone-elses isn't one of your hackatime projects" },
    });
    expect(await svc.addMyHours(t.founder, ["app", " app ", ""], t.token)).toEqual({ ok: true, availableSeconds: 6 * H });
    expect(await svc.addMyHours(t.founder, [], t.token)).toEqual({ ok: false, errors: { hackatimeProject: "pick a hackatime project" } });
  });

  it("takes every ticked project from the form", async () => {
    const t = await spread();
    await createSession(t.founder.id);
    await saveHackatimeToken(t.founder.id, t.token);
    const hours = new FormData();
    hours.append("hackatimeProject", "app");
    hours.append("hackatimeProject", "docs");
    await expect(addMyHoursAction(null, hours)).rejects.toThrow(/NEXT_REDIRECT/);
    expect(await mine(t)).toMatchObject({ project: "app and docs", availableSeconds: 8 * H });
  });

  it("doesn't count the hours of an application paid with several projects again", async () => {
    const u = await makeUser();
    const token = hackatime(u, [{ name: "app", total_seconds: 3 * H }, { name: "api", total_seconds: 4 * H }, { name: "docs", total_seconds: 9 * H }]);
    const r = await submitApplication(u, { ...projectInput, hackatimeProject: undefined, hackatimeProjects: ["app", "api"] }, token);
    if (!r.ok) throw new Error("setup");
    await forceDecision(r.id, "approved", (await makeUser()).id);
    fake.projects.set(u.hcId, [{ name: "app", total_seconds: 10 * H }, { name: "api", total_seconds: 4 * H }, { name: "docs", total_seconds: 9 * H }]);
    expect(await svc.addMyHours(u, ["app", "api", "docs"], token)).toEqual({ ok: true, availableSeconds: 7 * H + 0 + 9 * H });
  });
});

describe("saving and submitting", () => {
  async function readyTeam() {
    const t = await aidTeam(1);
    await svc.addMyHours(t.founder, "synth", t.founderToken);
    await svc.addMyHours(t.partners[0], "synth-p", t.partnerTokens[0]);
    return t;
  }
  const split = (t: Awaited<ReturnType<typeof aidTeam>>, f: number, p: number) => ({ [t.founder.id]: f * H, [t.partners[0].id]: p * H });

  it("needs 10h per person, and numbers ships #1, #2", async () => {
    const t = await readyTeam();
    const under = await svc.saveShip(t.founder, content(), screenshotFixture(), split(t, 10, 9), { submit: true, hackatimeToken: t.founderToken });
    expect(!under.ok && under.errors.split).toMatch(/19\.0h of the 20h/);
    // The refused attempt saved nothing, so its screenshot wasn't kept either.
    const r = await svc.saveShip(t.founder, content(), screenshotFixture(), split(t, 10, 10), { submit: true, hackatimeToken: t.founderToken });
    expect(r).toEqual({ ok: true, status: "submitted", number: 1 });
    await approve((await shipRows(t.applicationId))[0].id);

    // Ship #2: 20h each are left, and the new draft starts from ship #1's content.
    await svc.addMyHours(t.founder, "synth", t.founderToken);
    await svc.addMyHours(t.partners[0], "synth-p", t.partnerTokens[0]);
    const view = (await svc.portalShips(t.founder.id))!;
    expect(view.nextNumber).toBe(2);
    expect(view.working!.content.description).toBe("PLAINTEXT-SHIP");
    expect(view.working!.contributions.map((c) => c.availableSeconds)).toEqual([20 * H, 20 * H]);
    const second = await svc.saveShip(t.founder, content({ description: "week 2" }), null, split(t, 15, 5), {
      submit: true,
      hackatimeToken: t.founderToken,
    });
    expect(second).toEqual({ ok: true, status: "submitted", number: 2 });
  });

  it("keeps every submission with its hours, and none for a draft or a refused submit", async () => {
    const t = await readyTeam();
    const submissions = () => db().select().from(shipSubmissions).orderBy(shipSubmissions.submittedAt);
    await svc.saveShip(t.founder, content(), screenshotFixture(), split(t, 10, 9), { submit: true, hackatimeToken: t.founderToken });
    await svc.saveShip(t.founder, content(), screenshotFixture(), split(t, 10, 10), { submit: false });
    expect(await submissions()).toHaveLength(0);
    await svc.saveShip(t.founder, content(), null, split(t, 10, 10), { submit: true, hackatimeToken: t.founderToken });
    const [ship] = await shipRows(t.applicationId);
    const [first] = await submissions();
    expect(first).toMatchObject({ fundShipId: ship.id, liteShipId: null, seconds: 20 * H, submittedAt: ship.submittedAt, estimated: false });
    await signInAsAdmin();
    await decideShip(ship.id, "needs_changes", "fix the link", "");
    jar.clear();
    await svc.saveShip(t.founder, content(), null, split(t, 12, 11), { submit: true, hackatimeToken: t.founderToken });
    const rows = await submissions();
    expect(rows.map((r) => [r.fundShipId, r.seconds])).toEqual([[ship.id, 20 * H], [ship.id, 23 * H]]);
    expect(rows[0]).toEqual(first);
  });

  it("refuses more than a member has available, naming them", async () => {
    const t = await readyTeam();
    const r = await svc.saveShip(t.founder, content(), screenshotFixture(), split(t, 10, 31), { submit: false });
    expect(!r.ok && r.errors.splitFor?.[t.partners[0].id]).toMatch(/only has 30\.00h available/);
  });

  it("keeps a draft while a ship is under review, but won't submit it", async () => {
    const t = await readyTeam();
    await svc.saveShip(t.founder, content(), screenshotFixture(), split(t, 10, 10), { submit: true, hackatimeToken: t.founderToken });
    await svc.addMyHours(t.founder, "synth", t.founderToken);
    await svc.addMyHours(t.partners[0], "synth-p", t.partnerTokens[0]);
    expect((await svc.saveShip(t.founder, content(), null, split(t, 10, 10), { submit: false })).ok).toBe(true);
    expect(await svc.saveShip(t.founder, content(), null, split(t, 10, 10), { submit: true, hackatimeToken: t.founderToken })).toEqual({
      ok: false,
      errors: { form: svc.SHIP_REFUSED.in_review },
    });
  });

  it("a rejected ship frees its hours, and the team ships again", async () => {
    const t = await readyTeam();
    await svc.saveShip(t.founder, content(), screenshotFixture(), split(t, 30, 30), { submit: true, hackatimeToken: t.founderToken });
    const [first] = await shipRows(t.applicationId);
    await signInAsAdmin();
    expect(await decideShip(first.id, "reject", "the playable link is a placeholder", "")).toEqual({ ok: true });
    jar.clear();
    expect(await svc.addMyHours(t.partners[0], "synth-p", t.partnerTokens[0])).toEqual({ ok: true, availableSeconds: 30 * H });
    const view = (await svc.portalShips(t.partners[0].id))!;
    expect(view.history[0]).toMatchObject({ number: 1, status: "rejected", message: "the playable link is a placeholder" });
    expect(view.nextNumber).toBe(2);
  });

  it("needs changes reopens the same ship number; members can refresh before resubmitting", async () => {
    const t = await readyTeam();
    await svc.saveShip(t.founder, content(), screenshotFixture(), split(t, 10, 10), { submit: true, hackatimeToken: t.founderToken });
    const [first] = await shipRows(t.applicationId);
    await signInAsAdmin();
    await decideShip(first.id, "needs_changes", "add a demo video link", "");
    jar.clear();
    const partnerView = (await svc.portalShips(t.partners[0].id))!;
    expect(partnerView.working).toMatchObject({ status: "needs_changes", message: "add a demo video link" });
    fake.projects.set(t.partners[0].hcId, [{ name: "synth-p", total_seconds: 35 * H }]);
    expect((await svc.addMyHours(t.partners[0], "synth-p", t.partnerTokens[0])).ok).toBe(true);
    const r = await svc.saveShip(t.founder, content({ playableUrl: "https://fixed.example.com" }), null, split(t, 10, 12), {
      submit: true,
      hackatimeToken: t.founderToken,
    });
    expect(r).toEqual({ ok: true, status: "submitted", number: 1 });
    expect(await shipRows(t.applicationId)).toHaveLength(1);
  });

  it("partners see the draft's existence and their own hours, never its content", async () => {
    const t = await readyTeam();
    await svc.saveShip(t.founder, content(), screenshotFixture(), split(t, 10, 10), { submit: false });
    const view = (await svc.portalShips(t.partners[0].id))!;
    expect(view.role).toBe("partner");
    expect(view.working!.content.description).toBe("");
    expect(view.working!.contributions.map((c) => c.userId)).toEqual([t.partners[0].id]);
  });

  it("requires a screenshot the first time and keeps it after", async () => {
    const t = await readyTeam();
    expect(await svc.saveShip(t.founder, content(), null, {}, { submit: false })).toEqual({
      ok: false,
      errors: { screenshot: "add a screenshot of your project" },
    });
    expect((await svc.saveShip(t.founder, content(), screenshotFixture(), {}, { submit: false })).ok).toBe(true);
    expect((await svc.saveShip(t.founder, content({ description: "v2" }), null, {}, { submit: false })).ok).toBe(true);
  });
});

describe("ships at rest", () => {
  it("encrypts content, projects, ids and messages", async () => {
    const t = await aidTeam(1);
    fake.hackatimeIds.set(t.partners[0].hcId, 27182818);
    fake.projects.set(t.partners[0].hcId, [{ name: "SECRET-PROJECT", total_seconds: 30 * H }]);
    await svc.addMyHours(t.founder, "synth", t.founderToken);
    await svc.addMyHours(t.partners[0], "SECRET-PROJECT", t.partnerTokens[0]);
    await svc.saveShip(t.founder, content(), screenshotFixture(), {}, { submit: true, hackatimeToken: t.founderToken });
    const [s] = await shipRows(t.applicationId);
    await signInAsAdmin();
    await decideShip(s.id, "reject", "PLAINTEXT-REJECTION", "");
    const dump = (
      await Promise.all(
        ["ships", "ship_contributions", "ship_reviews"].map((tbl) => db().execute(sql.raw(`SELECT row_to_json(x)::text AS j FROM ${tbl} x`))),
      )
    )
      .flatMap((r) => r.rows.map((row) => String((row as { j: string }).j)))
      .join("\n");
    for (const secret of ["PLAINTEXT-SHIP", "github.com/orpheus", "synth.example", "SECRET-PROJECT", "27182818", "PLAINTEXT-REJECTION"]) {
      expect(dump, secret).not.toContain(secret);
    }
    const [c] = await db().select().from(shipContributions).where(eq(shipContributions.userId, t.partners[0].id));
    expect(decrypt(c.projectEnc, svc.contributionProjectBinding(c.shipId, c.userId))).toBe("SECRET-PROJECT");
    expect(() => decrypt(c.projectEnc, svc.contributionHackatimeBinding(c.shipId, c.userId))).toThrow();
  });
});
