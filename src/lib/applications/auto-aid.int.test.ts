import "../../../test/fake-screenshots";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import { aidClaims, applicationMembers, applications, users } from "@/db/schema";
import { hcIdHash } from "@/lib/crypto";
import { jar } from "../../../test/cookie-jar";
import { resetDb } from "../../../test/db";
import { aidInput, forceDecision, makeUser, projectInput, signInAsAdmin } from "../../../test/factories";
import { fake, installFakeProviders } from "../../../test/fake-providers";
import { withScreenshot } from "../../../test/screenshot-fixture";
import type { ApplicationInput } from "./shared";

vi.mock("next/headers", async () => (await import("../../../test/cookie-jar")).nextHeadersMock());
const { getApplicantState, submitApplication: submitRaw } = await import("./service");
const submitApplication = withScreenshot(submitRaw);
const teams = await import("@/lib/teams/service");
const { decide, getApplicationDetail } = await import("@/lib/admin/service");

beforeEach(async () => {
  await resetDb();
  jar.clear();
  fake.reset();
  installFakeProviders();
});
afterAll(closeDb);

/** What the form sends for automatic aid: no reason, only the video acknowledgement. */
const autoInput: ApplicationInput = {
  kind: "aid",
  videoUrl: "https://youtu.be/dQw4w9WgXcQ",
  heardFrom: "a friend",
  ackVideoContents: true,
};

type Person = Awaited<ReturnType<typeof makeUser>>;

/** A person with a stored newcomer result (`null`: never looked up). */
async function person(newcomer: boolean | null): Promise<Person> {
  const u = await makeUser();
  if (newcomer !== null) await db().update(users).set({ newcomer, newcomerCheckedAt: new Date() }).where(eq(users.id, u.id));
  return u;
}

/** A founder's open team with these partners on it. */
async function teamOf(founder: Person, ...partners: Person[]) {
  const formed = await teams.formTeam(founder);
  if (!formed.ok) throw new Error(formed.reason);
  for (const p of partners) {
    const joined = await teams.joinTeam(p, formed.team.inviteToken!);
    if (!joined.ok) throw new Error(joined.reason);
  }
  return (await teams.getMyTeam(founder.id))!.team;
}

const rowOf = async (id: string) => (await db().select().from(applications).where(eq(applications.id, id)))[0];
const flagsOf = async (id: string) =>
  Object.fromEntries(
    (await db().select().from(applicationMembers).where(eq(applicationMembers.applicationId, id))).map((m) => [m.userId, m.newcomer]),
  );
const claims = () => db().select().from(aidClaims);

describe("who gets automatic aid", () => {
  it("a solo founder who is new", async () => {
    const u = await person(true);
    expect(await getApplicantState(u)).toMatchObject({ autoAid: true, newcomer: true, aidAvailable: true });
  });

  it("a returning founder with one new partner", async () => {
    const founder = await person(false);
    const team = await teamOf(founder, await person(false), await person(true));
    expect(team.autoAid).toBe(true);
    expect(await getApplicantState(founder)).toMatchObject({ autoAid: true, newcomer: false });
  });

  it("not a team of returning members", async () => {
    const founder = await person(false);
    const team = await teamOf(founder, await person(false));
    expect(team.autoAid).toBe(false);
    expect(await getApplicantState(founder)).toMatchObject({ autoAid: false, newcomer: false, aidAvailable: true });
  });

  it("not a team nobody has been looked up on", async () => {
    const founder = await person(null);
    const team = await teamOf(founder, await person(null));
    expect(team.autoAid).toBe(false);
    expect(await getApplicantState(founder)).toMatchObject({ autoAid: false, newcomer: false });
  });

  it("stops when the only new member leaves", async () => {
    const founder = await person(false);
    const fresh = await person(true);
    await teamOf(founder, fresh);
    await teams.leaveTeam(fresh);
    expect((await teams.getMyTeam(founder.id))!.team.autoAid).toBe(false);
    expect((await getApplicantState(founder)).autoAid).toBe(false);
  });
});

describe("submitting with automatic aid", () => {
  it("accepts the aid path with no reason, records it as automatic and uses no aid request", async () => {
    const u = await person(true);
    const r = await submitApplication(u, autoInput, null);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(await rowOf(r.id)).toMatchObject({ kind: "aid", aidBasis: "automatic", creditedSeconds: null, hackatimeSecondsSnapshot: null });
    expect(await claims()).toHaveLength(0);
    expect(await flagsOf(r.id)).toEqual({ [u.id]: true });
    const { live } = await getApplicantState(u);
    expect(live).toMatchObject({ aidBasis: "automatic" });
    expect(live!.content).toEqual({
      videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      heardFrom: "a friend",
      acknowledgements: { videoContents: true },
    });
  });

  it("covers the whole team when one partner is new, and records who that was", async () => {
    const founder = await person(false);
    const [old, fresh] = [await person(false), await person(true)];
    const team = await teamOf(founder, old, fresh);
    const r = await submitApplication(founder, autoInput, null, team.version);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(await rowOf(r.id)).toMatchObject({ aidBasis: "automatic", teamId: team.id });
    expect(await flagsOf(r.id)).toEqual({ [founder.id]: false, [old.id]: false, [fresh.id]: true });
    expect(await claims()).toHaveLength(0);
  });

  it("works for a founder who already used their one aid request", async () => {
    const u = await person(true);
    await db().insert(aidClaims).values({ hcIdHash: hcIdHash(u.hcId) });
    expect(await getApplicantState(u)).toMatchObject({ aidAvailable: false, autoAid: true });
    const r = await submitApplication(u, autoInput, null);
    expect(r).toMatchObject({ ok: true });
    expect(await claims()).toHaveLength(1);
  });

  it("is available again after a cut, where self-reported aid is not", async () => {
    const admin = await makeUser();
    const u = await person(true);
    const first = await submitApplication(u, autoInput, null);
    if (!first.ok) throw new Error("setup");
    await forceDecision(first.id, "rejected_cut", admin.id);
    expect(await getApplicantState(u)).toMatchObject({ canSubmit: true, autoAid: true });
    const again = await submitApplication(u, autoInput, null);
    expect(again).toMatchObject({ ok: true });
    if (again.ok) expect(await rowOf(again.id)).toMatchObject({ aidBasis: "automatic" });
  });

  it("lets an eligible team pay with a project instead", async () => {
    const u = await person(true);
    fake.tokens.set("tok", { sub: u.hcId });
    fake.projects.set(u.hcId, [{ name: "big-project", total_seconds: 5 * 3600 }]);
    const r = await submitApplication(u, projectInput, "tok");
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(await rowOf(r.id)).toMatchObject({ kind: "project", aidBasis: null, creditedSeconds: 7200 });
    expect(await flagsOf(r.id)).toEqual({ [u.id]: true });
  });

  it("is decided by the server: an eligible team's aid is automatic whatever the form sent", async () => {
    const u = await person(true);
    const r = await submitApplication(u, aidInput, null);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(await rowOf(r.id)).toMatchObject({ aidBasis: "automatic" });
    expect(await claims()).toHaveLength(0);
  });
});

describe("when the team isn't eligible", () => {
  it("refuses an aid submission with no reason and stores nothing", async () => {
    for (const newcomer of [false, null]) {
      const u = await person(newcomer);
      const r = await submitApplication(u, autoInput, null);
      expect(r).toMatchObject({ ok: false, errors: { aidReason: expect.any(String), ackNewToHackClub: expect.any(String) } });
    }
    expect(await db().select().from(applications)).toHaveLength(0);
    expect(await claims()).toHaveLength(0);
  });

  it("says the team changed when the only new member left after the form loaded", async () => {
    const founder = await person(false);
    const fresh = await person(true);
    const team = await teamOf(founder, fresh);
    await teams.leaveTeam(fresh);
    const r = await submitApplication(founder, autoInput, null, team.version);
    expect(r).toMatchObject({ ok: false, errors: { team: /team changed.*nobody on it is new to hack club/ } });
    expect(await db().select().from(applications)).toHaveLength(0);
    expect(await claims()).toHaveLength(0);
  });

  it("says the same when the founder removed them", async () => {
    const founder = await person(false);
    const fresh = await person(true);
    const team = await teamOf(founder, fresh);
    await teams.kickPartner(founder, fresh.id);
    const r = await submitApplication(founder, autoInput, null, team.version);
    expect(r).toMatchObject({ ok: false, errors: { team: /team changed/ } });
    expect(await db().select().from(applications)).toHaveLength(0);
  });

  it("keeps self-reported aid as it was: a reason, every acknowledgement, one request", async () => {
    const founder = await person(false);
    const team = await teamOf(founder, await person(false));
    const r = await submitApplication(founder, aidInput, null, team.version);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(await rowOf(r.id)).toMatchObject({ kind: "aid", aidBasis: "self_reported" });
    expect(await flagsOf(r.id)).toEqual(Object.fromEntries(team.members.map((m) => [m.userId, false])));
    expect(await claims()).toHaveLength(1);
    expect((await getApplicantState(founder)).live!.content).toMatchObject({
      aidReason: "PLAINTEXT-AID-REASON",
      acknowledgements: { newToHackClub: true, onceOnly: true, videoContents: true },
    });
  });

  it("still allows only one self-reported request", async () => {
    const u = await person(false);
    await db().insert(aidClaims).values({ hcIdHash: hcIdHash(u.hcId) });
    expect(await submitApplication(u, aidInput, null)).toMatchObject({ ok: false, errors: { form: /only be requested once/ } });
  });
});

describe("resubmitting after 'Needs changes'", () => {
  it("decides the basis again from the team at the new submission", async () => {
    const admin = await makeUser();
    const founder = await person(false);
    const fresh = await person(true);
    const team = await teamOf(founder, fresh);
    const first = await submitApplication(founder, autoInput, null, team.version);
    if (!first.ok) throw new Error("setup");
    expect(await rowOf(first.id)).toMatchObject({ aidBasis: "automatic" });

    // "Needs changes" reopens the team; the new partner leaves before the founder resubmits.
    await forceDecision(first.id, "rejected_malformed", admin.id);
    await db().transaction((tx) => teams.onDecision(tx, team.id, "rejected_malformed"));
    await teams.leaveTeam(fresh);
    const reopened = (await teams.getMyTeam(founder.id))!.team;
    expect(reopened.autoAid).toBe(false);

    expect(await submitApplication(founder, autoInput, null, reopened.version)).toMatchObject({
      ok: false,
      errors: { aidReason: expect.any(String) },
    });
    const again = await submitApplication(founder, aidInput, null, reopened.version);
    expect(again).toMatchObject({ ok: true });
    if (!again.ok) return;
    expect(await rowOf(again.id)).toMatchObject({ aidBasis: "self_reported" });
    expect(await claims()).toHaveLength(1);
  });

  it("stays automatic when the team still has someone new", async () => {
    const admin = await makeUser();
    const u = await person(true);
    const first = await submitApplication(u, autoInput, null);
    if (!first.ok) throw new Error("setup");
    await forceDecision(first.id, "rejected_malformed", admin.id);
    const again = await submitApplication(u, { ...autoInput, heardFrom: "fixed" }, null);
    expect(again).toMatchObject({ ok: true });
    if (again.ok) expect(await rowOf(again.id)).toMatchObject({ aidBasis: "automatic" });
    expect(await claims()).toHaveLength(0);
  });
});

describe("reviewing", () => {
  it("shows the reviewer the basis and who was new, on each version", async () => {
    const founder = await person(false);
    const fresh = await person(true);
    const team = await teamOf(founder, await person(false), fresh);
    const r = await submitApplication(founder, autoInput, null, team.version);
    if (!r.ok) throw new Error("setup");
    await signInAsAdmin();
    const d = (await getApplicationDetail(r.id))!;
    expect(d.app).toMatchObject({ kind: "aid", aidBasis: "automatic" });
    expect(d.newcomers[r.id]).toEqual([fresh.id]);
    expect(d.app.content).not.toHaveProperty("aidReason");
  });

  it("records nobody as new on a self-reported aid application", async () => {
    const u = await person(false);
    const r = await submitApplication(u, aidInput, null);
    if (!r.ok) throw new Error("setup");
    await signInAsAdmin();
    const d = (await getApplicationDetail(r.id))!;
    expect(d.app).toMatchObject({ aidBasis: "self_reported" });
    expect(d.newcomers[r.id]).toEqual([]);
  });

  it("decides an automatic-aid application like any other aid application", async () => {
    const u = await person(true);
    const r = await submitApplication(u, autoInput, null);
    if (!r.ok) throw new Error("setup");
    await signInAsAdmin();
    expect(await decide(r.id, "approve", "", "strong pitch")).toEqual({ ok: true });
    expect((await getApplicationDetail(r.id))!.app.status).toBe("interview");
    expect(await decide(r.id, "select", "", "great interview")).toEqual({ ok: true });
    expect((await getApplicationDetail(r.id))!.app).toMatchObject({ status: "approved", aidBasis: "automatic" });
  });
});
