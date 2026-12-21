import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import { funnelEvents, hackatimeGrants, programBans } from "@/db/schema";
import { resetEnvCache } from "@/lib/env";
import { jar, requestHeaders } from "../../../test/cookie-jar";
import { resetDb } from "../../../test/db";
import { makeUser } from "../../../test/factories";
import { fake, installFakeProviders } from "../../../test/fake-providers";

vi.mock("next/headers", async () => (await import("../../../test/cookie-jar")).nextHeadersMock());
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
process.env.LITE_APP_URL = "http://lite.localhost:3000";
resetEnvCache();

const flows = await import("@/lib/auth/flows");
const lite = await import("@/lib/lite/auth");
const { recordFunnelEvent, recordVisit, hasFunnelEvent } = await import("@/lib/funnel");
const { segmentUserIds } = await import("@/lib/outreach/segments");
const { hasGrant, openGrant, saveGrant } = await import("./grants");
const fundActions = await import("@/app/submissions/actions");
const liteActions = await import("@/app/lite/actions");

const sync = (value: "on" | "off") => {
  process.env.HACKATIME_SYNC = value;
  resetEnvCache();
};

beforeEach(async () => {
  await resetDb();
  jar.clear();
  fake.reset();
  installFakeProviders();
  requestHeaders.set("user-agent", "Mozilla/5.0 (Macintosh) Chrome/140");
  requestHeaders.delete("x-ff-anon");
  sync("off");
});
afterAll(async () => {
  delete process.env.LITE_APP_URL;
  delete process.env.HACKATIME_SYNC;
  resetEnvCache();
  await closeDb();
});

const answer = (url: string, sub: string) => new URLSearchParams({ code: fake.approve({ sub }), state: new URL(url).searchParams.get("state")! });
const liteSignIn = async (sub: string) => lite.finishLiteSignIn(answer(await lite.startLiteSignIn(null), sub));
const liteConnect = async (sub: string) => lite.finishLiteHackatime(answer(await lite.startLiteHackatime(null), sub));
const fundSignIn = async (sub: string) => flows.finishHackClub(answer(await flows.startHackClub("/apply"), sub));
const fundConnect = async (sub: string) => flows.finishHackatime(answer(await flows.startHackatime(), sub));
const events = () => db().select().from(funnelEvents);
const grants = () => db().select().from(hackatimeGrants);

describe("events belong to one program", () => {
  it("records Lite's visit, sign-in and connection as one person, all Lite's", async () => {
    jar.set("ff_anon", "anon-l");
    await recordVisit("lite");
    await recordVisit("lite");
    await liteSignIn("ident!l");
    await liteConnect("ident!l");
    const rows = await events();
    expect(rows.map((r) => [r.program, r.step])).toEqual([
      ["lite", "visit"],
      ["lite", "signed_in"],
      ["lite", "hackatime_connected"],
    ]);
    expect(new Set(rows.map((r) => r.userId)).size).toBe(1);
    expect(rows.every((r) => r.userId && r.dedupeKey!.startsWith("lite:"))).toBe(true);
  });

  it("skips bots on Lite", async () => {
    jar.set("ff_anon", "anon-b");
    requestHeaders.set("user-agent", "Discordbot/2.0");
    await recordVisit("lite");
    expect(await events()).toHaveLength(0);
  });

  it("lets one person sign in to both, and tells the two apart", async () => {
    const u = await makeUser();
    await recordFunnelEvent("signed_in", { program: "lite", userId: u.id, dedupeKey: `signed_in:${u.id}` });
    expect(await hasFunnelEvent("signed_in", u.id)).toBe(false);
    expect(await hasFunnelEvent("signed_in", u.id, "lite")).toBe(true);
    await recordFunnelEvent("signed_in", { userId: u.id, dedupeKey: `signed_in:${u.id}` });
    expect(await hasFunnelEvent("signed_in", u.id)).toBe(true);
    expect(await events()).toHaveLength(2);
  });

  it("never puts a Lite-only person in a Fund outreach group", async () => {
    await liteSignIn("ident!l");
    const range = { from: new Date(Date.now() - 86_400_000), to: new Date(Date.now() + 86_400_000) };
    expect(await segmentUserIds(db(), { segment: "signed_in_not_started" })).toEqual([]);
    expect(await segmentUserIds(db(), { segment: "signed_in_not_started", ...range })).toEqual([]);
    await fundSignIn("ident!f");
    expect(await segmentUserIds(db(), { segment: "signed_in_not_started", ...range })).toHaveLength(1);
  });
});

describe("Hackatime access", () => {
  it("is not kept while the setting is off", async () => {
    await fundSignIn("ident!a");
    expect(await fundConnect("ident!a")).toBe("/apply");
    expect(jar.has("ff_hackatime")).toBe(true);
    expect(await grants()).toHaveLength(0);
  });

  it("is kept encrypted from both sites, one row a person, due straight away", async () => {
    sync("on");
    await fundSignIn("ident!a");
    await fundConnect("ident!a");
    const [first] = await grants();
    const token = openGrant(first)!;
    expect(fake.tokens.get(token)?.sub).toBe("ident!a");
    expect(first.tokenEnc).not.toContain(token);
    expect(first).toMatchObject({ fullRead: true, failures: 0, needsReconnectAt: null });
    expect(first.nextReadAt.getTime()).toBeLessThanOrEqual(Date.now());
    // Bound to its row: the ciphertext is useless on anyone else's.
    expect(openGrant({ userId: (await makeUser()).id, tokenEnc: first.tokenEnc })).toBeNull();

    await liteSignIn("ident!a");
    await liteConnect("ident!a");
    const after = await grants();
    expect(after).toHaveLength(1);
    expect(openGrant(after[0])).not.toBe(token);
  });

  it("doesn't start the history over on a routine reconnect, but does after access was refused", async () => {
    sync("on");
    const u = await makeUser();
    const later = new Date(Date.now() + 3_600_000);
    await saveGrant(u.id, "one");
    await db().update(hackatimeGrants).set({ fullRead: false, nextReadAt: later });
    await saveGrant(u.id, "two");
    expect((await grants())[0]).toMatchObject({ fullRead: false, nextReadAt: later });
    await db().update(hackatimeGrants).set({ tokenEnc: null, needsReconnectAt: new Date() });
    expect(await hasGrant(u.id)).toBe(false);
    await saveGrant(u.id, "three");
    const [row] = await grants();
    expect(row).toMatchObject({ fullRead: true, needsReconnectAt: null });
    expect(row.nextReadAt.getTime()).toBeLessThan(later.getTime());
  });

  it("is never kept for someone banned", async () => {
    sync("on");
    const u = await makeUser();
    await db().insert(programBans).values({ userId: u.id });
    await saveGrant(u.id, "tok");
    expect(await grants()).toHaveLength(0);
  });

  it("survives signing out and is deleted by disconnecting on either site", async () => {
    sync("on");
    await liteSignIn("ident!a");
    await liteConnect("ident!a");
    await lite.liteSignOut();
    expect(await grants()).toHaveLength(1);

    await liteSignIn("ident!a");
    await expect(liteActions.disconnectHackatimeAction()).rejects.toThrow("redirect:/dashboard");
    expect(await grants()).toHaveLength(0);

    await fundSignIn("ident!a");
    await fundConnect("ident!a");
    expect(await grants()).toHaveLength(1);
    await expect(fundActions.disconnectHackatimeAction()).rejects.toThrow("redirect:/submissions");
    expect(await grants()).toHaveLength(0);
    expect(jar.has("ff_hackatime")).toBe(false);
    // Disconnecting undoes nothing in the funnel.
    expect(await db().select().from(funnelEvents).where(and(eq(funnelEvents.step, "hackatime_connected"), eq(funnelEvents.program, "lite")))).toHaveLength(1);
  });
});
