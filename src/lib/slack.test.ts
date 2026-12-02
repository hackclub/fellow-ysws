import { beforeEach, describe, expect, it, vi } from "vitest";
import { fake, installFakeProviders } from "../../test/fake-providers";
import { dmHistory, openDm, postDm, postToTeam, resetSlackCache, SlackError, tokenOwner } from "./slack";

beforeEach(() => {
  fake.reset();
  installFakeProviders();
  resetSlackCache();
});

describe("slack client", () => {
  it("learns the token owner once", async () => {
    expect(await tokenOwner()).toBe("UADMIN");
    expect(await tokenOwner()).toBe("UADMIN");
    const calls = vi.mocked(fetch).mock.calls.map(([u]) => String(u));
    expect(calls.filter((u) => u.endsWith("/auth.test"))).toHaveLength(1);
  });

  it("opens a DM for one id and one group DM for several", async () => {
    await postToTeam(["U1"], "hi");
    await postToTeam(["U1", "U2"], "hi all");
    expect(fake.slack.opened).toEqual([["U1"], ["U1", "U2"]]);
    expect(fake.slack.posts.map((p) => p.channel)).toEqual(["D-U1", "G-U1-U2"]);
  });

  it("sends the user token, never in the body or URL", async () => {
    await postToTeam(["U1"], "hi");
    for (const [url, init] of vi.mocked(fetch).mock.calls) {
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer xoxp-test");
      expect(String(url)).not.toContain("xoxp");
      expect(String(init?.body)).not.toContain("xoxp");
    }
  });

  it("turns a Slack error into a SlackError with its code", async () => {
    fake.slack.failNext = "not_in_channel";
    await expect(postToTeam(["U1"], "hi")).rejects.toEqual(new SlackError("not_in_channel"));
  });

  it("refuses an empty recipient list", async () => {
    await expect(postToTeam([], "hi")).rejects.toThrow(SlackError);
  });

  it("opens a one-to-one DM and posts to it without link previews", async () => {
    const channel = await openDm("U1");
    expect(channel).toBe("D-U1");
    expect(fake.slack.opened).toEqual([["U1"]]);
    const { ts } = await postDm(channel, "hey there");
    expect(ts).toBe("1.0001");
    const post = vi.mocked(fetch).mock.calls.find(([u]) => String(u).endsWith("/chat.postMessage"));
    const form = new URLSearchParams(String(post?.[1]?.body));
    expect(form.get("unfurl_links")).toBe("false");
    expect(form.get("unfurl_media")).toBe("false");
    await expect(openDm("")).rejects.toEqual(new SlackError("no_recipients"));
  });

  it("reads DM history after a timestamp, oldest first, across pages", async () => {
    const channel = await openDm("U1");
    const { ts } = await postDm(channel, "hello");
    for (let i = 0; i < 250; i++) fake.slackReply(channel, "U1", `reply ${i}`);
    const messages = await dmHistory(channel, ts);
    expect(messages).toHaveLength(250);
    expect(messages[0]).toMatchObject({ user: "U1", text: "reply 0" });
    expect(messages.at(-1)?.text).toBe("reply 249");
    expect(fake.slack.historyCalls.every((c) => c.oldest === ts)).toBe(true);
  });

  it("reports a missing history scope as its Slack code, without the token", async () => {
    fake.slack.historyError = "missing_scope";
    const err = await dmHistory("D-U1", "0").catch((e: unknown) => e);
    expect(err).toEqual(new SlackError("missing_scope"));
    expect(String((err as Error).message)).not.toContain("xoxp");
  });
});
