import "../../../../test/fake-screenshots";
import { screenshotFixture } from "../../../../test/screenshot-fixture";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import { liteParticipants, liteProjects } from "@/db/schema";
import { jar } from "../../../../test/cookie-jar";
import { resetDb } from "../../../../test/db";
import { makeUser, signInAsAdmin } from "../../../../test/factories";
import { fake, installFakeProviders } from "../../../../test/fake-providers";

process.env.LITE_APP_URL = "http://lite.localhost:3000";

vi.mock("next/headers", async () => (await import("../../../../test/cookie-jar")).nextHeadersMock());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const { resetEnvCache } = await import("@/lib/env");
resetEnvCache();
const { getParticipant, joinLite } = await import("../participants");
const projects = await import("../projects");
const log = await import("../log");
const { setRate } = await import("../rates");
const ships = await import("../ships");
const { applyAriDelivery } = await import("../ari-review");
const { loadState } = await import("../state");
const { startOfDay } = await import("../time");
const { roomCondition } = await import("./condition");
const { earned } = await import("./items");

// The garage's data: which project it shows, the ships in its boxes, and the room worked out from real days.
// See openspec/changes/lite-hq-garage.

const LA = "America/Los_Angeles";
const [D0, D1, D2, D3, D4, D5] = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"];
const at = (day: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(startOfDay(day, LA).getTime() + (h * 60 + m) * 60_000);
};

beforeEach(async () => {
  await resetDb();
  jar.clear();
  fake.reset();
  installFakeProviders();
});
afterAll(closeDb);

let nextHackatimeId = 7000;
/** A decision from Ari on the project's ship under review. */
const decide = (projectId: string, decision: "approve" | "needs_changes", note = "", internalNote = "") =>
  applyAriDelivery({ kind: "decision", decision, projectId, ariId: null, note, internalNote, approvedSeconds: null, reviewer: null });
type Person = { id: string; hcId: string; token: string };

async function participant(projectNames = ["synth", "drums"]): Promise<Person> {
  // With a Slack id: Ari, which reviews ships, needs one.
  const u = await makeUser(undefined, { slackId: `U${nextHackatimeId}` });
  const token = `tok-${u.id}`;
  fake.tokens.set(token, { sub: u.hcId });
  fake.projects.set(u.hcId, projectNames.map((name) => ({ name, total_seconds: 40 * 3600 })));
  fake.hackatimeIds.set(u.hcId, nextHackatimeId++);
  expect(await joinLite(u, LA)).toEqual({ ok: true });
  return { ...u, token };
}

/** A project created at the start of D1, however late the test actually runs. */
async function project(p: Person, hackatimeProject = "synth", name = "Synth") {
  const r = await projects.createProject(p, { name, description: "a keyboard synth", hackatimeProject }, p.token);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  await db().update(liteProjects).set({ createdAt: at(D1, "00:00") }).where(eq(liteProjects.id, r.id));
  return r.id;
}

function code(p: Person, day: string, minutes: number, hackatimeProject = "synth") {
  const key = `${p.hcId}|${hackatimeProject}`;
  const start = at(day, "09:00");
  fake.spans.set(key, [...(fake.spans.get(key) ?? []), [start, new Date(start.getTime() + minutes * 60_000)]]);
}

const state = async (p: Person, now: Date) => loadState(db(), (await getParticipant(p.id))!, now);
const synced = async (p: Person, now: Date) => {
  expect(await log.syncHackatime(p, p.token, now)).toEqual({ ok: true });
  return state(p, now);
};
const stored = async (p: Person) => (await getParticipant(p.id))!.activeProjectId;
const forget = (p: Person) => db().update(liteParticipants).set({ activeProjectId: null }).where(eq(liteParticipants.userId, p.id));
const content = { codeUrl: "https://github.com/orpheus/synth", playableUrl: "https://synth.example.com", description: "GARAGE-SHIP" };
const submit = (p: Person, projectId: string, now: Date) => ships.saveLiteShip(p, projectId, { ...content, ackScreenshot: true }, screenshotFixture(), { submit: true, hackatimeToken: p.token }, now);

describe("the active project", () => {
  it("is the project just created", async () => {
    const p = await participant();
    const a = await project(p);
    expect(await stored(p)).toBe(a);
    const b = await project(p, "drums", "Drums");
    expect(await stored(p)).toBe(b);
    expect(projects.activeProject(await state(p, at(D2, "10:00")))?.id).toBe(b);
  });

  it("is none for someone with no project", async () => {
    const p = await participant();
    expect(projects.activeProject(await state(p, at(D2, "10:00")))).toBeNull();
  });

  it("falls back to the project with the most recent recorded day, then to the newest", async () => {
    const p = await participant();
    const a = await project(p);
    const b = await project(p, "drums", "Drums");
    await forget(p);
    // Nothing recorded anywhere: the newest.
    expect(projects.activeProject(await state(p, at(D2, "10:00")))?.id).toBe(b);
    // A worked on Wednesday, B on Tuesday: A.
    code(p, D2, 40, "drums");
    code(p, D3, 40, "synth");
    expect(projects.activeProject(await synced(p, at(D4, "10:00")))?.id).toBe(a);
  });

  it("is switched by its owner, and remembered", async () => {
    const p = await participant();
    const a = await project(p);
    await project(p, "drums", "Drums");
    expect(await projects.setActiveProject(p, a)).toBe(true);
    expect(await stored(p)).toBe(a);
    expect(projects.activeProject(await state(p, at(D2, "10:00")))?.id).toBe(a);
  });

  it("can't be set to someone else's project, and nobody else's choice changes", async () => {
    const p = await participant();
    const mine = await project(p);
    const other = await participant();
    const theirs = await project(other);
    expect(await projects.setActiveProject(p, theirs)).toBe(false);
    expect(await projects.setActiveProject(p, "not-a-project")).toBe(false);
    expect(await stored(p)).toBe(mine);
    expect(await stored(other)).toBe(theirs);
    // A stored id that isn't theirs is ignored too.
    await db().update(liteParticipants).set({ activeProjectId: theirs }).where(eq(liteParticipants.userId, p.id));
    expect(projects.activeProject(await state(p, at(D2, "10:00")))?.id).toBe(mine);
  });

  it("can be overridden for one request by a link to an owned project, and by no other", async () => {
    const p = await participant();
    const a = await project(p);
    const b = await project(p, "drums", "Drums");
    const other = await participant();
    const theirs = await project(other);
    const s = await state(p, at(D2, "10:00"));
    expect(projects.activeProject(s, a)?.id).toBe(a);
    expect(projects.activeProject(s, theirs)?.id).toBe(b);
    expect(projects.activeProject(s, "nonsense")?.id).toBe(b);
    // Looking is not choosing.
    expect(await stored(p)).toBe(b);
  });

  it("is forgotten when the project is deleted", async () => {
    const p = await participant();
    const a = await project(p);
    const b = await project(p, "drums", "Drums");
    await db().delete(liteProjects).where(eq(liteProjects.id, b));
    expect(await stored(p)).toBeNull();
    expect(projects.activeProject(await state(p, at(D2, "10:00")))?.id).toBe(a);
  });
});

describe("the boxes", () => {
  it("hold every numbered ship of every project, newest first, with the note and never the justification", async () => {
    await signInAsAdmin();
    await setRate("10", at(D0, "00:00"));
    const p = await participant();
    const a = await project(p);
    const b = await project(p, "drums", "Drums");
    code(p, D1, 60, "synth");
    code(p, D1, 45, "drums");
    code(p, D2, 60, "synth");
    expect((await submit(p, a, at(D2, "10:00"))).ok).toBe(true);
    expect((await submit(p, b, at(D2, "11:00"))).ok).toBe(true);
    const first = await ships.participantShips(db(), await state(p, at(D2, "12:00")));
    expect(first.map((s) => [s.projectId, s.number, s.status])).toEqual([[b, 1, "submitted"], [a, 1, "submitted"]]);

    expect((await decide(a, "approve", "", "INTERNAL-ONLY looks real")).applied).toBe(true);
    expect((await decide(b, "needs_changes", "add a demo link")).applied).toBe(true);
    // A draft of the first project is not in the boxes.
    expect((await ships.saveLiteShip(p, a, content, screenshotFixture(), { submit: false, hackatimeToken: null }, at(D3, "09:00"))).ok).toBe(true);

    const boxes = await ships.participantShips(db(), await state(p, at(D3, "10:00")));
    expect(boxes.map((s) => [s.projectId, s.number, s.status, s.message])).toEqual([
      [b, 1, "needs_changes", "add a demo link"],
      [a, 1, "approved", null],
    ]);
    expect(JSON.stringify(boxes)).not.toContain("INTERNAL-ONLY");
    expect(boxes[1]).toMatchObject({ days: 1, coins: 1000 });
  });

  it("are empty for someone who has never shipped", async () => {
    const p = await participant();
    await project(p);
    expect(await ships.participantShips(db(), await state(p, at(D2, "10:00")))).toEqual([]);
  });
});

describe("the room, from real days", () => {
  it("rises a step a day, drops a step for a missed day, and keeps what approved ships earned", async () => {
    await signInAsAdmin();
    await setRate("10", at(D0, "00:00"));
    const p = await participant();
    const a = await project(p);
    code(p, D1, 6 * 60);
    code(p, D2, 6 * 60);
    code(p, D3, 10);
    const s = await synced(p, at(D4, "10:00"));
    // Two productive days, then a 10-minute day: 2, then 1. Today hasn't ended.
    expect(roomCondition(s.streak.byDay, s.today)).toEqual({ level: 1, todayProductive: false, ifProductive: 2, ifMissed: 0 });
    // Nothing is earned until a ship is approved.
    expect(earned(s.ledger)).toMatchObject({ trophies: 0, items: [] });

    expect((await submit(p, a, at(D4, "10:00"))).ok).toBe(true);
    const [ship] = await ships.participantShips(db(), await state(p, at(D4, "10:00")));
    expect(ship.projectId).toBe(a);
    expect((await decide(a, "approve")).applied).toBe(true);
    const paid = await state(p, at(D5, "10:00"));
    // 12 hours 10 minutes paid: the first mark, one trophy.
    expect(earned(paid.ledger)).toMatchObject({ shippedSeconds: 43800, trophies: 1, items: ["workbench"] });
    // D4 had nothing: the room is dark, and the workbench is still there.
    expect(roomCondition(paid.streak.byDay, paid.today).level).toBe(0);
  });
});
