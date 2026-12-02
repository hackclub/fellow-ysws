import "../../../test/fake-screenshots";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import { slackDms } from "@/db/schema";
import { jar } from "../../../test/cookie-jar";
import { resetDb } from "../../../test/db";
import { projectInput } from "../../../test/factories";
import { fake, installFakeProviders } from "../../../test/fake-providers";
import { withScreenshot } from "../../../test/screenshot-fixture";

vi.mock("next/headers", async () => (await import("../../../test/cookie-jar")).nextHeadersMock());
const { startHackClub, finishHackClub } = await import("@/lib/auth/flows");
const { createSession, getCurrentUser } = await import("@/lib/auth/session");
const { submitApplication: submitRaw } = await import("@/lib/applications/service");
const { decide } = await import("@/lib/admin/service");
const { resetSlackCache } = await import("@/lib/slack");
const { tick } = await import("./worker");
const { signInAsAdmin } = await import("../../../test/factories");
const submitApplication = withScreenshot(submitRaw);

const fast = { sendGapMs: 0 };

beforeEach(async () => {
  await resetDb();
  jar.clear();
  fake.reset();
  installFakeProviders();
  resetSlackCache();
});
afterAll(closeDb);

describe("outreach journey", () => {
  it("welcome, neutral review update, STOP, then silence", async () => {
    // 1. First sign-in queues the welcome; the sender delivers it.
    const url = new URL(await startHackClub("/apply"));
    const code = fake.approve({ sub: "ident!ada", name: "Ada Lovelace", slack_id: "UADA" });
    await finishHackClub(new URLSearchParams({ code, state: url.searchParams.get("state")! }));
    const ada = (await getCurrentUser())!;
    await tick(fast);
    expect(fake.slack.posts).toEqual([{ channel: "D-UADA", text: expect.stringMatching(/^hey Ada! I'm super excited/) }]);

    // 2. Submit, get "needs changes": the DM says only that the dashboard changed.
    fake.tokens.set("tok", { sub: "ident!ada" });
    fake.projects.set("ident!ada", [{ name: "big-project", total_seconds: 9000 }]);
    const sub = await submitApplication(ada, projectInput, "tok");
    if (!sub.ok) throw new Error(JSON.stringify(sub.errors));
    const admin = await signInAsAdmin();
    expect(await decide(sub.id, "reject_malformed", "the playable link 404s")).toEqual({ ok: true });
    await tick(fast);
    const update = fake.slack.posts[1].text;
    expect(update).toMatch(/^hey Ada, there's an update on your dashboard: http.*\/submissions$/);
    for (const word of ["needs changes", "rejected", "404", "playable"]) expect(update.toLowerCase()).not.toContain(word);

    // 3. Ada replies STOP: one confirmation, and she's out for good.
    fake.slackReply("D-UADA", "UADA", "STOP TEXTING ME");
    await tick(fast);
    expect(fake.slack.posts.at(-1)?.text).toBe("got it, you won't get any more messages from me here.");

    // 4. A later review still queues a DM, but it ends skipped as suppressed. Resubmitting doesn't lift STOP.
    await createSession(ada.id);
    const again = await submitApplication(ada, projectInput, "tok");
    if (!again.ok) throw new Error("setup");
    await createSession(admin.id);
    expect(await decide(again.id, "approve", "", "solid")).toEqual({ ok: true });
    await tick(fast);
    expect(fake.slack.posts).toHaveLength(3);
    const last = (await db().select().from(slackDms)).filter((d) => d.kind === "review_update" && d.state !== "sent");
    expect(last).toEqual([expect.objectContaining({ state: "skipped", detail: "suppressed" })]);
  });
});
