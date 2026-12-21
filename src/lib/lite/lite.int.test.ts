import { screenshotStore } from "../../../test/fake-screenshots";
import { screenshotFixture, withScreenshot } from "../../../test/screenshot-fixture";
import { desc, eq } from "drizzle-orm";
import { createHmac } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import {
  applications,
  liteDays,
  liteLapseEntries,
  liteLedger,
  liteParticipants,
  liteProjects,
  liteShips,
  programBans,
  slackDms,
  users,
} from "@/db/schema";
import type { ShipInput } from "@/lib/applications/shared";
import { jar } from "../../../test/cookie-jar";
import { resetDb } from "../../../test/db";
import { forceDecision, makeUser, projectInput, signInAsAdmin } from "../../../test/factories";
import { fake, installFakeProviders } from "../../../test/fake-providers";

process.env.LITE_APP_URL = "http://lite.localhost:3000";

vi.mock("next/headers", async () => (await import("../../../test/cookie-jar")).nextHeadersMock());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const { resetEnvCache } = await import("@/lib/env");
resetEnvCache();
const { createSession } = await import("@/lib/auth/session");
const { ForbiddenError } = await import("@/lib/auth/guards");
const { submitApplication: submitRaw } = await import("@/lib/applications/service");
const submitApplication = withScreenshot(submitRaw);
const auth = await import("./auth");
const { getParticipant, joinLite, setParticipantTimezone } = await import("./participants");
const projects = await import("./projects");
const log = await import("./log");
const { setRate, listRates } = await import("./rates");
const ships = await import("./ships");
const admin = await import("./admin");
const review = await import("./ari-review");
const wire = await import("./ari");
const { publicProject, publicProjectsPage } = await import("./public");
const publicProjects = async () => (await publicProjectsPage(null, 50, null)).projects;
const { loadState } = await import("./state");
const { startOfDay } = await import("./time");

const LA = "America/Los_Angeles";
const [D0, D1, D2, D3, D4, D5, D6] = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];
/** An instant on a day in Los Angeles, e.g. at(D1, "09:30"). */
const at = (day: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(startOfDay(day, LA).getTime() + (h * 60 + m) * 60_000);
};

beforeEach(async () => {
  await resetDb();
  jar.clear();
  fake.reset();
  installFakeProviders();
  screenshotStore.putScreenshot.mockClear();
});
afterAll(closeDb);

let nextHackatimeId = 9000;
type Person = { id: string; hcId: string; token: string };

/** A user with a Hackatime account holding these projects. Not yet a participant. */
async function person(projectNames = ["synth"]): Promise<Person> {
  // Everyone here shared a Slack id when signing in: Ari, which reviews ships, needs one.
  const u = await makeUser(undefined, { slackId: `U${nextHackatimeId}` });
  const token = `tok-${u.id}`;
  fake.tokens.set(token, { sub: u.hcId });
  fake.projects.set(u.hcId, projectNames.map((name) => ({ name, total_seconds: 40 * 3600 })));
  fake.hackatimeIds.set(u.hcId, nextHackatimeId++);
  return { ...u, token };
}

async function participant(projectNames?: string[]) {
  const p = await person(projectNames);
  expect(await joinLite(p, LA)).toEqual({ ok: true });
  return p;
}

/** A project created at the start of D1, however late the test actually runs. */
async function project(p: Person, hackatimeProject = "synth", name = "Synth") {
  const r = await projects.createProject(p, { name, description: "a keyboard synth", hackatimeProject }, p.token);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  await db().update(liteProjects).set({ createdAt: at(D1, "00:00") }).where(eq(liteProjects.id, r.id));
  return r.id;
}

/** Records coding on a day: `minutes` starting at `hhmm` local time. */
function code(p: Person, day: string, hhmm: string, minutes: number, hackatimeProject = "synth") {
  const key = `${p.hcId}|${hackatimeProject}`;
  const start = at(day, hhmm);
  fake.spans.set(key, [...(fake.spans.get(key) ?? []), [start, new Date(start.getTime() + minutes * 60_000)]]);
}

const JOURNAL =
  "## what i got done\n\ntalked to three people who run school clubs. none of them would pay, but two asked for a way to export sign-ups, which i hadn't thought of.\n\n## what i learned\n\nthe people who run the clubs are not the people who would pay for this. the school is. so the next calls are with two activity coordinators, not more club leads.";
const lapse = (projectId: string, n: number, kind: "business" | "technical" = "business") => ({
  projectId,
  kind,
  url: `https://lapse.hackclub.com/timelapse/${n}`,
  journal: JOURNAL,
});

/** Records with Lapse as recording `n`: `minutes` from `hhmm`, in Hackatime both as time on the project and as Lapse's own heartbeats. */
function record(p: Person, day: string, hhmm: string, minutes: number, n: number, hackatimeProject = "synth") {
  code(p, day, hhmm, minutes, hackatimeProject);
  const start = at(day, hhmm).getTime() / 1000;
  const beats = Array.from({ length: minutes + 1 }, (_, i) => ({ time: start + i * 60, project: hackatimeProject, type: "timelapse", entity: `recording ${n} (${n})` }));
  fake.heartbeats.set(p.hcId, [...(fake.heartbeats.get(p.hcId) ?? []), ...beats]);
}

const content = (over: ShipInput = {}): ShipInput => ({
  codeUrl: "https://github.com/orpheus/synth",
  playableUrl: "https://synth.example.com",
  description: "PLAINTEXT-LITE-SHIP",
  ackScreenshot: true,
  ...over,
});

const state = async (p: Person, now: Date) => loadState(db(), (await getParticipant(p.id))!, now);
const save = (p: Person, projectId: string, now: Date, opts: { submit?: boolean; input?: ShipInput; token?: string | null; shot?: File | null } = {}) =>
  ships.saveLiteShip(
    p,
    projectId,
    opts.input ?? content(),
    opts.shot === undefined ? screenshotFixture() : opts.shot,
    { submit: opts.submit ?? false, hackatimeToken: opts.token === undefined ? p.token : opts.token },
    now,
  );
const shipRows = (projectId: string) => db().select().from(liteShips).where(eq(liteShips.projectId, projectId)).orderBy(liteShips.createdAt);
const ledger = (projectId: string) => db().select().from(liteLedger).where(eq(liteLedger.projectId, projectId)).orderBy(liteLedger.day, desc(liteLedger.part));

type DecideOpts = { note?: string; internal?: string; approvedSeconds?: number | null; ariId?: string | null; reviewer?: string | null };
/** A decision from Ari, as the webhook hands it over once the signature has been checked. */
const decide = (projectId: string, decision: "approve" | "needs_changes" | "reject", opts: DecideOpts = {}, now: Date = new Date()) =>
  review.applyAriDelivery(
    { kind: "decision", decision, projectId, ariId: opts.ariId ?? null, note: opts.note ?? "", internalNote: opts.internal ?? "", approvedSeconds: opts.approvedSeconds ?? null, reviewer: opts.reviewer === undefined ? "reviewer@hackclub.com" : opts.reviewer },
    now,
  );
/** A ship paid in full: a Lite admin reviews its business time, then Ari approves it. Needs an admin signed in. */
const approve = async (ship: { id: string; projectId: string }, now: Date) => {
  await admin.markBusinessReviewed(ship.id, now);
  return decide(ship.projectId, "approve", {}, now);
};

/** An admin signed in and 10 coins an hour, for stories that don't use `shipped()`. */
async function setRateAsAdmin() {
  await signInAsAdmin();
  await setRate("10", at(D0, "00:00"));
}

/** The standard story: 10 coins an hour, three productive days, submitted on the morning of D4. */
async function shipped() {
  const adminUser = await signInAsAdmin();
  await setRate("10", at(D0, "00:00"));
  const p = await participant();
  const id = await project(p);
  code(p, D1, "09:00", 60);
  code(p, D2, "09:00", 45);
  code(p, D3, "09:00", 20);
  record(p, D3, "12:00", 30, 1);
  expect((await log.addLapseEntry(p, lapse(id, 1), at(D3, "12:40"))).ok).toBe(true);
  code(p, D4, "08:00", 10);
  const now = at(D4, "10:00");
  const r = await save(p, id, now, { submit: true });
  expect(r).toEqual({ ok: true, status: "submitted", number: 1 });
  const [ship] = await shipRows(id);
  return { p, id, ship, now, adminUser };
}

describe("signing in on the Lite address", () => {
  it("uses Lite's own redirect address, returns to the Lite page and queues no Fund welcome", async () => {
    const start = new URL(await auth.startLiteSignIn("/projects/new"));
    expect(start.searchParams.get("redirect_uri")).toBe("http://lite.localhost:3000/auth/callback");
    const code = fake.approve({ sub: "ident!brand-new", name: "Nova Vance" });
    const to = await auth.finishLiteSignIn(new URLSearchParams({ code, state: start.searchParams.get("state")! }));
    expect(to).toBe("/projects/new");
    expect(await db().select().from(users)).toHaveLength(1);
    expect(await db().select().from(slackDms)).toHaveLength(0);
    expect(jar.has("ff_session")).toBe(true);
  });

  it("recognises someone who already has a Fund account as the same person", async () => {
    const existing = await makeUser("ident!fund-person");
    const start = new URL(await auth.startLiteSignIn(null));
    const code = fake.approve({ sub: "ident!fund-person" });
    expect(await auth.finishLiteSignIn(new URLSearchParams({ code, state: start.searchParams.get("state")! }))).toBe("/dashboard");
    const rows = await db().select().from(users);
    expect(rows.map((r) => r.id)).toEqual([existing.id]);
  });

  it("lands on the Lite home page with a failure flag when the state doesn't match", async () => {
    await auth.startLiteSignIn(null);
    const code = fake.approve({ sub: "ident!x" });
    expect(await auth.finishLiteSignIn(new URLSearchParams({ code, state: "forged" }))).toBe("/?signin=failed");
    expect(await db().select().from(users)).toHaveLength(0);
  });

  it("connects Hackatime with Lite's redirect address and returns to the Lite form", async () => {
    const p = await person();
    await createSession(p.id);
    const start = new URL(await auth.startLiteHackatime("/projects/new"));
    expect(start.searchParams.get("redirect_uri")).toBe("http://lite.localhost:3000/auth/hackatime/callback");
    const code = fake.approve({ sub: p.hcId });
    expect(await auth.finishLiteHackatime(new URLSearchParams({ code, state: start.searchParams.get("state")! }))).toBe("/projects/new");
    expect(jar.has("ff_hackatime")).toBe(true);
  });
});

describe("joining", () => {
  it("needs only a valid timezone", async () => {
    const p = await person();
    expect(await joinLite(p, LA)).toEqual({ ok: true });
    expect((await getParticipant(p.id))?.timezone).toBe(LA);
  });

  it("refuses an invalid timezone and joins nobody", async () => {
    const p = await person();
    expect((await joinLite(p, "Mars/Olympus")).ok).toBe(false);
    expect(await db().select().from(liteParticipants)).toHaveLength(0);
  });

  it("refuses to change the timezone later, except by an admin", async () => {
    const p = await participant();
    expect((await joinLite(p, "Europe/Paris")).ok).toBe(false);
    expect((await getParticipant(p.id))?.timezone).toBe(LA);
    await createSession(p.id);
    await expect(setParticipantTimezone(p.id, "Europe/Paris")).rejects.toBeInstanceOf(ForbiddenError);
    jar.clear();
    await signInAsAdmin();
    expect(await setParticipantTimezone(p.id, "Europe/Paris")).toEqual({ ok: true });
    expect((await getParticipant(p.id))?.timezone).toBe("Europe/Paris");
  });

  it("refuses someone banned from Fund for fraud", async () => {
    const p = await person();
    await db().insert(programBans).values({ userId: p.id });
    const r = await joinLite(p, LA);
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/can't take part/) });
    expect(await getParticipant(p.id)).toBeNull();
  });
});

describe("projects", () => {
  it("creates a solo project linked to one of the participant's Hackatime projects", async () => {
    const p = await participant();
    const r = await projects.createProject(p, { name: "Synth", description: "a keyboard synth", hackatimeProject: "synth" }, p.token);
    expect(r.ok).toBe(true);
    const [view] = await projects.listProjects(p.id);
    expect(view).toMatchObject({ name: "Synth", description: "a keyboard synth", hackatimeProject: "synth", hidden: false });
    const [row] = await db().select().from(liteProjects);
    expect(row.nameEnc).not.toContain("Synth");
  });

  it("refuses someone who hasn't joined, and stores nothing", async () => {
    const p = await person();
    const r = await projects.createProject(p, { name: "Synth", description: "x", hackatimeProject: "synth" }, p.token);
    expect(r.ok).toBe(false);
    expect(await db().select().from(liteProjects)).toHaveLength(0);
  });

  it("refuses a Hackatime project that isn't theirs, one already linked, and a missing connection", async () => {
    const p = await participant();
    const base = { name: "Synth", description: "a keyboard synth" };
    expect(await projects.createProject(p, { ...base, hackatimeProject: "someone-elses" }, p.token)).toMatchObject({
      ok: false,
      errors: { hackatimeProject: expect.stringMatching(/isn't one of your/) },
    });
    expect((await projects.createProject(p, { ...base, hackatimeProject: "synth" }, null)).ok).toBe(false);
    await project(p);
    expect(await projects.createProject(p, { ...base, name: "Again", hackatimeProject: "synth" }, p.token)).toMatchObject({
      ok: false,
      errors: { hackatimeProject: expect.stringMatching(/already have a project/) },
    });
    expect(await db().select().from(liteProjects)).toHaveLength(1);
  });

  it("refuses when Hackatime can't be reached", async () => {
    const p = await participant();
    fake.hackatimeDown = true;
    const r = await projects.createProject(p, { name: "Synth", description: "x", hackatimeProject: "synth" }, p.token);
    expect(r).toMatchObject({ ok: false, errors: { form: expect.stringMatching(/can't be reached/) } });
    expect(await db().select().from(liteProjects)).toHaveLength(0);
  });

  it("stops at 5 projects", async () => {
    const names = ["a", "b", "c", "d", "e", "f"];
    const p = await participant(names);
    for (const n of names.slice(0, 5)) await project(p, n, `Project ${n}`);
    const r = await projects.createProject(p, { name: "Six", description: "x", hackatimeProject: "f" }, p.token);
    expect(r).toMatchObject({ ok: false, errors: { form: expect.stringMatching(/up to 5/) } });
  });

  it("refuses a Hackatime project claimed in Fund, without changing Fund's records", async () => {
    const decider = await makeUser();
    const p = await person(["big-project", "side-thing"]);
    expect((await submitApplication(p, projectInput, p.token)).ok).toBe(true);
    const [app] = await db().select().from(applications);
    await forceDecision(app.id, "approved", decider.id);
    const before = JSON.stringify(await db().select().from(applications));
    await joinLite(p, LA);
    const base = { name: "Big", description: "the same thing again" };
    expect(await projects.createProject(p, { ...base, hackatimeProject: "big-project" }, p.token)).toMatchObject({
      ok: false,
      errors: { hackatimeProject: projects.FUND_CLAIMED },
    });
    // Being on a Fund team doesn't stop them using a project they never claimed there.
    expect((await projects.createProject(p, { ...base, hackatimeProject: "side-thing" }, p.token)).ok).toBe(true);
    expect(JSON.stringify(await db().select().from(applications))).toBe(before);
  });

  it("creates a project built in several Hackatime projects, and keeps each of them from being linked again", async () => {
    const p = await participant(["app", "api", "docs"]);
    const base = { name: "Shop", description: "a shop with a separate backend" };
    const r = await projects.createProject(p, { ...base, hackatimeProjects: ["app", "api"] }, p.token);
    expect(r.ok).toBe(true);
    expect((await projects.listProjects(p.id))[0]).toMatchObject({ hackatimeProject: "app, api", hackatimeProjects: ["app", "api"] });
    // Neither one can go on another project, alone or with something new.
    expect(await projects.createProject(p, { ...base, name: "Two", hackatimeProject: "api" }, p.token)).toEqual({
      ok: false,
      errors: { hackatimeProject: "you already have a project linked to that hackatime project" },
    });
    expect(await projects.createProject(p, { ...base, name: "Two", hackatimeProjects: ["docs", "api"] }, p.token)).toEqual({
      ok: false,
      errors: { hackatimeProject: "you already have a project linked to api" },
    });
    expect(await projects.createProject(p, { ...base, hackatimeProjects: ["docs", "someone-elses"] }, p.token)).toEqual({
      ok: false,
      errors: { hackatimeProject: "someone-elses isn't one of your hackatime projects" },
    });
    expect(await db().select().from(liteProjects)).toHaveLength(1);
  });

  it("links another Hackatime project later, to the owner's project only, and never one already linked or claimed in Fund", async () => {
    const decider = await makeUser();
    const p = await person(["synth", "synth-web", "tracker", "big-project"]);
    expect((await submitApplication(p, projectInput, p.token)).ok).toBe(true);
    const [app] = await db().select().from(applications);
    await forceDecision(app.id, "approved", decider.id);
    await joinLite(p, LA);
    const id = await project(p);
    const other = await project(p, "tracker", "Tracker");
    const stranger = await participant(["synth-web"]);

    expect((await projects.addHackatimeLinks(stranger, id, ["synth-web"], stranger.token)).ok).toBe(false);
    expect(await projects.addHackatimeLinks(p, id, [], p.token)).toMatchObject({ ok: false, errors: { hackatimeProject: /pick/ } });
    expect(await projects.addHackatimeLinks(p, id, ["synth-web"], null)).toMatchObject({ ok: false, errors: { hackatimeProject: /connect hackatime/ } });
    expect(await projects.addHackatimeLinks(p, id, ["nope"], p.token)).toMatchObject({ ok: false, errors: { hackatimeProject: /isn't one of your/ } });
    expect(await projects.addHackatimeLinks(p, id, ["tracker"], p.token)).toMatchObject({ ok: false, errors: { hackatimeProject: /already have a project linked/ } });
    expect(await projects.addHackatimeLinks(p, id, ["synth"], p.token)).toMatchObject({ ok: false, errors: { hackatimeProject: /already have a project linked/ } });
    expect(await projects.addHackatimeLinks(p, id, ["big-project"], p.token)).toEqual({ ok: false, errors: { hackatimeProject: projects.FUND_CLAIMED } });

    expect(await projects.addHackatimeLinks(p, id, ["synth-web"], p.token)).toEqual({ ok: true, added: ["synth-web"] });
    const views = await projects.listProjects(p.id);
    expect(views.find((v) => v.id === id)).toMatchObject({ hackatimeProject: "synth, synth-web", hackatimeProjects: ["synth", "synth-web"] });
    expect(views.find((v) => v.id === other)).toMatchObject({ hackatimeProjects: ["tracker"] });
    // Linked now, so it can't go anywhere else either.
    expect(await projects.addHackatimeLinks(p, other, ["synth-web"], p.token)).toMatchObject({ ok: false, errors: { hackatimeProject: /already have a project linked/ } });
  });

  it("only links projects on the Hackatime account the project was started with", async () => {
    const p = await participant(["synth", "synth-web"]);
    const id = await project(p);
    fake.hackatimeIds.set(p.hcId, 123456);
    expect(await projects.addHackatimeLinks(p, id, ["synth-web"], p.token)).toMatchObject({ ok: false, errors: { form: /different hackatime account/ } });
  });

  it("lets only the owner edit or hide", async () => {
    const owner = await participant();
    const other = await participant();
    const id = await project(owner);
    expect((await projects.updateProject(other, id, { name: "Hijacked", description: "x" })).ok).toBe(false);
    expect(await projects.setProjectHidden(other, id, true)).toBe(false);
    expect((await projects.listProjects(owner.id))[0]).toMatchObject({ name: "Synth", hidden: false });
    expect((await projects.updateProject(owner, id, { name: "Synth 2", description: "now with drums" })).ok).toBe(true);
    expect((await projects.listProjects(owner.id))[0].name).toBe("Synth 2");
  });
});

describe("daily Hackatime time on several Hackatime projects", () => {
  it("counts the time on every linked project together, once where they overlap", async () => {
    const p = await participant(["app", "api"]);
    const r = await projects.createProject(p, { name: "Shop", description: "a shop with a separate backend", hackatimeProjects: ["app", "api"] }, p.token);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    await db().update(liteProjects).set({ createdAt: at(D1, "00:00") }).where(eq(liteProjects.id, r.id));
    code(p, D1, "09:00", 60, "app");
    code(p, D1, "09:30", 60, "api"); // half of it at the same time as app
    code(p, D2, "14:00", 20, "api");
    expect(await log.syncHackatime(p, p.token, at(D3, "10:00"))).toEqual({ ok: true });
    expect((await state(p, at(D3, "10:00"))).daysOf(r.id).map((d) => [d.day, d.hackatimeSeconds])).toEqual([
      [D1, 5400],
      [D2, 1200],
    ]);
  });

  it("reads a project linked later only from when it was linked", async () => {
    const p = await participant(["synth", "synth-web"]);
    const id = await project(p);
    code(p, D1, "09:00", 60);
    code(p, D1, "13:00", 90, "synth-web"); // before the link: never counted
    code(p, D2, "08:00", 30, "synth-web"); // before the link, on the day it was made
    expect(await projects.addHackatimeLinks(p, id, ["synth-web"], p.token, at(D2, "12:00"))).toEqual({ ok: true, added: ["synth-web"] });
    code(p, D2, "15:00", 40, "synth-web");
    code(p, D2, "20:00", 10);
    await log.syncHackatime(p, p.token, at(D3, "10:00"));
    expect((await state(p, at(D3, "10:00"))).daysOf(id).map((d) => [d.day, d.hackatimeSeconds])).toEqual([
      [D1, 3600],
      [D2, 3000],
    ]);
  });
});

describe("daily Hackatime time", () => {
  it("catches up every day since the last visit, each with its own time", async () => {
    const p = await participant();
    const id = await project(p);
    code(p, D1, "09:00", 60);
    code(p, D2, "20:00", 45);
    code(p, D3, "23:30", 50); // runs past midnight into D4
    expect(await log.syncHackatime(p, p.token, at(D4, "10:00"))).toEqual({ ok: true });
    const s = await state(p, at(D4, "10:00"));
    expect(s.daysOf(id).map((d) => [d.day, d.hackatimeSeconds])).toEqual([
      [D1, 3600],
      [D2, 2700],
      [D3, 1800],
      [D4, 1200],
    ]);
    expect(s.lastSyncedAt(id)).toEqual(at(D4, "10:00"));
  });

  it("ignores time from before the project was created", async () => {
    const p = await participant();
    const id = await project(p);
    code(p, D0, "09:00", 600);
    code(p, D1, "09:00", 30);
    await log.syncHackatime(p, p.token, at(D2, "10:00"));
    expect((await state(p, at(D2, "10:00"))).daysOf(id).map((d) => d.day)).toEqual([D1]);
  });

  it("follows Hackatime for unpaid days, up or down", async () => {
    const p = await participant();
    const id = await project(p);
    code(p, D1, "09:00", 20);
    await log.syncHackatime(p, p.token, at(D2, "10:00"));
    code(p, D1, "14:00", 30);
    await log.syncHackatime(p, p.token, at(D2, "11:00"));
    expect((await state(p, at(D2, "11:00"))).daysOf(id)[0].hackatimeSeconds).toBe(3000);
    fake.spans.clear();
    await log.syncHackatime(p, p.token, at(D2, "12:00"));
    expect((await state(p, at(D2, "12:00"))).daysOf(id)[0].hackatimeSeconds).toBe(0);
  });

  it("keeps what it has when Hackatime is down or not connected", async () => {
    const p = await participant();
    const id = await project(p);
    code(p, D1, "09:00", 60);
    await log.syncHackatime(p, p.token, at(D2, "10:00"));
    fake.hackatimeDown = true;
    expect(await log.syncHackatime(p, p.token, at(D2, "11:00"))).toMatchObject({ ok: false, reason: "unavailable" });
    expect(await log.syncHackatime(p, null, at(D2, "11:00"))).toMatchObject({ ok: false, reason: "not_connected" });
    expect((await state(p, at(D2, "11:00"))).daysOf(id)[0].hackatimeSeconds).toBe(3600);
  });

  it("records how much of a day was recorded with Lapse, inside the day's time and never on top of it", async () => {
    const p = await participant();
    const id = await project(p);
    code(p, D1, "09:00", 60);
    record(p, D1, "13:00", 60, 1);
    await log.syncHackatime(p, p.token, at(D2, "10:00"));
    expect((await db().select().from(liteDays))[0]).toMatchObject({ day: D1, hackatimeSeconds: 7200, lapseSeconds: 3600 });
    // Nothing links to the recording, so all of it is technical time.
    expect((await state(p, at(D2, "10:00"))).daysOf(id)[0]).toMatchObject({ hackatimeSeconds: 7200, lapseSeconds: 3600, businessSeconds: 0, technicalSeconds: 7200 });
  });

  it("has no Lapse time for a day of editor coding", async () => {
    const p = await participant();
    await project(p);
    code(p, D1, "09:00", 60);
    await log.syncHackatime(p, p.token, at(D2, "10:00"));
    expect((await db().select().from(liteDays))[0].lapseSeconds).toBe(0);
  });

  it("gives each entry the time of the recording it links to, by kind", async () => {
    const p = await participant();
    const id = await project(p);
    record(p, D1, "09:00", 45, 1);
    record(p, D1, "14:00", 15, 2);
    record(p, D1, "16:00", 20, 3);
    await log.addLapseEntry(p, lapse(id, 1, "business"), at(D1, "17:00"));
    await log.addLapseEntry(p, lapse(id, 2, "technical"), at(D1, "17:05"));
    await log.addLapseEntry(p, { projectId: id, kind: "business", journal: JOURNAL }, at(D1, "17:10"));
    await log.syncHackatime(p, p.token, at(D2, "10:00"));
    const s = await state(p, at(D2, "10:00"));
    // 45 business, 15 technical by its entry, 20 that no entry links to.
    expect(s.daysOf(id)[0]).toMatchObject({ hackatimeSeconds: 4800, lapseSeconds: 4800, businessSeconds: 2700, technicalSeconds: 2100 });
    expect(s.lapse.map((e) => s.carried.get(e.id) ?? 0)).toEqual([2700, 900, 0]);
  });

  it("puts a recording's time on the day it was recorded, even when the journal is written the next day", async () => {
    const p = await participant();
    const id = await project(p);
    record(p, D1, "20:00", 40, 1);
    await log.syncHackatime(p, p.token, at(D1, "22:00"));
    expect((await state(p, at(D1, "22:00"))).daysOf(id)[0]).toMatchObject({ day: D1, businessSeconds: 0 });
    await log.addLapseEntry(p, lapse(id, 1), at(D2, "09:00"));
    await log.syncHackatime(p, p.token, at(D2, "09:05"));
    const days = (await state(p, at(D2, "09:05"))).daysOf(id);
    expect(days.map((d) => [d.day, d.businessSeconds])).toEqual([
      [D1, 2400],
      [D2, 0],
    ]);
  });

  it("gives an entry nothing for a recording filed under another project", async () => {
    const p = await participant(["synth", "drums"]);
    const a = await project(p, "synth", "Synth");
    await project(p, "drums", "Drums");
    record(p, D1, "09:00", 40, 1, "drums");
    await log.addLapseEntry(p, lapse(a, 1), at(D1, "10:00"));
    await log.syncHackatime(p, p.token, at(D2, "10:00"));
    const s = await state(p, at(D2, "10:00"));
    expect(s.carried.size).toBe(0);
    expect(s.todayTotals).toEqual({ technicalSeconds: 0, businessSeconds: 0 });
    expect(s.streak.byDay.get(D1)).toMatchObject({ productive: true });
  });

  it("follows Hackatime when a recording's time changes or goes away", async () => {
    const p = await participant();
    const id = await project(p);
    record(p, D1, "09:00", 40, 1);
    await log.addLapseEntry(p, lapse(id, 1), at(D1, "10:00"));
    await log.syncHackatime(p, p.token, at(D2, "10:00"));
    expect((await state(p, at(D2, "10:00"))).daysOf(id)[0].businessSeconds).toBe(2400);
    fake.spans.clear();
    fake.heartbeats.clear();
    await log.syncHackatime(p, p.token, at(D2, "11:00"));
    const s = await state(p, at(D2, "11:00"));
    expect(s.daysOf(id)[0]).toMatchObject({ hackatimeSeconds: 0, lapseSeconds: 0, businessSeconds: 0 });
    expect(s.carried.size).toBe(0);
  });

  it("writes nothing when the read that tells Lapse time apart fails, even though the time read worked", async () => {
    const p = await participant();
    const id = await project(p);
    code(p, D1, "09:00", 60);
    await log.syncHackatime(p, p.token, at(D2, "10:00"));
    code(p, D1, "14:00", 60);
    fake.heartbeatsDown = true;
    expect(await log.syncHackatime(p, p.token, at(D2, "11:00"))).toMatchObject({ ok: false, reason: "unavailable" });
    expect((await state(p, at(D2, "11:00"))).daysOf(id)[0].hackatimeSeconds).toBe(3600);
  });

  it("locks an entry written today into the ship when its recording is on a covered day, and keeps that day's split through later reads", async () => {
    await signInAsAdmin();
    await setRate("10", at(D0, "00:00"));
    const p = await participant();
    const id = await project(p);
    record(p, D1, "09:00", 40, 1);
    const e = await log.addLapseEntry(p, lapse(id, 1), at(D2, "08:00"));
    expect((await save(p, id, at(D2, "09:00"), { submit: true })).ok).toBe(true);
    const [ship] = await shipRows(id);
    expect((await db().select().from(liteLapseEntries))[0].shipId).toBe(ship.id);
    expect(await log.deleteLapseEntry(p, e.ok ? e.id : "")).toBe(false);
    // Hackatime forgets the recording; the day under review doesn't.
    fake.spans.clear();
    fake.heartbeats.clear();
    await log.syncHackatime(p, p.token, at(D2, "10:00"));
    expect((await admin.getLiteShip(ship.id))!.days.map((d) => [d.day, d.businessSeconds, d.entries.length])).toEqual([[D1, 2400, 1]]);
  });

  it("never changes a day in a ship under review or a paid day", async () => {
    const { p, id, ship } = await shipped();
    code(p, D1, "15:00", 120);
    await log.syncHackatime(p, p.token, at(D4, "11:00"));
    expect((await state(p, at(D4, "11:00"))).daysOf(id)[0]).toMatchObject({ day: D1, hackatimeSeconds: 3600 });
    expect((await approve(ship, at(D4, "12:00"))).applied).toBe(true);
    await log.syncHackatime(p, p.token, at(D4, "13:00"));
    const s = await state(p, at(D4, "13:00"));
    expect(s.daysOf(id)[0]).toMatchObject({ day: D1, hackatimeSeconds: 3600, paid: true });
    expect((await db().select().from(liteDays).where(eq(liteDays.day, D1)))[0].hackatimeSeconds).toBe(3600);
  });
});

describe("Lapse entries", () => {
  it("saves a kind, a link and a journal on today's day, encrypted, with no duration", async () => {
    const p = await participant();
    const id = await project(p);
    const r = await log.addLapseEntry(p, lapse(id, 1), at(D2, "23:50"));
    expect(r).toMatchObject({ ok: true, day: D2 });
    const [row] = await db().select().from(liteLapseEntries);
    expect(row).toMatchObject({ day: D2, kind: "business", minutes: null, shipId: null });
    expect(row.journalEnc).not.toContain("school clubs");
    expect(log.lapseView(row)).toMatchObject({ url: "https://lapse.hackclub.com/timelapse/1", kind: "business", journal: JOURNAL, struck: false, seconds: 0 });
  });

  it("takes a technical entry with no recording, and more than one of them a day", async () => {
    const p = await participant();
    const id = await project(p);
    const none = { projectId: id, kind: "technical", journal: JOURNAL };
    expect(await log.addLapseEntry(p, none, at(D2, "10:00"))).toMatchObject({ ok: true, day: D2 });
    expect(await log.addLapseEntry(p, { ...none, url: "  " }, at(D2, "11:00"))).toMatchObject({ ok: true });
    const rows = await db().select().from(liteLapseEntries);
    expect(rows.map((r) => [r.kind, r.urlEnc, r.urlKey])).toEqual([["technical", null, null], ["technical", null, null]]);
    expect(log.lapseView(rows[0]).url).toBeNull();
  });

  it("refuses a missing or short journal, a missing kind, and a link that isn't a recording's", async () => {
    const p = await participant();
    const id = await project(p);
    const now = at(D2, "12:00");
    expect(await log.addLapseEntry(p, { ...lapse(id, 1), journal: "" }, now)).toMatchObject({ ok: false, errors: { journal: expect.any(String) } });
    expect(await log.addLapseEntry(p, { ...lapse(id, 1), journal: "x".repeat(120) }, now)).toMatchObject({ ok: false, errors: { journal: expect.stringMatching(/at least 300/) } });
    expect(await log.addLapseEntry(p, { ...lapse(id, 1), journal: "x".repeat(8001) }, now)).toMatchObject({ ok: false, errors: { journal: expect.any(String) } });
    for (const kind of [undefined, "", "both", "Business"]) {
      expect(await log.addLapseEntry(p, { ...lapse(id, 1), kind: kind as never }, now)).toMatchObject({ ok: false, errors: { kind: expect.any(String) } });
    }
    for (const url of ["https://youtube.com/watch?v=1", "http://lapse.hackclub.com/timelapse/1", "https://lapse.hackclub.com.evil.dev/timelapse/1", "https://lapse.hackclub.com/user/1", "https://lapse.hackclub.com/", "nope"]) {
      expect(await log.addLapseEntry(p, { ...lapse(id, 1), url }, now)).toMatchObject({ ok: false, errors: { url: expect.any(String) } });
    }
    expect(await db().select().from(liteLapseEntries)).toHaveLength(0);
  });

  it("ignores a duration if one is sent", async () => {
    const p = await participant();
    const id = await project(p);
    const sent = { ...lapse(id, 1), minutes: "480" } as ReturnType<typeof lapse>;
    expect(await log.addLapseEntry(p, sent, at(D2, "12:00"))).toMatchObject({ ok: true });
    const [row] = await db().select().from(liteLapseEntries);
    expect(row.minutes).toBeNull();
    await log.syncHackatime(p, p.token, at(D3, "09:00"));
    expect((await state(p, at(D3, "09:00"))).daysOf(id).map((d) => d.seconds)).toEqual([0]);
  });

  it("takes no duration from the form: one that is posted anyway is dropped by the action", async () => {
    const p = await participant();
    const id = await project(p);
    jar.clear();
    await createSession(p.id);
    const { addLapseAction } = await import("@/app/lite/actions");
    const form = new FormData();
    for (const [k, v] of Object.entries({ ...lapse(id, 9), minutes: "480" })) form.set(k, v);
    // A saved entry ends in a redirect back to the workbench.
    await expect(addLapseAction(null, form)).rejects.toMatchObject({ digest: expect.stringContaining("at=bench") });
    const [row] = await db().select().from(liteLapseEntries);
    expect(row).toMatchObject({ kind: "business", minutes: null });
  });

  it("always dates the entry today, whatever the request says", async () => {
    const p = await participant();
    const id = await project(p);
    const forged = { ...lapse(id, 1), day: D1 } as ReturnType<typeof lapse>;
    expect(await log.addLapseEntry(p, forged, at(D3, "09:00"))).toMatchObject({ ok: true, day: D3 });
  });

  it("refuses a link anyone has already used", async () => {
    const a = await participant();
    const b = await participant();
    const ida = await project(a);
    const idb = await project(b);
    expect((await log.addLapseEntry(a, lapse(ida, 7), at(D2, "09:00"))).ok).toBe(true);
    expect(await log.addLapseEntry(b, lapse(idb, 7), at(D2, "10:00"))).toMatchObject({ ok: false, errors: { url: expect.stringMatching(/already/) } });
    // The same recording under another spelling of its address is still the same recording.
    for (const url of ["https://lapse.hackclub.com/timelapse/7#t=10", "https://lapse.hackclub.com/timelapse/7/?x=1", "https://LAPSE.hackclub.com/timelapse/7"]) {
      expect(await log.addLapseEntry(a, { ...lapse(ida, 7), url }, at(D3, "09:00"))).toMatchObject({ ok: false, errors: { url: expect.stringMatching(/already/) } });
    }
  });

  it("refuses an entry on someone else's project", async () => {
    const owner = await participant();
    const other = await participant();
    const id = await project(owner);
    expect((await log.addLapseEntry(other, lapse(id, 1), at(D2, "09:00"))).ok).toBe(false);
  });

  it("can be deleted until a submitted ship covers it", async () => {
    const p = await participant();
    const id = await project(p);
    const free = await log.addLapseEntry(p, lapse(id, 1), at(D1, "09:00"));
    const other = await participant();
    expect(await log.deleteLapseEntry(other, free.ok ? free.id : "")).toBe(false);
    expect(await log.deleteLapseEntry(p, free.ok ? free.id : "")).toBe(true);

    const kept = await log.addLapseEntry(p, lapse(id, 2), at(D1, "10:00"));
    code(p, D1, "11:00", 30);
    expect((await save(p, id, at(D2, "09:00"), { submit: true })).ok).toBe(true);
    expect(await log.deleteLapseEntry(p, kept.ok ? kept.id : "")).toBe(false);
    expect(await db().select().from(liteLapseEntries)).toHaveLength(1);
  });
});

describe("streak and pending alt coins", () => {
  it("prices each day at the rate times that day's own multiplier, and shows it as pending", async () => {
    const { p, id, now } = await shipped();
    const s = await state(p, now);
    expect(s.daysOf(id).map((d) => [d.day, d.productive, d.multiplier, d.coins])).toEqual([
      [D1, true, 100, 1000],
      [D2, true, 101, 757],
      // 20 minutes of code alone isn't productive; the 30-minute recording logged as business is.
      [D3, true, 102, 850],
      [D4, false, 100, 166],
    ]);
    expect(s.streak).toMatchObject({ current: 3, todayProductive: false, todayMultiplier: 103 });
    expect(s.todayTotals).toEqual({ technicalSeconds: 600, businessSeconds: 0 });
    expect(s.daysOf(id)[2]).toMatchObject({ day: D3, hackatimeSeconds: 3000, lapseSeconds: 1800, businessSeconds: 1800, technicalSeconds: 1200, struckSeconds: 0, seconds: 3000 });
    expect(s.pendingOf(id)).toBe(1000 + 757 + 850 + 166);
    expect(s.balance).toBe(0);
  });

  it("doesn't add technical and business time together to reach 30 minutes", async () => {
    const p = await participant();
    const id = await project(p);
    code(p, D1, "09:00", 20);
    record(p, D1, "12:00", 20, 1);
    await log.addLapseEntry(p, lapse(id, 1), at(D1, "12:30"));
    await log.syncHackatime(p, p.token, at(D2, "09:00"));
    const s = await state(p, at(D2, "09:00"));
    expect(s.daysOf(id)[0]).toMatchObject({ productive: false, multiplier: 100, hackatimeSeconds: 2400, lapseSeconds: 1200, technicalSeconds: 1200, businessSeconds: 1200 });
  });

  it("makes a day productive on a 30-minute recording logged as business, and on nothing else of it", async () => {
    const p = await participant();
    const id = await project(p);
    record(p, D1, "12:00", 30, 1);
    await log.addLapseEntry(p, lapse(id, 1), at(D1, "12:40"));
    await log.syncHackatime(p, p.token, at(D2, "09:00"));
    expect((await state(p, at(D2, "09:00"))).daysOf(id)[0]).toMatchObject({ productive: true, businessSeconds: 1800, technicalSeconds: 0 });
  });

  it("never counts Lapse time twice: a lapsed half hour inside an hour and a half pays an hour and a half", async () => {
    await signInAsAdmin();
    await setRate("10", at(D0, "00:00"));
    const p = await participant();
    const id = await project(p);
    code(p, D1, "09:00", 60);
    record(p, D1, "12:00", 30, 1);
    await log.addLapseEntry(p, lapse(id, 1), at(D1, "12:40"));
    await log.syncHackatime(p, p.token, at(D2, "09:00"));
    expect((await state(p, at(D2, "09:00"))).daysOf(id)[0]).toMatchObject({ hackatimeSeconds: 5400, lapseSeconds: 1800, seconds: 5400, multiplier: 100, coins: 1500 });
  });

  it("counts a productive day across the participant's projects", async () => {
    const p = await participant(["synth", "drums"]);
    const a = await project(p, "synth", "Synth");
    const b = await project(p, "drums", "Drums");
    code(p, D1, "09:00", 20, "synth");
    code(p, D1, "10:00", 15, "drums");
    await log.syncHackatime(p, p.token, at(D2, "09:00"));
    const s = await state(p, at(D2, "09:00"));
    expect(s.daysOf(a)[0].productive).toBe(true);
    expect(s.daysOf(b)[0].productive).toBe(true);
  });

  it("applies a new rate only to days that begin after it", async () => {
    await signInAsAdmin();
    await setRate("10", at(D0, "00:00"));
    await setRate("12", at(D2, "15:00"));
    const p = await participant();
    const id = await project(p);
    for (const d of [D1, D2, D3]) code(p, d, "09:00", 60);
    await log.syncHackatime(p, p.token, at(D4, "09:00"));
    const s = await state(p, at(D4, "09:00"));
    expect(s.daysOf(id).map((d) => d.rate)).toEqual([1000, 1000, 1200]);
    expect((await listRates()).map((r) => r.rate)).toEqual([1200, 1000]);
  });

  it("is worth nothing until a rate is set", async () => {
    const p = await participant();
    const id = await project(p);
    code(p, D1, "09:00", 60);
    await log.syncHackatime(p, p.token, at(D2, "09:00"));
    expect((await state(p, at(D2, "09:00"))).pendingOf(id)).toBe(0);
  });

  it("lets only an admin set the rate, and refuses a bad one", async () => {
    const p = await participant();
    await createSession(p.id);
    await expect(setRate("10")).rejects.toBeInstanceOf(ForbiddenError);
    jar.clear();
    await signInAsAdmin();
    expect((await setRate("-3")).ok).toBe(false);
    expect((await setRate("ten")).ok).toBe(false);
    expect(await listRates()).toHaveLength(0);
  });
});

describe("shipping", () => {
  it("saves a draft, encrypted, and refuses an unsupported code URL", async () => {
    const p = await participant();
    const id = await project(p);
    expect(await save(p, id, at(D2, "09:00"), { input: content({ codeUrl: "https://example.com/zip" }) })).toMatchObject({
      ok: false,
      errors: { codeUrl: expect.any(String) },
    });
    expect(await save(p, id, at(D2, "09:00"))).toEqual({ ok: true, status: "draft", number: null });
    const [row] = await shipRows(id);
    expect(row).toMatchObject({ status: "draft", number: null });
    expect(row.contentEnc).not.toContain("PLAINTEXT-LITE-SHIP");
    // Saving again keeps one draft and keeps its screenshot.
    expect((await save(p, id, at(D2, "09:05"), { shot: null, input: content({ description: "second pass" }) })).ok).toBe(true);
    expect(await shipRows(id)).toHaveLength(1);
  });

  it("needs a screenshot and refuses someone else's project", async () => {
    const p = await participant();
    const other = await participant();
    const id = await project(p);
    expect(await save(p, id, at(D2, "09:00"), { shot: null })).toMatchObject({ ok: false, errors: { screenshot: expect.any(String) } });
    expect((await save(other, id, at(D2, "09:00"))).ok).toBe(false);
    expect(await shipRows(id)).toHaveLength(0);
  });

  it("covers the unpaid complete days and leaves today for the next ship", async () => {
    const { id, ship, p, now } = await shipped();
    expect(ship).toMatchObject({ status: "submitted", number: 1, throughDay: D3 });
    const days = await db().select().from(liteDays).where(eq(liteDays.projectId, id)).orderBy(liteDays.day);
    expect(days.map((d) => [d.day, d.shipId === ship.id])).toEqual([
      [D1, true],
      [D2, true],
      [D3, true],
      [D4, false],
    ]);
    expect((await db().select().from(liteLapseEntries))[0].shipId).toBe(ship.id);
    const view = await ships.projectShips(db(), await state(p, now), id);
    expect(view.history).toMatchObject([{ number: 1, status: "submitted", days: 3, coins: 2607, message: null }]);
    expect(view.form).toMatchObject({ number: 2, inReview: true, covers: { days: 0 } });
  });

  it("refuses when there are no complete days to pay", async () => {
    const p = await participant();
    const id = await project(p);
    code(p, D1, "09:00", 90);
    expect(await save(p, id, at(D1, "18:00"), { submit: true })).toEqual({ ok: false, errors: { form: ships.NOTHING_TO_PAY } });
    expect(await shipRows(id)).toHaveLength(0);
  });

  it("refuses to submit when Hackatime is down or not connected, and keeps the draft", async () => {
    const p = await participant();
    const id = await project(p);
    code(p, D1, "09:00", 90);
    await save(p, id, at(D2, "09:00"));
    fake.hackatimeDown = true;
    expect(await save(p, id, at(D2, "09:10"), { submit: true, shot: null })).toMatchObject({ ok: false, errors: { form: expect.stringMatching(/can't be reached/) } });
    fake.hackatimeDown = false;
    expect(await save(p, id, at(D2, "09:10"), { submit: true, shot: null, token: null })).toMatchObject({ ok: false, errors: { form: expect.stringMatching(/connect hackatime/) } });
    expect((await shipRows(id)).map((r) => r.status)).toEqual(["draft"]);
  });

  it("locks a submitted ship: saving makes a separate draft and a second submit is refused", async () => {
    const { p, id, ship } = await shipped();
    code(p, D4, "12:00", 60);
    expect(await save(p, id, at(D5, "09:00"), { submit: true, input: content({ description: "sneaky edit" }) })).toEqual({
      ok: false,
      errors: { form: ships.SHIP_IN_REVIEW },
    });
    expect((await save(p, id, at(D5, "09:00"), { input: content({ description: "next one" }) })).ok).toBe(true);
    const rows = await shipRows(id);
    expect(rows.map((r) => r.status)).toEqual(["submitted", "draft"]);
    expect(rows[0].contentEnc).toBe(ship.contentEnc);
  });

  it("numbers ships per project and only pays later days the second time", async () => {
    const { p, id, ship } = await shipped();
    expect((await approve(ship, at(D4, "12:00"))).applied).toBe(true);
    const before = await ships.projectShips(db(), await state(p, at(D4, "13:00")), id);
    // The next draft starts from the approved ship's content.
    expect(before.form).toMatchObject({ number: 2, status: "new", content: { description: "PLAINTEXT-LITE-SHIP" } });
    expect(before.form.content.screenshotKey).toBeTruthy();

    code(p, D4, "12:00", 30);
    code(p, D5, "09:00", 60);
    expect(await save(p, id, at(D6, "09:00"), { submit: true, shot: null })).toEqual({ ok: true, status: "submitted", number: 2 });
    const [, second] = await shipRows(id);
    const s = await state(p, at(D6, "09:00"));
    expect(s.daysOf(id).filter((d) => d.shipId === second.id).map((d) => [d.day, d.multiplier])).toEqual([
      [D4, 103],
      [D5, 104],
    ]);
  });
});

const parts = (projectId: string) => ledger(projectId).then((rows) => rows.map((l) => [l.day, l.part, l.hackatimeSeconds, l.lapseSeconds, l.rate, l.multiplier, l.coins]));
const shipRow = async (shipId: string) => (await db().select().from(liteShips).where(eq(liteShips.id, shipId)))[0];

// The standard story's numbers: D1 and D2 are code only (1000 and 757 coins). D3 is 20 minutes of
// code (340) and a 30-minute business recording (510), 850 together at 1.02x. 2097 technical, 510 business.

describe("review", () => {
  it("is for admins only", async () => {
    const { p, ship } = await shipped();
    jar.clear();
    await createSession(p.id);
    await expect(admin.listLiteShips()).rejects.toBeInstanceOf(ForbiddenError);
    await expect(admin.getLiteShip(ship.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(admin.markBusinessReviewed(ship.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(admin.resendToAri(ship.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(admin.strikeLapseEntry(ship.id, true)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(admin.participantEarnings(p.id)).rejects.toBeInstanceOf(ForbiddenError);
    jar.clear();
    await expect(admin.listLiteShips()).rejects.toBeInstanceOf(ForbiddenError);
    expect(await shipRow(ship.id)).toMatchObject({ status: "submitted", businessReviewedAt: null });
  });

  it("has no way for an admin to decide a ship", () => {
    expect(Object.keys(admin).filter((name) => /decide|approve|reject/i.test(name))).toEqual([]);
  });

  it("lists submitted ships, never drafts, and shows the days being paid", async () => {
    const { p, id, ship } = await shipped();
    await save(p, id, at(D4, "10:30"));
    expect(await admin.listLiteShips("submitted")).toMatchObject([
      { id: ship.id, number: 1, projectName: "Synth", seconds: 3600 + 2700 + 3000, coins: 2607, notSent: true, businessToReview: true, flag: null },
    ]);
    expect(await admin.listLiteShips("approved")).toEqual([]);
    const detail = (await admin.getLiteShip(ship.id))!;
    expect(detail.owner.timezone).toBe(LA);
    expect(detail.days.map((d) => [d.day, d.coins, d.entries.length])).toEqual([
      [D1, 1000, 0],
      [D2, 757, 0],
      [D3, 850, 1],
    ]);
    expect(detail.days[2].entries[0]).toMatchObject({ url: "https://lapse.hackclub.com/timelapse/1", kind: "business", seconds: 1800, minutes: null, journal: JOURNAL });
    expect(detail.days[2]).toMatchObject({ hackatimeSeconds: 3000, lapseSeconds: 1800, businessSeconds: 1800, technicalSeconds: 1200, technicalCoins: 340, businessCoins: 510 });
    expect(detail.total).toEqual({ seconds: 9300, coins: 2607 });
    expect(detail.technical).toEqual({ claimedSeconds: 7500, approvedSeconds: null });
    expect(detail.business).toMatchObject({ seconds: 1800, pending: 510, toReview: true, reviewedAt: null, paidAt: null, canReview: true });
    expect(detail.ari).toMatchObject({ shipId: null, sentAt: null, flag: null });
    expect(detail.fundClaimedSeconds).toBe(0);
  });

  it("pays the technical time of every covered day when Ari approves, in one step, and the business time once it is reviewed here", async () => {
    const { p, id, ship, adminUser } = await shipped();
    expect(await ledger(id)).toHaveLength(0);
    expect(await decide(id, "approve", { internal: "INTERNAL-REASON" }, at(D4, "12:00"))).toEqual({ applied: true, shipId: ship.id, status: "approved", coins: 2097 });
    expect(await parts(id)).toEqual([
      [D1, "technical", 3600, 0, 1000, 100, 1000],
      [D2, "technical", 2700, 0, 1000, 101, 757],
      [D3, "technical", 1200, 0, 1000, 102, 340],
    ]);
    let s = await state(p, at(D4, "13:00"));
    expect(s.balance).toBe(2097);
    // Today's 10 minutes, and D3's business half hour.
    expect(s.pendingOf(id)).toBe(166 + 510);
    expect(s.daysOf(id)[2]).toMatchObject({ day: D3, technicalPaid: true, businessPaid: false, paid: false, coins: 850, pendingCoins: 510, multiplier: 102 });
    let view = await ships.projectShips(db(), s, id);
    expect(view.history[0]).toMatchObject({ status: "approved", days: 3, coins: 2607, businessPending: 510, message: null, claimedTechnicalSeconds: 7500, approvedTechnicalSeconds: null });
    expect(JSON.stringify(view)).not.toContain("INTERNAL-REASON");
    let detail = (await admin.getLiteShip(ship.id))!;
    expect(detail.reviews).toMatchObject([{ decision: "approve", justification: "INTERNAL-REASON", by: "reviewer@hackclub.com", source: "ari" }]);
    expect(detail.business).toMatchObject({ pending: 510, toReview: true, canReview: true });
    expect(await admin.listLiteShips("approved")).toMatchObject([{ id: ship.id, notSent: false, businessToReview: true }]);
    // The days stay with the ship: nothing of them can be covered again.
    expect(view.form.covers.days).toBe(0);

    expect(await admin.markBusinessReviewed(ship.id, at(D4, "15:00"))).toEqual({ ok: true, coins: 510 });
    expect((await parts(id)).find((row) => row[1] === "business")).toEqual([D3, "business", 0, 1800, 1000, 102, 510]);
    expect(await ledger(id)).toHaveLength(4);
    s = await state(p, at(D4, "16:00"));
    expect(s.balance).toBe(2607);
    expect(s.pendingOf(id)).toBe(166);
    expect(s.daysOf(id)[2]).toMatchObject({ paid: true, coins: 850, pendingCoins: 0 });
    view = await ships.projectShips(db(), s, id);
    expect(view.history[0]).toMatchObject({ coins: 2607, businessPending: 0 });
    detail = (await admin.getLiteShip(ship.id))!;
    expect(detail.business).toMatchObject({ pending: 0, toReview: false, canReview: false, reviewedBy: `Name ${adminUser.hcId}` });
    expect(detail.business.paidAt).toEqual(at(D4, "15:00"));
    // One payout for each part, each with its own date.
    expect((await ships.payoutHistory(db(), s)).map((x) => [x.part, x.days, x.coins, x.paidAt])).toEqual([
      ["business", 1, 510, at(D4, "15:00")],
      ["technical", 3, 2097, at(D4, "12:00")],
    ]);
    // Reviewing twice pays nothing more.
    expect(await admin.markBusinessReviewed(ship.id, at(D4, "17:00"))).toMatchObject({ ok: false });
    expect(await ledger(id)).toHaveLength(4);
    const earnings = (await admin.participantEarnings(p.id))!;
    expect(earnings).toMatchObject({ balance: 2607, user: { id: p.id } });
    expect(earnings.projects[0]).toMatchObject({ pending: 166 });
    expect(earnings.projects[0].paid).toHaveLength(4);
  });

  it("pays the business time at the moment Ari approves when it was reviewed first", async () => {
    const { p, id, ship } = await shipped();
    expect(await admin.markBusinessReviewed(ship.id, at(D4, "11:00"))).toEqual({ ok: true, coins: 0 });
    expect(await ledger(id)).toHaveLength(0);
    expect((await state(p, at(D4, "11:30"))).balance).toBe(0);
    expect(await decide(id, "approve", {}, at(D4, "12:00"))).toMatchObject({ applied: true, coins: 2607 });
    expect(await ledger(id)).toHaveLength(4);
    expect((await state(p, at(D4, "13:00"))).balance).toBe(2607);
    expect((await shipRow(ship.id)).businessPaidAt).toEqual(at(D4, "12:00"));
  });

  it("never pays business time for a ship Ari sends back or rejects, however it was reviewed here", async () => {
    const { p, id, ship } = await shipped();
    expect((await admin.markBusinessReviewed(ship.id, at(D4, "11:00"))).ok).toBe(true);
    expect(await decide(id, "reject", { note: "this is a tutorial copy" }, at(D4, "12:00"))).toMatchObject({ applied: true, status: "rejected", coins: 0 });
    expect(await ledger(id)).toHaveLength(0);
    expect(await admin.markBusinessReviewed(ship.id, at(D4, "13:00"))).toMatchObject({ ok: false });
    expect((await state(p, at(D4, "13:00"))).balance).toBe(0);
  });

  it("settles a ship with no business time on approval, with nothing for an admin to do", async () => {
    await signInAsAdmin();
    await setRate("10", at(D0, "00:00"));
    const p = await participant();
    const id = await project(p);
    code(p, D1, "09:00", 60);
    expect((await save(p, id, at(D2, "09:00"), { submit: true })).ok).toBe(true);
    const [ship] = await shipRows(id);
    expect(await admin.listLiteShips("submitted")).toMatchObject([{ businessToReview: false }]);
    expect(await decide(id, "approve", {}, at(D2, "12:00"))).toMatchObject({ applied: true, coins: 1000 });
    expect((await shipRow(ship.id)).businessPaidAt).toEqual(at(D2, "12:00"));
    expect((await state(p, at(D2, "13:00"))).daysOf(id)[0]).toMatchObject({ paid: true, pendingCoins: 0 });
    expect(await admin.listLiteShips("approved")).toMatchObject([{ businessToReview: false }]);
  });

  it("pays a share of the technical coins when Ari approves fewer hours, and leaves the streak, the multipliers and the business time alone", async () => {
    const { p, id, ship } = await shipped();
    const before = await state(p, at(D4, "11:00"));
    // 5000 of the 7500 technical seconds: two thirds of each day's technical coins, rounded down.
    expect(await decide(id, "approve", { approvedSeconds: 5000, note: "two of the days look like tutorial work" }, at(D4, "12:00"))).toMatchObject({ applied: true, coins: 666 + 504 + 226 });
    expect(await parts(id)).toEqual([
      [D1, "technical", 3600, 0, 1000, 100, 666],
      [D2, "technical", 2700, 0, 1000, 101, 504],
      [D3, "technical", 1200, 0, 1000, 102, 226],
    ]);
    expect(await shipRow(ship.id)).toMatchObject({ claimedTechnicalSeconds: 7500, approvedTechnicalSeconds: 5000 });
    const after = await state(p, at(D4, "11:00"));
    expect(after.streak.current).toBe(before.streak.current);
    expect([...after.streak.byDay]).toEqual([...before.streak.byDay]);
    expect(after.balance).toBe(1396);
    // What Ari cut is gone: those days' technical time is paid and can't be claimed again.
    expect(after.pendingOf(id)).toBe(166 + 510);
    const view = await ships.projectShips(db(), after, id);
    expect(view.history[0]).toMatchObject({ status: "approved", claimedTechnicalSeconds: 7500, approvedTechnicalSeconds: 5000, message: "two of the days look like tutorial work", businessPending: 510, coins: 1396 + 510 });
    expect((await admin.getLiteShip(ship.id))!.technical).toEqual({ claimedSeconds: 7500, approvedSeconds: 5000 });
    // The business time was never Ari's to cut.
    expect(await admin.markBusinessReviewed(ship.id, at(D4, "15:00"))).toEqual({ ok: true, coins: 510 });
    // The next day's multiplier is what it would have been after a full approval.
    code(p, D4, "12:00", 30);
    await log.syncHackatime(p, p.token, at(D5, "09:00"));
    expect((await state(p, at(D5, "09:00"))).daysOf(id)[3]).toMatchObject({ day: D4, multiplier: 103 });
  });

  it("pays in full when Ari names no approved time, or more than was claimed", async () => {
    const { id, ship } = await shipped();
    expect(await decide(id, "approve", { approvedSeconds: 99_999 }, at(D4, "12:00"))).toMatchObject({ applied: true, coins: 2097 });
    expect((await shipRow(ship.id)).approvedTechnicalSeconds).toBeNull();
  });

  it("keeps paid days exactly as paid when the rate changes or the streak resets", async () => {
    const { p, id, ship } = await shipped();
    await approve(ship, at(D4, "12:00"));
    await setRate("99", at(D4, "13:00"));
    // D4 ends short and D5 is skipped: the streak is gone, the paid days aren't.
    const s = await state(p, at(D6, "09:00"));
    expect(s.streak.current).toBe(0);
    expect(s.balance).toBe(2607);
    expect(s.daysOf(id).slice(0, 3).map((d) => [d.multiplier, d.rate, d.coins, d.paid])).toEqual([
      [100, 1000, 1000, true],
      [101, 1000, 757, true],
      [102, 1000, 850, true],
    ]);
  });

  it("can't pay either part of a day twice", async () => {
    const { p, id, ship } = await shipped();
    await approve(ship, at(D4, "12:00"));
    const row = { userId: p.id, projectId: id, shipId: ship.id, hackatimeSeconds: 1, lapseSeconds: 0, rate: 1000, multiplier: 100, coins: 1 };
    await expect(db().insert(liteLedger).values({ ...row, day: D1, part: "technical" })).rejects.toThrow();
    await expect(db().insert(liteLedger).values({ ...row, day: D3, part: "business" })).rejects.toThrow();
    await expect(db().insert(liteLedger).values({ ...row, day: D1, part: "sideways" as never })).rejects.toThrow();
    expect(await ledger(id)).toHaveLength(4);
  });

  it("reads a day paid whole, before days were paid in parts, as both parts paid", async () => {
    const { p, id, ship } = await shipped();
    await db().update(liteShips).set({ status: "approved", decidedAt: at(D4, "12:00") }).where(eq(liteShips.id, ship.id));
    await db().insert(liteLedger).values({ userId: p.id, projectId: id, shipId: ship.id, day: D3, hackatimeSeconds: 1200, lapseSeconds: 1800, rate: 1000, multiplier: 102, coins: 850 });
    const s = await state(p, at(D4, "13:00"));
    expect(s.daysOf(id)[2]).toMatchObject({ day: D3, paid: true, technicalPaid: true, businessPaid: true, coins: 850, technicalCoins: 340, businessCoins: 510, pendingCoins: 0 });
    // An old approval has nothing left for an admin to review.
    expect(await admin.listLiteShips("approved")).toMatchObject([{ businessToReview: false }]);
  });

  it("decides a submission once, however Ari delivers it", async () => {
    const { id, ship } = await shipped();
    const results = await Promise.all([decide(id, "approve", {}, at(D4, "12:00")), decide(id, "reject", { note: "not this time" }, at(D4, "12:00"))]);
    expect(results.filter((r) => r.applied)).toHaveLength(1);
    expect(results.find((r) => !r.applied)).toEqual({ applied: false, reason: "no_ship" });
    const approved = (await shipRow(ship.id)).status === "approved";
    expect(await ledger(id)).toHaveLength(approved ? 3 : 0);
    // The same delivery again, as a retry would bring it.
    expect(await decide(id, approved ? "approve" : "reject", { note: "not this time" }, at(D4, "12:05"))).toEqual({ applied: false, reason: "no_ship" });
    expect(await ledger(id)).toHaveLength(approved ? 3 : 0);
    expect((await admin.getLiteShip(ship.id))!.reviews).toHaveLength(1);
  });

  it("ignores a decision for an earlier submission, and one for a project it doesn't have", async () => {
    const { id, ship } = await shipped();
    await db().update(liteShips).set({ ariShipId: "AR-2", ariSentAt: at(D4, "10:01") }).where(eq(liteShips.id, ship.id));
    expect(await decide(id, "approve", { ariId: "AR-1" }, at(D4, "12:00"))).toEqual({ applied: false, reason: "stale" });
    expect(await decide("3f2b6c1e-0000-4000-8000-000000000000", "approve", {}, at(D4, "12:00"))).toEqual({ applied: false, reason: "no_ship" });
    expect(await decide("site-9f2a", "approve", {}, at(D4, "12:00"))).toEqual({ applied: false, reason: "no_ship" });
    expect(await shipRow(ship.id)).toMatchObject({ status: "submitted" });
    expect(await ledger(id)).toHaveLength(0);
    expect(await decide(id, "approve", { ariId: "AR-2" }, at(D4, "12:00"))).toMatchObject({ applied: true });
  });

  it("sends a ship back with Ari's note, pays nothing, and takes a resubmit under the same number", async () => {
    const { p, id, ship } = await shipped();
    await db().update(liteShips).set({ ariShipId: "AR-1", ariSentAt: at(D4, "10:01") }).where(eq(liteShips.id, ship.id));
    expect(await decide(id, "needs_changes", { note: "the demo link is dead", ariId: "AR-1" }, at(D4, "12:00"))).toMatchObject({ applied: true, status: "needs_changes", coins: 0 });
    expect(await ledger(id)).toHaveLength(0);
    const s = await state(p, at(D4, "13:00"));
    const view = await ships.projectShips(db(), s, id);
    expect(view.form).toMatchObject({ number: 1, status: "needs_changes", message: "the demo link is dead", inReview: false, covers: { days: 3 } });
    expect(await save(p, id, at(D5, "09:00"), { submit: true, shot: null, input: content({ playableUrl: "https://fixed.example.com" }) })).toEqual({
      ok: true,
      status: "submitted",
      number: 1,
    });
    const rows = await shipRows(id);
    expect(rows).toHaveLength(1);
    // A new submission: not sent anywhere yet, and Ari's id for the old one is forgotten.
    expect(rows[0]).toMatchObject({ status: "submitted", throughDay: D4, decidedAt: null, ariShipId: null, ariSentAt: null, ariAttempts: 0, ariNextAttemptAt: at(D5, "09:00") });
    expect((await admin.getLiteShip(ship.id))!.reviews).toHaveLength(1);
    // The old submission's decision arriving again changes nothing once Ari has answered the new one.
    await db().update(liteShips).set({ ariShipId: "AR-2" }).where(eq(liteShips.id, ship.id));
    expect(await decide(id, "reject", { note: "late", ariId: "AR-1" }, at(D5, "10:00"))).toEqual({ applied: false, reason: "stale" });
  });

  it("puts a standard sentence where Ari's reviewer left the note empty", async () => {
    const { p, id } = await shipped();
    expect(await decide(id, "needs_changes", { note: "" }, at(D4, "12:00"))).toMatchObject({ applied: true, status: "needs_changes" });
    const view = await ships.projectShips(db(), await state(p, at(D4, "13:00")), id);
    expect(view.form.message).toBe(review.NO_NOTE.needs_changes);
  });

  it("keeps a business review and its strikes across a resubmit, unless the resubmit covers new business work", async () => {
    const { p, id, ship } = await shipped();
    const [entry] = await db().select().from(liteLapseEntries);
    expect(await admin.strikeLapseEntry(entry.id, true, at(D4, "11:00"))).toBe(true);
    expect((await admin.markBusinessReviewed(ship.id, at(D4, "11:30"))).ok).toBe(true);
    await decide(id, "needs_changes", { note: "fix the link" }, at(D4, "12:00"));
    expect((await save(p, id, at(D5, "09:00"), { submit: true, shot: null })).ok).toBe(true);
    expect((await shipRow(ship.id)).businessReviewedAt).toEqual(at(D4, "11:30"));
    expect((await db().select().from(liteLapseEntries))[0].struckAt).not.toBeNull();

    await decide(id, "needs_changes", { note: "still broken" }, at(D5, "12:00"));
    record(p, D5, "13:00", 30, 2);
    expect((await log.addLapseEntry(p, lapse(id, 2), at(D5, "14:00"))).ok).toBe(true);
    expect((await save(p, id, at(D6, "09:00"), { submit: true, shot: null })).ok).toBe(true);
    expect(await shipRow(ship.id)).toMatchObject({ businessReviewedAt: null, businessReviewedByUserId: null });
    expect((await db().select().from(liteLapseEntries).where(eq(liteLapseEntries.id, entry.id)))[0].struckAt).not.toBeNull();
  });

  it("rejects with Ari's note, pays nothing, and frees the days for a later ship", async () => {
    const { p, id } = await shipped();
    expect((await decide(id, "reject", { note: "this is a tutorial copy" }, at(D4, "12:00"))).applied).toBe(true);
    const s = await state(p, at(D4, "13:00"));
    expect(s.balance).toBe(0);
    expect(s.pendingOf(id)).toBe(2607 + 166);
    const view = await ships.projectShips(db(), s, id);
    expect(view.history[0]).toMatchObject({ number: 1, status: "rejected", message: "this is a tutorial copy" });
    expect(view.form).toMatchObject({ number: 2, covers: { days: 3 } });
    // Rejected is final.
    expect((await decide(id, "approve", {}, at(D4, "14:00"))).applied).toBe(false);
    expect(await save(p, id, at(D5, "09:00"), { submit: true })).toEqual({ ok: true, status: "submitted", number: 2 });
  });

  it("re-prices the ship when a business entry is struck, and stops striking once the business time is settled", async () => {
    const { p, id, ship } = await shipped();
    const [entry] = await db().select().from(liteLapseEntries);
    expect(await admin.strikeLapseEntry(entry.id, true, at(D4, "11:00"))).toBe(true);
    let detail = (await admin.getLiteShip(ship.id))!;
    // D3 falls back to 20 minutes of code: not productive, 1.00x, and the recording pays nothing.
    expect(detail.days[2]).toMatchObject({ day: D3, productive: false, multiplier: 100, businessSeconds: 0, technicalSeconds: 1200, struckSeconds: 1800, seconds: 1200, coins: 333 });
    expect(detail.days[2].entries[0].struck).toBe(true);
    expect(await admin.strikeLapseEntry(entry.id, false)).toBe(true);
    detail = (await admin.getLiteShip(ship.id))!;
    expect(detail.days[2]).toMatchObject({ productive: true, multiplier: 102, coins: 850 });

    await admin.strikeLapseEntry(entry.id, true, at(D4, "11:30"));
    // No business time is left, so Ari's approval settles the whole ship.
    expect(await decide(id, "approve", {}, at(D4, "12:00"))).toMatchObject({ applied: true, coins: 1000 + 757 + 333 });
    expect(await admin.strikeLapseEntry(entry.id, false)).toBe(false);
    expect((await state(p, at(D4, "13:00"))).balance).toBe(2090);
    expect((await ledger(id))[2]).toMatchObject({ day: D3, part: "technical", hackatimeSeconds: 1200, lapseSeconds: 0, multiplier: 100, coins: 333 });
  });

  it("lets a business entry be struck after Ari's approval without touching what was paid", async () => {
    const { p, id, ship } = await shipped();
    const [entry] = await db().select().from(liteLapseEntries);
    await decide(id, "approve", {}, at(D4, "12:00"));
    const paid = await parts(id);
    expect(await admin.strikeLapseEntry(entry.id, true, at(D4, "13:00"))).toBe(true);
    expect(await parts(id)).toEqual(paid);
    expect(await admin.markBusinessReviewed(ship.id, at(D4, "14:00"))).toEqual({ ok: true, coins: 0 });
    expect(await parts(id)).toEqual(paid);
    expect((await state(p, at(D4, "15:00"))).balance).toBe(2097);
    expect(await admin.strikeLapseEntry(entry.id, false)).toBe(false);
  });

  it("strikes one recording of two and leaves the other's time alone", async () => {
    await signInAsAdmin();
    await setRate("10", at(D0, "00:00"));
    const p = await participant();
    const id = await project(p);
    record(p, D1, "09:00", 45, 1);
    record(p, D1, "14:00", 15, 2);
    const kept = await log.addLapseEntry(p, lapse(id, 1), at(D1, "15:00"));
    const gone = await log.addLapseEntry(p, lapse(id, 2), at(D1, "15:05"));
    expect((await save(p, id, at(D2, "09:00"), { submit: true })).ok).toBe(true);
    const [ship] = await shipRows(id);
    expect((await admin.getLiteShip(ship.id))!.days[0]).toMatchObject({ seconds: 3600, businessSeconds: 3600, coins: 1000 });
    expect(await admin.strikeLapseEntry(gone.ok ? gone.id : "", true)).toBe(true);
    const day = (await admin.getLiteShip(ship.id))!.days[0];
    expect(day).toMatchObject({ seconds: 2700, businessSeconds: 2700, struckSeconds: 900, productive: true, coins: 750 });
    expect(day.entries.find((e) => e.id === (kept.ok ? kept.id : ""))).toMatchObject({ struck: false, seconds: 2700 });
  });

  it("refuses to strike a technical entry: that time is Ari's to review", async () => {
    await signInAsAdmin();
    await setRate("10", at(D0, "00:00"));
    const p = await participant();
    const id = await project(p);
    record(p, D1, "09:00", 60, 1);
    const tech = await log.addLapseEntry(p, lapse(id, 1, "technical"), at(D1, "15:00"));
    expect((await save(p, id, at(D2, "09:00"), { submit: true })).ok).toBe(true);
    const [ship] = await shipRows(id);
    expect(await admin.strikeLapseEntry(tech.ok ? tech.id : "", true)).toBe(false);
    expect((await admin.getLiteShip(ship.id))!.days[0]).toMatchObject({ seconds: 3600, technicalSeconds: 3600, struckSeconds: 0, coins: 1000 });
    // And nobody here can move it to the business side, or back.
    expect(Object.keys(admin).filter((name) => /kind/i.test(name))).toEqual([]);
  });

  it("records what Ari reports after deciding, and changes nothing because of it", async () => {
    const { p, id, ship } = await shipped();
    await approve(ship, at(D4, "12:00"));
    const paid = await parts(id);
    expect(await review.applyAriDelivery({ kind: "flag", flag: "review.requeued", projectId: id, ariId: "AR-1" }, at(D4, "14:00"))).toEqual({ applied: false, reason: "flagged" });
    expect(await shipRow(ship.id)).toMatchObject({ status: "approved", ariFlag: "review.requeued", ariFlagAt: at(D4, "14:00") });
    expect(await parts(id)).toEqual(paid);
    expect((await state(p, at(D4, "15:00"))).balance).toBe(2607);
    expect(await admin.listLiteShips("approved")).toMatchObject([{ flag: "review.requeued" }]);
    expect((await admin.getLiteShip(ship.id))!.ari).toMatchObject({ flag: "review.requeued" });
    expect(await review.applyAriDelivery({ kind: "ignored", event: "ship.updated" }, at(D4, "14:30"))).toEqual({ applied: false, reason: "ignored" });
  });

  it("warns the reviewer when a Fund claim appears on the same Hackatime project", async () => {
    const decider = await makeUser();
    await signInAsAdmin();
    await setRate("10", at(D0, "00:00"));
    const p = await participant(["big-project"]);
    const id = await project(p, "big-project", "Big");
    code(p, D1, "09:00", 60, "big-project");
    expect((await save(p, id, at(D2, "09:00"), { submit: true })).ok).toBe(true);
    // They apply to Fund with the same project afterwards, and it is approved.
    expect((await submitApplication(p, projectInput, p.token)).ok).toBe(true);
    const [app] = await db().select().from(applications);
    await forceDecision(app.id, "approved", decider.id);
    const [ship] = await shipRows(id);
    expect((await admin.getLiteShip(ship.id))!.fundClaimedSeconds).toBeGreaterThan(0);
  });
});

describe("sending ships to Ari", () => {
  const SECRET = "whsec_test-signing-secret";
  const on = () => {
    Object.assign(process.env, { LITE_ARI_INGEST_URL: "https://ari.test/api/ingest/prog1", LITE_ARI_SIGNING_SECRET: SECRET });
    resetEnvCache();
  };
  afterEach(() => {
    delete process.env.LITE_ARI_INGEST_URL;
    delete process.env.LITE_ARI_SIGNING_SECRET;
    resetEnvCache();
  });

  it("refuses a submit from someone with no Slack id, before anything is locked, and keeps the draft", async () => {
    await setRateAsAdmin();
    const u = await makeUser();
    const token = `tok-${u.id}`;
    fake.tokens.set(token, { sub: u.hcId });
    fake.projects.set(u.hcId, [{ name: "synth", total_seconds: 40 * 3600 }]);
    const p = { ...u, token };
    expect(await joinLite(p, LA)).toEqual({ ok: true });
    const id = await project(p);
    code(p, D1, "09:00", 60);
    expect((await save(p, id, at(D2, "09:00"))).ok).toBe(true);
    expect(await save(p, id, at(D2, "09:05"), { submit: true, shot: null })).toEqual({ ok: false, errors: { form: ships.NO_SLACK_ID } });
    expect(ships.NO_SLACK_ID).toMatch(/slack id/);
    const rows = await shipRows(id);
    expect(rows).toMatchObject([{ status: "draft", number: null }]);
    expect(await db().select().from(liteDays).where(eq(liteDays.shipId, rows[0].id))).toEqual([]);
  });

  it("submits and sends nothing while Ari isn't configured, leaving the ship marked unsent", async () => {
    const { ship } = await shipped();
    expect(await review.deliverDue(at(D4, "10:05"))).toBe(0);
    expect(await review.deliverToAri(ship.id, at(D4, "10:05"))).toBe("skipped");
    expect(fake.ari.requests).toHaveLength(0);
    expect(await shipRow(ship.id)).toMatchObject({ status: "submitted", ariSentAt: null, claimedTechnicalSeconds: 7500 });
    expect(await admin.listLiteShips("submitted")).toMatchObject([{ notSent: true }]);
  });

  it("sends the technical time as program-vouched seconds, signed, with nothing of the business work", async () => {
    const { p, id, ship } = await shipped();
    on();
    expect(await review.deliverDue(at(D4, "10:05"))).toBe(1);
    expect(fake.ari.requests).toHaveLength(1);
    const [sent] = fake.ari.requests;
    expect(sent.body).toMatchObject({
      external_id: id,
      title: "Synth",
      description: "PLAINTEXT-LITE-SHIP",
      repo_url: "https://github.com/orpheus/synth",
      demo_url: "https://synth.example.com",
      maker: { email: `${p.hcId}@x.dev`, name: `Name ${p.hcId}`, program_seconds: 7500 },
      meta: { "Lite ship": "#1", "Days covered": `${D1} to ${D3}`, "Hackatime project": "synth", "Fellows Fund claim on this Hackatime project": "none" },
    });
    expect((sent.body.maker as { slack_id: string }).slack_id).toMatch(/^U\d+$/);
    expect(sent.body).not.toHaveProperty("hackatime_projects");
    expect(sent.body).not.toHaveProperty("journals");
    expect(sent.body).not.toHaveProperty("is_update");
    // 30 minutes of business time, its journal and its recording stay here.
    for (const kept of ["what i got done", "lapse.hackclub.com", "9300", "1800"]) expect(sent.raw).not.toContain(kept);
    expect(sent.raw).not.toContain(SECRET);
    expect(sent.timestamp).toBe(String(Math.floor(at(D4, "10:05").getTime() / 1000)));
    expect(sent.signature).toBe(createHmac("sha256", SECRET).update(`${sent.timestamp}.${sent.raw}`).digest("hex"));
    expect(await shipRow(ship.id)).toMatchObject({ ariSentAt: at(D4, "10:05"), ariShipId: "AR-1", ariError: null, ariNextAttemptAt: null });
    expect(await admin.listLiteShips("submitted")).toMatchObject([{ notSent: false }]);
    expect((await admin.getLiteShip(ship.id))!.ari).toMatchObject({ shipId: "AR-1", sentAt: at(D4, "10:05") });
    // Nothing is due any more.
    expect(await review.deliverDue(at(D4, "10:06"))).toBe(0);
    expect(fake.ari.requests).toHaveLength(1);
  });

  it("keeps trying while Ari can't be reached, and gets there on a later tick", async () => {
    on();
    fake.ari.down = true;
    const { ship } = await shipped();
    expect(await review.deliverDue(at(D4, "10:05"))).toBe(0);
    expect(await shipRow(ship.id)).toMatchObject({ status: "submitted", ariSentAt: null, ariAttempts: 1, ariError: "TypeError", ariNextAttemptAt: at(D4, "10:06") });
    // Not before its turn.
    expect(await review.deliverDue(at(D4, "10:05"))).toBe(0);
    fake.ari.down = false;
    fake.ari.status = 500;
    expect(await review.deliverDue(at(D4, "10:06"))).toBe(0);
    expect(await shipRow(ship.id)).toMatchObject({ ariAttempts: 2, ariError: "500", ariNextAttemptAt: at(D4, "10:11") });
    fake.ari.status = 202;
    expect(await review.deliverDue(at(D4, "10:11"))).toBe(1);
    expect(await shipRow(ship.id)).toMatchObject({ ariSentAt: at(D4, "10:11"), ariShipId: "AR-1", ariError: null });
  });

  it("takes 'already queued' as received, and stops at a request Ari calls invalid until an admin resends", async () => {
    on();
    const { ship } = await shipped();
    fake.ari.status = 422;
    fake.ari.answer = { error: "invalid_payload", field: "thumbnail_url" };
    expect(await review.deliverToAri(ship.id, at(D4, "10:05"))).toBe("refused");
    expect(await shipRow(ship.id)).toMatchObject({ ariSentAt: null, ariError: "422 invalid_payload thumbnail_url", ariNextAttemptAt: null });
    expect(await review.deliverDue(at(D5, "10:00"))).toBe(0);
    expect(fake.ari.requests).toHaveLength(1);
    expect((await admin.getLiteShip(ship.id))!.ari).toMatchObject({ error: "422 invalid_payload thumbnail_url", attempts: 1, nextAttemptAt: null });

    fake.ari.status = 409;
    fake.ari.answer = { error: "already_queued", id: "AR-7" };
    expect(await admin.resendToAri(ship.id, at(D5, "11:00"))).toBe("sent");
    expect(fake.ari.requests).toHaveLength(2);
    expect(await shipRow(ship.id)).toMatchObject({ ariSentAt: at(D5, "11:00"), ariShipId: "AR-7", ariError: null });
    // A decided ship is never sent again.
    await decide(ship.projectId, "approve", { ariId: "AR-7" }, at(D5, "12:00"));
    expect(await admin.resendToAri(ship.id, at(D5, "13:00"))).toBe("skipped");
    expect(fake.ari.requests).toHaveLength(2);
  });

  it("marks a later submission as an update, with what the reviewer asked for, and tells Ari about a Fund claim", async () => {
    on();
    const { p, id, ship } = await shipped();
    await review.deliverDue(at(D4, "10:05"));
    await decide(id, "needs_changes", { note: "the demo link is dead", ariId: "AR-1" }, at(D4, "12:00"));
    fake.ari.answer = { status: "accepted", id: "AR-2" };
    expect((await save(p, id, at(D5, "09:00"), { submit: true, shot: null })).ok).toBe(true);
    expect(await review.deliverDue(at(D5, "09:01"))).toBe(1);
    expect(fake.ari.requests[1].body).toMatchObject({ external_id: id, is_update: true, update_message: "changes were asked for: the demo link is dead" });
    expect((await shipRow(ship.id)).ariShipId).toBe("AR-2");
  });
});

describe("what Ari delivers", () => {
  const OUT = "whsec_test-outbound-secret";
  const now = new Date("2026-12-04T20:00:00Z");
  const ts = String(Math.floor(now.getTime() / 1000));
  const sign = (raw: string, id = "dlv-1", stamp = ts) => ({ timestamp: stamp, deliveryId: id, signature: createHmac("sha256", OUT).update(`${stamp}.${id}.${raw}`).digest("hex") });
  const approved = JSON.stringify({
    event: "review.approved",
    decision: "approved",
    id: "AR-4821",
    external_id: "3f2b6c1e-0000-4000-8000-000000000000",
    review: {
      approved_seconds: 5000,
      seconds_breakdown: { hackatime: 0, journals: 0, lapse: 0, program: 5000 },
      note_to_maker: " nice work ",
      audit_note: "checked the repo",
      justification: { deflation_reason: "cut from 2.1h to 1.4h" },
      reviewer: { email: "user1@example.com", slack_id: "U0456EFGH" },
    },
  });

  it("is believed only with a signature over the exact bytes, made with the outbound secret, in the last five minutes", () => {
    expect(wire.verifyFromAri(OUT, sign(approved), approved, now)).toBe(true);
    expect(wire.verifyFromAri(OUT, { ...sign(approved), signature: sign(approved).signature.toUpperCase() }, approved, now)).toBe(true);
    expect(wire.verifyFromAri(OUT, sign(approved), `${approved} `, now)).toBe(false);
    expect(wire.verifyFromAri("whsec_some-other-secret", sign(approved), approved, now)).toBe(false);
    expect(wire.verifyFromAri(OUT, { ...sign(approved), deliveryId: "dlv-2" }, approved, now)).toBe(false);
    expect(wire.verifyFromAri(OUT, { ...sign(approved), signature: null }, approved, now)).toBe(false);
    expect(wire.verifyFromAri(OUT, { ...sign(approved), timestamp: null }, approved, now)).toBe(false);
    // A captured delivery replayed later, signed correctly for its own time.
    expect(wire.verifyFromAri(OUT, sign(approved, "dlv-1", String(Number(ts) - 301)), approved, now)).toBe(false);
    expect(wire.verifyFromAri(OUT, sign(approved, "dlv-1", String(Number(ts) - 299)), approved, now)).toBe(true);
    // The way Lite signs what it sends is not accepted coming back.
    expect(wire.verifyFromAri(OUT, { timestamp: ts, deliveryId: "dlv-1", signature: wire.signForAri(OUT, approved, now)["X-Ari-Signature"] }, approved, now)).toBe(false);
  });

  it("is read into a decision with the note, the internal notes and the program time the reviewer settled on", () => {
    expect(wire.parseFromAri(approved)).toEqual({
      kind: "decision",
      decision: "approve",
      projectId: "3f2b6c1e-0000-4000-8000-000000000000",
      ariId: "AR-4821",
      note: "nice work",
      internalNote: "checked the repo\n\ncut from 2.1h to 1.4h",
      approvedSeconds: 5000,
      reviewer: "user1@example.com",
    });
    const body = (over: Record<string, unknown>) => JSON.stringify({ ...JSON.parse(approved), ...over });
    expect(wire.parseFromAri(body({ event: "review.changes", decision: "changes", review: { note_to_maker: "" } }))).toMatchObject({ kind: "decision", decision: "needs_changes", note: "", approvedSeconds: null });
    expect(wire.parseFromAri(body({ event: "review.rejected", decision: "rejected" }))).toMatchObject({ kind: "decision", decision: "reject" });
    // Without a breakdown the total is the program time: nothing else was sent to be counted.
    expect(wire.parseFromAri(body({ review: { approved_seconds: 4200 } }))).toMatchObject({ approvedSeconds: 4200, reviewer: null });
    expect(wire.parseFromAri(body({ event: "review.requeued", decision: null }))).toEqual({ kind: "flag", flag: "review.requeued", projectId: "3f2b6c1e-0000-4000-8000-000000000000", ariId: "AR-4821" });
    expect(wire.parseFromAri(body({ event: "review.reverted", decision: null }))).toMatchObject({ kind: "flag", flag: "review.reverted" });
    expect(wire.parseFromAri(body({ event: "review.fraud", decision: null, fraud: { verdict: "failed" } }))).toMatchObject({ kind: "flag", flag: "review.fraud:failed" });
    expect(wire.parseFromAri(body({ event: "ship.updated", decision: undefined }))).toEqual({ kind: "ignored", event: "ship.updated" });
    // An event and a decision that disagree are not a decision.
    expect(wire.parseFromAri(body({ event: "review.rejected", decision: "approved" }))).toEqual({ kind: "ignored", event: "review.rejected" });
    expect(wire.parseFromAri("not json")).toBeNull();
    expect(wire.parseFromAri("[]")).toBeNull();
    expect(wire.parseFromAri(JSON.stringify({ decision: "approved" }))).toBeNull();
  });

  it("signs and verifies the same way openssl does", () => {
    // printf '%s' '1765000000.{"external_id":"p1"}' | openssl dgst -sha256 -hmac 'whsec_vector'
    const at1765 = new Date(1765000000 * 1000);
    expect(wire.signForAri("whsec_vector", '{"external_id":"p1"}', at1765)).toEqual({ "X-Ari-Timestamp": "1765000000", "X-Ari-Signature": "aef7af9f68de0c9a74d49556d85c0cac6f79c3dc8591461b1da7276eb52e4fae" });
    // printf '%s' '1765000000.dlv-9.{"event":"review.approved"}' | openssl dgst -sha256 -hmac 'whsec_vector'
    const headers = { timestamp: "1765000000", deliveryId: "dlv-9", signature: "330431e93094f93ac9b87b08211796982066979b4883e1001145efaf5a011eea" };
    expect(wire.verifyFromAri("whsec_vector", headers, '{"event":"review.approved"}', at1765)).toBe(true);
  });

  describe("at the webhook address", () => {
    const post = async (raw: string, headers: Record<string, string> | null) => {
      const { POST } = await import("@/app/lite/api/webhooks/ari/route");
      const res = await POST(new Request("http://lite.localhost:3000/api/webhooks/ari", { method: "POST", body: raw, headers: headers ?? {} }));
      return [res.status, await res.json()];
    };
    const signedNow = (raw: string) => {
      const stamp = String(Math.floor(Date.now() / 1000));
      return { "x-ari-timestamp": stamp, "x-ari-delivery-id": "dlv-1", "x-ari-signature": createHmac("sha256", OUT).update(`${stamp}.dlv-1.${raw}`).digest("hex") };
    };
    const body = (projectId: string, over: Record<string, unknown> = {}) => JSON.stringify({ event: "review.changes", decision: "changes", external_id: projectId, review: { note_to_maker: "add a demo link" }, ...over });
    afterEach(() => {
      delete process.env.LITE_ARI_OUTBOUND_SECRET;
      resetEnvCache();
    });
    const on = () => {
      process.env.LITE_ARI_OUTBOUND_SECRET = OUT;
      resetEnvCache();
    };

    it("is not there until the outbound secret is set", async () => {
      const { id } = await shipped();
      expect(await post(body(id), signedNow(body(id)))).toEqual([404, { error: "not_found" }]);
      expect((await shipRows(id))[0].status).toBe("submitted");
    });

    it("applies a signed decision with no session, and shows the participant Ari's note", async () => {
      const { p, id } = await shipped();
      on();
      jar.clear();
      expect(await post(body(id), signedNow(body(id)))).toEqual([200, { ok: true, status: "needs_changes" }]);
      const view = await ships.projectShips(db(), await state(p, at(D4, "13:00")), id);
      expect(view.form).toMatchObject({ status: "needs_changes", message: "add a demo link" });
      // The same delivery again is acknowledged and changes nothing.
      expect(await post(body(id), signedNow(body(id)))).toEqual([200, { ok: true, ignored: "no_ship" }]);
      expect(await post(body(id, { event: "ship.updated", decision: undefined }), signedNow(body(id, { event: "ship.updated", decision: undefined })))).toEqual([200, { ok: true, ignored: "ignored" }]);
    });

    it("refuses anything unsigned, signed for other bytes or unreadable, and decides nothing", async () => {
      const { id } = await shipped();
      on();
      const approve = body(id, { event: "review.approved", decision: "approved" });
      expect(await post(approve, null)).toEqual([401, { error: "bad_signature" }]);
      expect(await post(approve, signedNow(body(id)))).toEqual([401, { error: "bad_signature" }]);
      expect(await post("not json", signedNow("not json"))).toEqual([400, { error: "invalid_payload" }]);
      expect((await shipRows(id))[0].status).toBe("submitted");
      expect(await ledger(id)).toHaveLength(0);
    });
  });

  it("reads Ari's answers to a send", () => {
    expect(wire.readAriAnswer(202, { status: "accepted", id: "AR-1" })).toEqual({ kind: "accepted", ariId: "AR-1" });
    expect(wire.readAriAnswer(200, { status: "duplicate", id: "AR-1" })).toEqual({ kind: "accepted", ariId: "AR-1" });
    expect(wire.readAriAnswer(409, { error: "already_queued", id: "AR-9" })).toEqual({ kind: "accepted", ariId: "AR-9" });
    expect(wire.readAriAnswer(401, { error: "bad_signature" })).toEqual({ kind: "refused", detail: "401 bad_signature" });
    expect(wire.readAriAnswer(422, { error: "invalid_payload", field: "title" })).toEqual({ kind: "refused", detail: "422 invalid_payload title" });
    expect(wire.readAriAnswer(429, null)).toEqual({ kind: "retry", detail: "429" });
    expect(wire.readAriAnswer(503, null)).toEqual({ kind: "retry", detail: "503" });
  });
});

describe("public pages", () => {
  it("shows nothing until a ship is approved", async () => {
    const { p, ship } = await shipped();
    const [view] = await projects.listProjects(p.id);
    expect(await publicProject(view.slug)).toBeNull();
    expect(await publicProjects()).toEqual([]);
    await decide(ship.projectId, "reject", { note: "no" }, at(D4, "12:00"));
    expect(await publicProject(view.slug)).toBeNull();
  });

  it("shows approved ships and their journals, with a first name only", async () => {
    const { p, id, ship } = await shipped();
    await approve(ship, at(D4, "12:00"));
    const [view] = await projects.listProjects(p.id);
    const page = (await publicProject(view.slug))!;
    expect(page).toMatchObject({ name: "Synth", ownerFirstName: "Name" });
    expect(page.ships).toMatchObject([{ number: 1, description: "PLAINTEXT-LITE-SHIP", journal: [{ day: D3, kind: "business", text: JOURNAL }] }]);
    const text = JSON.stringify(page);
    for (const secret of [p.hcId, "@x.dev", "INTERNAL-REASON", "lapse.hackclub.com", String(2607)]) expect(text).not.toContain(secret);
    expect((await publicProjects()).map((x) => x.slug)).toEqual([view.slug]);

    // A newer ship under review, and its journal, stay private.
    code(p, D4, "12:00", 60);
    await log.addLapseEntry(p, { ...lapse(id, 2), journal: `SECOND-JOURNAL ${JOURNAL}` }, at(D4, "15:00"));
    expect((await save(p, id, at(D5, "09:00"), { submit: true, shot: null, input: content({ description: "UNREVIEWED" }) })).ok).toBe(true);
    const again = JSON.stringify(await publicProject(view.slug));
    expect(again).not.toContain("UNREVIEWED");
    expect(again).not.toContain("SECOND-JOURNAL");
  });

  it("leaves struck entries out", async () => {
    const { p, ship } = await shipped();
    const [entry] = await db().select().from(liteLapseEntries);
    await admin.strikeLapseEntry(entry.id, true);
    await approve(ship, at(D4, "12:00"));
    const [view] = await projects.listProjects(p.id);
    expect((await publicProject(view.slug))!.ships[0].journal).toEqual([]);
  });

  it("disappears the moment the owner hides it, and comes back when shown", async () => {
    const { p, id, ship } = await shipped();
    await approve(ship, at(D4, "12:00"));
    const [view] = await projects.listProjects(p.id);
    expect(await projects.setProjectHidden(p, id, true)).toBe(true);
    expect(await publicProject(view.slug)).toBeNull();
    expect(await publicProjects()).toEqual([]);
    // Hidden projects still earn and ship.
    expect((await state(p, at(D4, "13:00"))).balance).toBe(2607);
    expect(await projects.setProjectHidden(p, id, false)).toBe(true);
    expect((await publicProject(view.slug))?.name).toBe("Synth");
  });
});
