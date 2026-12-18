import { screenshotStore } from "../../../test/fake-screenshots";
import { screenshotFixture, withScreenshot } from "../../../test/screenshot-fixture";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import { aidClaims, applications, funnelEvents, users } from "@/db/schema";
import { hcIdHash } from "@/lib/crypto";
import { suppress, suppressionsOf } from "@/lib/outreach/queue";
import { jar } from "../../../test/cookie-jar";
import { resetDb } from "../../../test/db";
import { aidInput, forceDecision, makeProgram, makeUser, projectInput } from "../../../test/factories";
import { fake, installFakeProviders } from "../../../test/fake-providers";

vi.mock("next/headers", async () => (await import("../../../test/cookie-jar")).nextHeadersMock());
const { deleteApplication, getApplicantState, submitApplication: submitRaw, predecessorsOf } = await import("./service");
const submitApplication = withScreenshot(submitRaw);

const TOKEN = "tok-hackatime";

beforeEach(async () => {
  await resetDb();
  jar.clear();
  fake.reset();
  installFakeProviders();
});
afterAll(closeDb);

async function userWithProjects(projects = [{ name: "big-project", total_seconds: 14 * 3600 + 1800 }]) {
  const u = await makeUser();
  fake.tokens.set(TOKEN, { sub: u.hcId });
  fake.projects.set(u.hcId, projects);
  return u;
}

describe("project submissions", () => {
  it("stores a snapshot of logged hours and credits 2 hours for a solo founder", async () => {
    const u = await userWithProjects();
    const r = await submitApplication(u, projectInput, TOKEN);
    expect(r.ok).toBe(true);
    const state = await getApplicantState(u);
    expect(state.live).toMatchObject({ kind: "project", status: "submitted", hackatimeSecondsSnapshot: 52200, creditedSeconds: 7200 });
    // later Hackatime changes don't touch the snapshot
    fake.projects.set(u.hcId, [{ name: "big-project", total_seconds: 99 * 3600 }]);
    expect((await getApplicantState(u)).live?.hackatimeSecondsSnapshot).toBe(52200);
  });

  it("snapshots the Hackatime account id on the application and the user", async () => {
    const u = await userWithProjects();
    fake.hackatimeIds.set(u.hcId, 8997);
    expect((await submitApplication(u, projectInput, TOKEN)).ok).toBe(true);
    expect((await getApplicantState(u)).live?.hackatimeId).toBe("8997");
    const [user] = await db().select().from(users).where(eq(users.id, u.id));
    expect(user.hackatimeIdEnc).toBeTruthy();
  });

  it("submits without a Hackatime id when Hackatime doesn't return one", async () => {
    const u = await userWithProjects();
    fake.hackatimeIds.set(u.hcId, null);
    expect((await submitApplication(u, projectInput, TOKEN)).ok).toBe(true);
    expect((await getApplicantState(u)).live?.hackatimeId).toBeNull();
  });

  it("rejects projects that aren't the user's or are under 2 hours", async () => {
    const u = await userWithProjects([{ name: "big-project", total_seconds: 7199 }]);
    const r = await submitApplication(u, projectInput, TOKEN);
    expect(r).toEqual({ ok: false, errors: { hackatimeProject: expect.stringMatching(/isn't one of your/) } });
    const r2 = await submitApplication(u, { ...projectInput, hackatimeProject: "someone-elses" }, TOKEN);
    expect(r2.ok).toBe(false);
  });

  it("adds several picked projects together, and keeps each one's time", async () => {
    const u = await userWithProjects([
      { name: "app", total_seconds: 3 * 3600 },
      { name: "api", total_seconds: 2 * 3600 + 600 },
      { name: "other", total_seconds: 40 * 3600 },
    ]);
    const r = await submitApplication(u, { ...projectInput, hackatimeProject: undefined, hackatimeProjects: ["app", "api"] }, TOKEN);
    expect(r.ok).toBe(true);
    const live = (await getApplicantState(u)).live!;
    expect(live).toMatchObject({ hackatimeSecondsSnapshot: 5 * 3600 + 600, creditedSeconds: 7200 });
    expect(live.content).toMatchObject({
      hackatimeProject: "app",
      hackatimeProjects: [{ name: "app", seconds: 3 * 3600 }, { name: "api", seconds: 2 * 3600 + 600 }],
    });
  });

  it("stores one picked project exactly as before, with no list", async () => {
    const u = await userWithProjects();
    expect((await submitApplication(u, { ...projectInput, hackatimeProject: undefined, hackatimeProjects: ["big-project"] }, TOKEN)).ok).toBe(true);
    const content = (await getApplicantState(u)).live!.content;
    expect(content).toMatchObject({ hackatimeProject: "big-project" });
    expect(content).not.toHaveProperty("hackatimeProjects");
  });

  it("refuses when any picked project isn't theirs or is under 2 hours, naming it", async () => {
    const u = await userWithProjects([{ name: "app", total_seconds: 3 * 3600 }, { name: "tiny", total_seconds: 600 }]);
    for (const bad of ["tiny", "someone-elses"]) {
      expect(await submitApplication(u, { ...projectInput, hackatimeProject: undefined, hackatimeProjects: ["app", bad] }, TOKEN)).toEqual({
        ok: false,
        errors: { hackatimeProject: `${bad} isn't one of your hackatime projects with 2+ hours` },
      });
    }
    expect(await db().select().from(applications)).toHaveLength(0);
  });

  it("asks to reconnect when there is no Hackatime token, and reports Hackatime outages", async () => {
    const u = await userWithProjects();
    expect(await submitApplication(u, projectInput, null)).toMatchObject({ ok: false, errors: { hackatimeProject: /reconnect/ } });
    fake.hackatimeDown = true;
    expect(await submitApplication(u, projectInput, TOKEN)).toMatchObject({ ok: false, errors: { hackatimeProject: /unavailable/ } });
    expect(await db().select().from(applications)).toHaveLength(0);
  });

  it("records a submitted funnel event with the kind", async () => {
    const u = await userWithProjects();
    await submitApplication(u, projectInput, TOKEN);
    const [e] = await db().select().from(funnelEvents);
    expect(e).toMatchObject({ step: "submitted", userId: u.id, meta: { kind: "project" } });
  });
});

describe("One live application per user", () => {
  it.each(["submitted", "approved"] as const)("blocks a second submission while %s", async (status) => {
    const u = await userWithProjects();
    const admin = await makeUser();
    const first = await submitApplication(u, projectInput, TOKEN);
    if (status !== "submitted" && first.ok) await forceDecision(first.id, status, admin.id);
    const second = await submitApplication(u, projectInput, TOKEN);
    expect(second).toMatchObject({ ok: false, errors: { form: /already applied/ } });
    expect((await getApplicantState(u)).canSubmit).toBe(false);
  });
});

describe("Reapplying after a cut", () => {
  it("lets a cut applicant apply again, replacing the cut application", async () => {
    const u = await userWithProjects();
    const admin = await makeUser();
    const first = await submitApplication(u, projectInput, TOKEN);
    if (first.ok) await forceDecision(first.id, "rejected_cut", admin.id);
    expect((await getApplicantState(u)).canSubmit).toBe(true);
    const second = await submitApplication(u, projectInput, TOKEN);
    expect(second.ok).toBe(true);
    const live = (await getApplicantState(u)).live!;
    expect(live).toMatchObject({ status: "submitted" });
    expect(live.id).not.toBe(first.ok && first.id);
    expect(await db().select().from(applications)).toHaveLength(2);
  });

  it("hands the cut application back when the reapplication is deleted", async () => {
    const u = await userWithProjects();
    const admin = await makeUser();
    const first = await submitApplication(u, projectInput, TOKEN);
    if (first.ok) await forceDecision(first.id, "rejected_cut", admin.id);
    await submitApplication(u, projectInput, TOKEN);
    expect(await deleteApplication(u)).toEqual({ ok: true });
    expect((await getApplicantState(u)).live).toMatchObject({ status: "rejected_cut" });
  });
});

describe("Pending-only deletion", () => {
  it("deletes a pending application and its content, then allows a new one", async () => {
    const u = await userWithProjects();
    await submitApplication(u, projectInput, TOKEN);
    expect(await deleteApplication(u)).toEqual({ ok: true });
    expect(await db().select().from(applications)).toHaveLength(0);
    expect((await submitApplication(u, projectInput, TOKEN)).ok).toBe(true);
  });

  it.each(["approved", "rejected_cut", "rejected_malformed"] as const)("refuses to delete when %s", async (status) => {
    const u = await userWithProjects();
    const admin = await makeUser();
    const r = await submitApplication(u, projectInput, TOKEN);
    if (r.ok) await forceDecision(r.id, status, admin.id);
    expect(await deleteApplication(u)).toEqual({ ok: false, reason: "decided" });
    expect(await db().select().from(applications)).toHaveLength(1);
  });
});

describe("Slack DM opt-out on delete", () => {
  it("suppresses whoever deletes until they submit again", async () => {
    const u = await userWithProjects();
    const h = hcIdHash(u.hcId);
    await submitApplication(u, projectInput, TOKEN);
    expect(await suppressionsOf(db(), h)).toEqual(new Set());
    await deleteApplication(u);
    expect(await suppressionsOf(db(), h)).toEqual(new Set(["deleted"]));
    expect((await submitApplication(u, projectInput, TOKEN)).ok).toBe(true);
    expect(await suppressionsOf(db(), h)).toEqual(new Set());
  });

  it("leaves partners on the deleted application alone", async () => {
    const p = await makeProgram({ partners: 2, status: "submitted" });
    expect(await deleteApplication(p.founder)).toEqual({ ok: true });
    expect(await suppressionsOf(db(), hcIdHash(p.founder.hcId))).toEqual(new Set(["deleted"]));
    for (const partner of p.partners) expect(await suppressionsOf(db(), hcIdHash(partner.hcId))).toEqual(new Set());
  });

  it("keeps a STOP after resubmitting", async () => {
    const u = await userWithProjects();
    const h = hcIdHash(u.hcId);
    await suppress(db(), h, "stop");
    await submitApplication(u, projectInput, TOKEN);
    await deleteApplication(u);
    await submitApplication(u, projectInput, TOKEN);
    expect(await suppressionsOf(db(), h)).toEqual(new Set(["stop"]));
  });
});

describe("One financial-aid attempt per user", () => {
  it("accepts an aid application without Hackatime and claims the aid attempt", async () => {
    const u = await makeUser();
    expect((await submitApplication(u, aidInput, null)).ok).toBe(true);
    expect(await db().select().from(aidClaims)).toHaveLength(1);
    const live = (await getApplicantState(u)).live!;
    expect(live).toMatchObject({ kind: "aid", hackatimeSecondsSnapshot: null, creditedSeconds: null });
    expect(live.content).toMatchObject({ videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
  });

  it("keeps the aid attempt used after deleting a pending aid application", async () => {
    const u = await userWithProjects();
    await submitApplication(u, aidInput, null);
    await deleteApplication(u);
    expect(await db().select().from(aidClaims)).toHaveLength(1);
    const state = await getApplicantState(u);
    expect(state).toMatchObject({ live: null, canSubmit: true, aidAvailable: false });
    expect(await submitApplication(u, aidInput, null)).toMatchObject({ ok: false, errors: { form: /only be requested once/ } });
    expect((await submitApplication(u, projectInput, TOKEN)).ok).toBe(true);
  });

  it("allows only a project reapplication after an aid application is cut", async () => {
    const u = await userWithProjects();
    const admin = await makeUser();
    const r = await submitApplication(u, aidInput, null);
    if (r.ok) await forceDecision(r.id, "rejected_cut", admin.id);
    expect(await getApplicantState(u)).toMatchObject({ canSubmit: true, aidAvailable: false });
    expect(await submitApplication(u, aidInput, null)).toMatchObject({ ok: false, errors: { form: /only be requested once/ } });
    expect((await submitApplication(u, projectInput, TOKEN)).ok).toBe(true);
  });

  it("lets a 'Needs changes' aid application be resubmitted as aid", async () => {
    const u = await makeUser();
    const admin = await makeUser();
    const r = await submitApplication(u, aidInput, null);
    if (r.ok) await forceDecision(r.id, "rejected_malformed", admin.id);
    expect(await getApplicantState(u)).toMatchObject({ canSubmit: true, aidAvailable: true });
    const again = await submitApplication(u, { ...aidInput, aidReason: "fixed" }, null);
    expect(again.ok).toBe(true);
    expect(await db().select().from(aidClaims)).toHaveLength(1);
  });

  it("rejects private or missing videos and fails closed when YouTube is unreachable", async () => {
    const u = await makeUser();
    const priv = await submitApplication(u, { ...aidInput, videoUrl: "https://youtu.be/privateABCD" }, null);
    expect(priv).toMatchObject({ ok: false, errors: { videoUrl: /unlisted, not private/ } });
    const builder = await userWithProjects();
    const privProject = await submitApplication(builder, { ...projectInput, videoUrl: "https://youtu.be/privateABCD" }, TOKEN);
    expect(privProject).toMatchObject({ ok: false, errors: { videoUrl: /unlisted, not private/ } });
    fake.youtubeDown = true;
    expect(await submitApplication(u, aidInput, null)).toMatchObject({ ok: false, errors: { videoUrl: /couldn't reach youtube/ } });
    expect(await db().select().from(aidClaims)).toHaveLength(0);
  });
});

describe("Resubmission after Needs changes", () => {
  it("replaces the live application and keeps the old one as history", async () => {
    const u = await userWithProjects();
    const admin = await makeUser();
    const first = await submitApplication(u, projectInput, TOKEN);
    if (!first.ok) throw new Error("setup");
    await forceDecision(first.id, "rejected_malformed", admin.id);
    const second = await submitApplication(u, { ...projectInput, description: "v2" }, TOKEN);
    if (!second.ok) throw new Error("resubmit failed");
    const state = await getApplicantState(u);
    expect(state.live).toMatchObject({ id: second.id, status: "submitted" });
    const [old] = await db().select().from(applications).where(eq(applications.id, first.id));
    expect(old.supersededById).toBe(second.id);
    expect((await predecessorsOf(second.id)).map((a) => a.id)).toEqual([first.id]);
  });

  it("deleting a pending resubmission brings back the Needs changes application", async () => {
    const u = await userWithProjects();
    const admin = await makeUser();
    const first = await submitApplication(u, projectInput, TOKEN);
    if (!first.ok) throw new Error("setup");
    await forceDecision(first.id, "rejected_malformed", admin.id);
    await submitApplication(u, projectInput, TOKEN);
    expect(await deleteApplication(u)).toEqual({ ok: true });
    expect((await getApplicantState(u)).live).toMatchObject({ id: first.id, status: "rejected_malformed" });
  });
});

describe("concurrency", () => {
  it("two simultaneous submissions produce exactly one application", async () => {
    const u = await userWithProjects();
    const results = await Promise.allSettled([
      submitApplication(u, projectInput, TOKEN),
      submitApplication(u, projectInput, TOKEN),
    ]);
    const ok = results.filter((r) => r.status === "fulfilled" && r.value.ok);
    expect(ok).toHaveLength(1);
    expect(await db().select().from(applications)).toHaveLength(1);
  });
});

describe("project screenshots", () => {
  beforeEach(() => {
    screenshotStore.putScreenshot.mockClear();
    screenshotStore.deleteScreenshot.mockClear();
  });

  it("rejects a missing file and ignores a client-supplied key", async () => {
    const u = await userWithProjects();
    const forged = { ...projectInput, screenshotKey: "screenshots/forged.webp" };
    expect(await submitRaw(u, forged, TOKEN)).toEqual({
      ok: false, errors: { screenshot: "add a screenshot of your project" },
    });
    expect(screenshotStore.putScreenshot).not.toHaveBeenCalled();
    expect(await db().select().from(applications)).toHaveLength(0);
  });

  it("checks YouTube before uploading and deletes a fresh upload if the team changed", async () => {
    const u = await userWithProjects();
    const badVideo = { ...projectInput, videoUrl: "https://www.youtube.com/watch?v=private1234" };
    expect(await submitApplication(u, badVideo, TOKEN)).toMatchObject({ ok: false, errors: { videoUrl: expect.any(String) } });
    expect(screenshotStore.putScreenshot).not.toHaveBeenCalled();
    expect(await submitApplication(u, projectInput, TOKEN, 14)).toMatchObject({ ok: false, errors: { team: expect.any(String) } });
    const key = await screenshotStore.putScreenshot.mock.results[0].value;
    expect(screenshotStore.deleteScreenshot).toHaveBeenCalledWith(key);
  });

  it("persists, keeps and replaces the screenshot while preserving earlier submissions", async () => {
    const u = await userWithProjects();
    const admin = await makeUser();
    const first = await submitApplication(u, projectInput, TOKEN);
    if (!first.ok) throw new Error(JSON.stringify(first));
    const key = await screenshotStore.putScreenshot.mock.results[0].value;
    expect((await getApplicantState(u)).live?.content).toMatchObject({ screenshotKey: key });
    await forceDecision(first.id, "rejected_malformed", admin.id);

    const kept = await submitRaw(u, projectInput, TOKEN);
    if (!kept.ok) throw new Error(JSON.stringify(kept));
    expect((await getApplicantState(u)).live?.content).toMatchObject({ screenshotKey: key });
    expect(screenshotStore.putScreenshot).toHaveBeenCalledTimes(1);
    await forceDecision(kept.id, "rejected_malformed", admin.id);

    const replaced = await submitRaw(u, projectInput, TOKEN, null, screenshotFixture());
    if (!replaced.ok) throw new Error(JSON.stringify(replaced));
    const replacement = await screenshotStore.putScreenshot.mock.results[1].value;
    expect((await getApplicantState(u)).live?.content).toMatchObject({ screenshotKey: replacement });
    expect(replacement).not.toBe(key);
    expect((await predecessorsOf(replaced.id)).map((a) => a.content)).toEqual([
      expect.objectContaining({ screenshotKey: key }),
      expect.objectContaining({ screenshotKey: key }),
    ]);
    expect(screenshotStore.deleteScreenshot).not.toHaveBeenCalled();
  });

  it("does not store a screenshot for an aid application", async () => {
    const u = await makeUser();
    expect(await submitRaw(u, aidInput, null, null, screenshotFixture())).toMatchObject({ ok: true });
    expect(screenshotStore.putScreenshot).not.toHaveBeenCalled();
  });
});
