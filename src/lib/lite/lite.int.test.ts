import { screenshotStore } from "../../../test/fake-screenshots";
import { screenshotFixture, withScreenshot } from "../../../test/screenshot-fixture";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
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
const { publicProject, publicProjects } = await import("./public");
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
  const u = await makeUser();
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

const JOURNAL = "talked to three people who run school clubs. none of them would pay, but two asked for a way to export sign-ups, which i hadn't thought of.";
const lapse = (projectId: string, n: number, minutes = "45") => ({
  projectId,
  url: `https://lapse.hackclub.com/timelapse/${n}`,
  minutes,
  journal: JOURNAL,
});

const content = (over: ShipInput = {}): ShipInput => ({
  codeUrl: "https://github.com/orpheus/synth",
  playableUrl: "https://synth.example.com",
  description: "PLAINTEXT-LITE-SHIP",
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
const ledger = (projectId: string) => db().select().from(liteLedger).where(eq(liteLedger.projectId, projectId)).orderBy(liteLedger.day);

/** The standard story: 10 coins an hour, three productive days, submitted on the morning of D4. */
async function shipped() {
  const adminUser = await signInAsAdmin();
  await setRate("10", at(D0, "00:00"));
  const p = await participant();
  const id = await project(p);
  code(p, D1, "09:00", 60);
  code(p, D2, "09:00", 45);
  code(p, D3, "09:00", 20);
  expect((await log.addLapseEntry(p, lapse(id, 1, "30"), at(D3, "12:00"))).ok).toBe(true);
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

  it("never changes a day in a ship under review or a paid day", async () => {
    const { p, id, ship } = await shipped();
    code(p, D1, "15:00", 120);
    await log.syncHackatime(p, p.token, at(D4, "11:00"));
    expect((await state(p, at(D4, "11:00"))).daysOf(id)[0]).toMatchObject({ day: D1, hackatimeSeconds: 3600 });
    expect((await admin.decideLiteShip(ship.id, "approve", "", "real work", at(D4, "12:00"))).ok).toBe(true);
    await log.syncHackatime(p, p.token, at(D4, "13:00"));
    const s = await state(p, at(D4, "13:00"));
    expect(s.daysOf(id)[0]).toMatchObject({ day: D1, hackatimeSeconds: 3600, paid: true });
    expect((await db().select().from(liteDays).where(eq(liteDays.day, D1)))[0].hackatimeSeconds).toBe(3600);
  });
});

describe("Lapse entries", () => {
  it("saves a link, a duration and a journal on today's day, encrypted", async () => {
    const p = await participant();
    const id = await project(p);
    const r = await log.addLapseEntry(p, lapse(id, 1), at(D2, "23:50"));
    expect(r).toMatchObject({ ok: true, day: D2 });
    const [row] = await db().select().from(liteLapseEntries);
    expect(row).toMatchObject({ day: D2, minutes: 45, shipId: null });
    expect(row.journalEnc).not.toContain("school clubs");
    expect(log.lapseView(row)).toMatchObject({ url: "https://lapse.hackclub.com/timelapse/1", journal: JOURNAL, struck: false });
  });

  it("refuses a missing journal, a non-Lapse link and a silly duration", async () => {
    const p = await participant();
    const id = await project(p);
    const now = at(D2, "12:00");
    expect(await log.addLapseEntry(p, { ...lapse(id, 1), journal: "" }, now)).toMatchObject({ ok: false, errors: { journal: expect.any(String) } });
    expect(await log.addLapseEntry(p, { ...lapse(id, 1), journal: "too short" }, now)).toMatchObject({ ok: false, errors: { journal: expect.any(String) } });
    for (const url of ["https://youtube.com/watch?v=1", "http://lapse.hackclub.com/timelapse/1", "https://lapse.hackclub.com.evil.dev/x", "nope"]) {
      expect(await log.addLapseEntry(p, { ...lapse(id, 1), url }, now)).toMatchObject({ ok: false, errors: { url: expect.any(String) } });
    }
    for (const minutes of ["0", "481", "1.5", "-5", "abc"]) {
      expect(await log.addLapseEntry(p, lapse(id, 1, minutes), now)).toMatchObject({ ok: false, errors: { minutes: expect.any(String) } });
    }
    expect(await db().select().from(liteLapseEntries)).toHaveLength(0);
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
    expect(await log.addLapseEntry(a, { ...lapse(ida, 7), url: "https://lapse.hackclub.com/timelapse/7#t=10" }, at(D3, "09:00"))).toMatchObject({ ok: false });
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
    expect((await save(p, id, at(D2, "09:00"), { submit: true })).ok).toBe(true);
    expect(await log.deleteLapseEntry(p, kept.ok ? kept.id : "")).toBe(false);
    expect(await db().select().from(liteLapseEntries)).toHaveLength(1);
  });
});

describe("streak and pending coins", () => {
  it("prices each day at the rate times that day's own multiplier, and shows it as pending", async () => {
    const { p, id, now } = await shipped();
    const s = await state(p, now);
    expect(s.daysOf(id).map((d) => [d.day, d.productive, d.multiplier, d.coins])).toEqual([
      [D1, true, 100, 1000],
      [D2, true, 101, 757],
      // 20 minutes of code alone isn't productive; the 30-minute Lapse entry is.
      [D3, true, 102, 850],
      [D4, false, 100, 166],
    ]);
    expect(s.streak).toMatchObject({ current: 3, todayProductive: false, todayMultiplier: 103 });
    expect(s.todayTotals).toEqual({ hackatimeSeconds: 600, lapseSeconds: 0 });
    expect(s.pendingOf(id)).toBe(1000 + 757 + 850 + 166);
    expect(s.balance).toBe(0);
  });

  it("doesn't add the two sources together to reach 30 minutes", async () => {
    const p = await participant();
    const id = await project(p);
    code(p, D1, "09:00", 20);
    await log.addLapseEntry(p, lapse(id, 1, "20"), at(D1, "12:00"));
    await log.syncHackatime(p, p.token, at(D2, "09:00"));
    const s = await state(p, at(D2, "09:00"));
    expect(s.daysOf(id)[0]).toMatchObject({ productive: false, multiplier: 100, hackatimeSeconds: 1200, lapseSeconds: 1200 });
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
    expect((await admin.decideLiteShip(ship.id, "approve", "", "real work", at(D4, "12:00"))).ok).toBe(true);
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

describe("review", () => {
  it("is for admins only", async () => {
    const { p, ship } = await shipped();
    jar.clear();
    await createSession(p.id);
    await expect(admin.listLiteShips()).rejects.toBeInstanceOf(ForbiddenError);
    await expect(admin.getLiteShip(ship.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(admin.decideLiteShip(ship.id, "approve", "", "mine")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(admin.strikeLapseEntry(ship.id, true)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(admin.participantEarnings(p.id)).rejects.toBeInstanceOf(ForbiddenError);
    jar.clear();
    await expect(admin.listLiteShips()).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lists submitted ships, never drafts, and shows the days being paid", async () => {
    const { p, id, ship } = await shipped();
    await save(p, id, at(D4, "10:30"));
    expect(await admin.listLiteShips("submitted")).toMatchObject([{ id: ship.id, number: 1, projectName: "Synth", seconds: 3600 + 2700 + 3000, coins: 2607 }]);
    expect(await admin.listLiteShips("approved")).toEqual([]);
    const detail = (await admin.getLiteShip(ship.id))!;
    expect(detail.owner.timezone).toBe(LA);
    expect(detail.days.map((d) => [d.day, d.coins, d.entries.length])).toEqual([
      [D1, 1000, 0],
      [D2, 757, 0],
      [D3, 850, 1],
    ]);
    expect(detail.days[2].entries[0]).toMatchObject({ url: "https://lapse.hackclub.com/timelapse/1", minutes: 30, journal: JOURNAL });
    expect(detail.total).toEqual({ seconds: 9300, coins: 2607 });
    expect(detail.fundClaimedSeconds).toBe(0);
  });

  it("pays every covered day when approving, in one step, and never shows the justification", async () => {
    const { p, id, ship, adminUser } = await shipped();
    expect(await admin.decideLiteShip(ship.id, "approve", "", "  ", at(D4, "12:00"))).toMatchObject({ ok: false, errors: { justification: expect.any(String) } });
    expect(await ledger(id)).toHaveLength(0);
    expect(await admin.decideLiteShip(ship.id, "approve", "", "INTERNAL-REASON", at(D4, "12:00"))).toEqual({ ok: true, status: "approved", coins: 2607 });
    expect((await ledger(id)).map((l) => [l.day, l.hackatimeSeconds, l.lapseSeconds, l.rate, l.multiplier, l.coins])).toEqual([
      [D1, 3600, 0, 1000, 100, 1000],
      [D2, 2700, 0, 1000, 101, 757],
      [D3, 1200, 1800, 1000, 102, 850],
    ]);
    const s = await state(p, at(D4, "13:00"));
    expect(s.balance).toBe(2607);
    expect(s.pendingOf(id)).toBe(166);
    const view = await ships.projectShips(db(), s, id);
    expect(view.history[0]).toMatchObject({ status: "approved", days: 3, coins: 2607, message: null });
    expect(JSON.stringify(view)).not.toContain("INTERNAL-REASON");
    const detail = (await admin.getLiteShip(ship.id))!;
    expect(detail.reviews).toMatchObject([{ decision: "approve", justification: "INTERNAL-REASON", by: `Name ${adminUser.hcId}` }]);
    const earnings = (await admin.participantEarnings(p.id))!;
    expect(earnings).toMatchObject({ balance: 2607, user: { id: p.id } });
    expect(earnings.projects[0]).toMatchObject({ pending: 166 });
    expect(earnings.projects[0].paid).toHaveLength(3);
  });

  it("keeps paid days exactly as paid when the rate changes or the streak resets", async () => {
    const { p, id, ship } = await shipped();
    await admin.decideLiteShip(ship.id, "approve", "", "real work", at(D4, "12:00"));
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

  it("can't pay a day twice", async () => {
    const { p, id, ship } = await shipped();
    await admin.decideLiteShip(ship.id, "approve", "", "real work", at(D4, "12:00"));
    await expect(
      db().insert(liteLedger).values({ userId: p.id, projectId: id, shipId: ship.id, day: D1, hackatimeSeconds: 1, lapseSeconds: 0, rate: 1000, multiplier: 100, coins: 1 }),
    ).rejects.toThrow();
    expect(await ledger(id)).toHaveLength(3);
  });

  it("decides a submission once, even when two admins decide together", async () => {
    const { id, ship } = await shipped();
    const results = await Promise.all([
      admin.decideLiteShip(ship.id, "approve", "", "real work", at(D4, "12:00")),
      admin.decideLiteShip(ship.id, "reject", "not this time", "", at(D4, "12:00")),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ errors: { form: expect.stringMatching(/already decided/) } });
    const [row] = await shipRows(id);
    const approved = row.status === "approved";
    expect(await ledger(id)).toHaveLength(approved ? 3 : 0);
    expect((await admin.getLiteShip(ship.id))!.reviews).toHaveLength(1);
  });

  it("sends a ship back with a note, pays nothing, and takes a resubmit under the same number", async () => {
    const { p, id, ship } = await shipped();
    expect(await admin.decideLiteShip(ship.id, "needs_changes", " ", "", at(D4, "12:00"))).toMatchObject({ ok: false, errors: { message: expect.any(String) } });
    expect(await admin.decideLiteShip(ship.id, "needs_changes", "the demo link is dead", "", at(D4, "12:00"))).toMatchObject({ ok: true, status: "needs_changes", coins: 0 });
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
    expect(rows[0]).toMatchObject({ status: "submitted", throughDay: D4, decidedAt: null });
    expect((await admin.getLiteShip(ship.id))!.reviews).toHaveLength(1);
  });

  it("rejects with a message, pays nothing, and frees the days for a later ship", async () => {
    const { p, id, ship } = await shipped();
    expect(await admin.decideLiteShip(ship.id, "reject", "", "", at(D4, "12:00"))).toMatchObject({ ok: false, errors: { message: expect.any(String) } });
    expect((await admin.decideLiteShip(ship.id, "reject", "this is a tutorial copy", "", at(D4, "12:00"))).ok).toBe(true);
    const s = await state(p, at(D4, "13:00"));
    expect(s.balance).toBe(0);
    expect(s.pendingOf(id)).toBe(2607 + 166);
    const view = await ships.projectShips(db(), s, id);
    expect(view.history[0]).toMatchObject({ number: 1, status: "rejected", message: "this is a tutorial copy" });
    expect(view.form).toMatchObject({ number: 2, covers: { days: 3 } });
    // Rejected is final.
    expect((await admin.decideLiteShip(ship.id, "approve", "", "changed my mind", at(D4, "14:00"))).ok).toBe(false);
    expect(await save(p, id, at(D5, "09:00"), { submit: true })).toEqual({ ok: true, status: "submitted", number: 2 });
  });

  it("re-prices the ship when a Lapse entry is struck, and stops striking after the decision", async () => {
    const { p, id, ship } = await shipped();
    const [entry] = await db().select().from(liteLapseEntries);
    expect(await admin.strikeLapseEntry(entry.id, true, at(D4, "11:00"))).toBe(true);
    let detail = (await admin.getLiteShip(ship.id))!;
    // D3 falls back to 20 minutes of code: not productive, 1.00x, and the entry pays nothing.
    expect(detail.days[2]).toMatchObject({ day: D3, productive: false, multiplier: 100, lapseSeconds: 0, coins: 333 });
    expect(detail.days[2].entries[0].struck).toBe(true);
    expect(await admin.strikeLapseEntry(entry.id, false)).toBe(true);
    detail = (await admin.getLiteShip(ship.id))!;
    expect(detail.days[2]).toMatchObject({ productive: true, multiplier: 102, coins: 850 });

    await admin.strikeLapseEntry(entry.id, true, at(D4, "11:30"));
    expect(await admin.decideLiteShip(ship.id, "approve", "", "minus the lapse", at(D4, "12:00"))).toMatchObject({ ok: true, coins: 1000 + 757 + 333 });
    expect(await admin.strikeLapseEntry(entry.id, false)).toBe(false);
    expect((await state(p, at(D4, "13:00"))).balance).toBe(2090);
    expect((await ledger(id))[2]).toMatchObject({ day: D3, lapseSeconds: 0, multiplier: 100, coins: 333 });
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

describe("public pages", () => {
  it("shows nothing until a ship is approved", async () => {
    const { p, ship } = await shipped();
    const [view] = await projects.listProjects(p.id);
    expect(await publicProject(view.slug)).toBeNull();
    expect(await publicProjects()).toEqual([]);
    await admin.decideLiteShip(ship.id, "reject", "no", "", at(D4, "12:00"));
    expect(await publicProject(view.slug)).toBeNull();
  });

  it("shows approved ships and their journals, with a first name only", async () => {
    const { p, id, ship } = await shipped();
    await admin.decideLiteShip(ship.id, "approve", "", "INTERNAL-REASON", at(D4, "12:00"));
    const [view] = await projects.listProjects(p.id);
    const page = (await publicProject(view.slug))!;
    expect(page).toMatchObject({ name: "Synth", ownerFirstName: "Name" });
    expect(page.ships).toMatchObject([{ number: 1, description: "PLAINTEXT-LITE-SHIP", journal: [{ day: D3, minutes: 30, text: JOURNAL }] }]);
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
    await admin.decideLiteShip(ship.id, "approve", "", "ok", at(D4, "12:00"));
    const [view] = await projects.listProjects(p.id);
    expect((await publicProject(view.slug))!.ships[0].journal).toEqual([]);
  });

  it("disappears the moment the owner hides it, and comes back when shown", async () => {
    const { p, id, ship } = await shipped();
    await admin.decideLiteShip(ship.id, "approve", "", "ok", at(D4, "12:00"));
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
