import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import { liteDays, liteLedger, liteParticipants, liteProjects, liteShips } from "@/db/schema";
import { jar } from "../../../test/cookie-jar";
import { resetDb } from "../../../test/db";
import { makeUser, signInAsAdmin, testAddress } from "../../../test/factories";

process.env.LITE_APP_URL = "http://lite.localhost:3000";

vi.mock("next/headers", async () => (await import("../../../test/cookie-jar")).nextHeadersMock());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const { resetEnvCache } = await import("@/lib/env");
resetEnvCache();
const { createSession } = await import("@/lib/auth/session");
const { joinLite } = await import("./participants");
const { loadState } = await import("./state");
const { getParticipant } = await import("./participants");
const { loadOnboardingFacts, markTourSeen, dismissChecklist } = await import("./onboarding");
const shop = await import("./shop");

beforeEach(async () => {
  await resetDb();
  jar.clear();
});
afterAll(closeDb);

async function participant() {
  const u = await makeUser();
  expect(await joinLite(u, "UTC")).toEqual({ ok: true });
  return u;
}
const row = async (userId: string) => (await db().select().from(liteParticipants).where(eq(liteParticipants.userId, userId)))[0];
const facts = async (userId: string, hackatime = false) => loadOnboardingFacts(userId, await loadState(db(), (await getParticipant(userId))!), hackatime);

async function project(userId: string) {
  const id = randomUUID();
  await db().insert(liteProjects).values({ id, userId, slug: `s-${id}`, nameEnc: "x", descriptionEnc: "x", hackatimeProjectEnc: "x", hackatimeIdEnc: "x", hackatimeKey: id });
  return id;
}
async function ship(projectId: string, status: "draft" | "submitted" | "rejected" | "approved", submitted: boolean) {
  const id = randomUUID();
  await db().insert(liteShips).values({ id, projectId, number: submitted ? 1 : null, status, contentEnc: "x", submittedAt: submitted ? new Date() : null });
  return id;
}

describe("the onboarding flags", () => {
  it("start empty for a new participant", async () => {
    const p = await participant();
    expect(await row(p.id)).toMatchObject({ tourSeenAt: null, checklistDismissedAt: null });
  });

  it("are set on the signed-in participant's own row and nobody else's", async () => {
    const [a, b] = [await participant(), await participant()];
    await createSession(a.id);
    const when = new Date("2026-12-01T10:00:00Z");
    expect(await markTourSeen(when)).toBe(true);
    expect((await row(a.id)).tourSeenAt).toEqual(when);
    expect((await row(a.id)).checklistDismissedAt).toBeNull();
    expect(await row(b.id)).toMatchObject({ tourSeenAt: null, checklistDismissedAt: null });

    expect(await dismissChecklist(when)).toBe(true);
    expect((await row(a.id)).checklistDismissedAt).toEqual(when);
    expect(await row(b.id)).toMatchObject({ tourSeenAt: null, checklistDismissedAt: null });
  });

  it("keep the first time when marked again", async () => {
    const a = await participant();
    await createSession(a.id);
    const first = new Date("2026-12-01T10:00:00Z");
    await markTourSeen(first);
    await markTourSeen(new Date("2026-12-09T10:00:00Z"));
    expect((await row(a.id)).tourSeenAt).toEqual(first);
  });

  it("record nothing when signed out, or signed in without having joined", async () => {
    const a = await participant();
    expect(await markTourSeen()).toBe(false);
    expect(await dismissChecklist()).toBe(false);
    const outsider = await makeUser();
    await createSession(outsider.id);
    expect(await markTourSeen()).toBe(false);
    expect(await dismissChecklist()).toBe(false);
    expect(await row(a.id)).toMatchObject({ tourSeenAt: null, checklistDismissedAt: null });
  });
});

describe("the checklist's facts", () => {
  it("are all false for someone who has only joined", async () => {
    const p = await participant();
    expect(await facts(p.id)).toEqual({ hackatimeConnected: false, hasProject: false, hasProductiveDay: false, hasShip: false, hasOrder: false });
  });

  it("pass Hackatime through and see a project", async () => {
    const p = await participant();
    await project(p.id);
    expect(await facts(p.id, true)).toMatchObject({ hackatimeConnected: true, hasProject: true, hasProductiveDay: false, hasShip: false });
  });

  it("count a day only once it has 30 minutes from one source", async () => {
    const p = await participant();
    const projectId = await project(p.id);
    const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await db().insert(liteDays).values({ projectId, day, hackatimeSeconds: 1799 });
    expect((await facts(p.id)).hasProductiveDay).toBe(false);
    await db().update(liteDays).set({ hackatimeSeconds: 1800 });
    expect((await facts(p.id)).hasProductiveDay).toBe(true);
  });

  it("count a ship once it was submitted, even if it was rejected, but not a draft", async () => {
    const p = await participant();
    const projectId = await project(p.id);
    await ship(projectId, "draft", false);
    expect((await facts(p.id)).hasShip).toBe(false);
    await ship(await project(p.id), "rejected", true);
    expect((await facts(p.id)).hasShip).toBe(true);
  });

  it("count an order even after it is refunded, and never someone else's", async () => {
    const [p, other] = [await participant(), await participant()];
    const projectId = await project(p.id);
    const shipId = await ship(projectId, "approved", true);
    await db().insert(liteLedger).values({ userId: p.id, projectId, shipId, day: "2026-11-01", hackatimeSeconds: 3600, lapseSeconds: 0, rate: 5000, multiplier: 100, coins: 5000 });
    const admin = await signInAsAdmin();
    const saved = await shop.saveShopItem({ name: "Sticker pack", description: "", price: "40", stock: "" }, null);
    if (!saved.ok) throw new Error("item not saved");
    const placed = await shop.placeOrder(p, { itemId: saved.id, shownPrice: 4000, address: testAddress, token: "t-1" });
    if (!placed.ok) throw new Error(`not placed: ${placed.reason}`);
    expect((await facts(p.id)).hasOrder).toBe(true);
    expect((await facts(other.id)).hasOrder).toBe(false);

    await createSession(admin.id);
    expect(await shop.refundOrder(placed.orderId)).toEqual({ ok: true });
    expect((await facts(p.id)).hasOrder).toBe(true);
  });
});
