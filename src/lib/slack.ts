import "server-only";
import { env } from "@/lib/env";

// Slack Web API with a *user* token (xoxp-): posts appear as the token owner, not a bot.
// See docs/slack.md. The token is never logged or put in an error message.

export class SlackError extends Error {
  constructor(public code: string) {
    super(`slack: ${code}`);
    this.name = "SlackError";
  }
}

const TIMEOUT_MS = 5000;

export function slackConfigured(): boolean {
  return !!env().SLACK_USER_TOKEN;
}

async function call<T extends Record<string, unknown>>(method: string, params: Record<string, string>): Promise<T> {
  const token = env().SLACK_USER_TOKEN;
  if (!token) throw new SlackError("not_configured");
  let res: Response;
  try {
    res = await fetch(`${env().SLACK_API_URL}/${method}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/x-www-form-urlencoded; charset=utf-8" },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new SlackError(e instanceof Error && e.name === "TimeoutError" ? "timeout" : "unreachable");
  }
  if (!res.ok) throw new SlackError(`http_${res.status}`);
  const body = (await res.json().catch(() => null)) as ({ ok?: boolean; error?: string } & T) | null;
  if (!body?.ok) throw new SlackError(body?.error ?? "bad_response");
  return body;
}

let owner: { token: string; userId: string } | undefined;

/** The Slack user id that owns the configured token (cached per process and token). */
export async function tokenOwner(): Promise<string> {
  const token = env().SLACK_USER_TOKEN;
  if (owner && owner.token === token) return owner.userId;
  const body = await call<{ user_id?: string }>("auth.test", {});
  if (!body.user_id) throw new SlackError("bad_response");
  owner = { token: token!, userId: body.user_id };
  return body.user_id;
}

/** For tests only. */
export function resetSlackCache() {
  owner = undefined;
}

/**
 * Posts `text` to one conversation with the given people and the token owner:
 * a group DM for several ids, a DM for one. Returns the message timestamp.
 */
export async function postToTeam(slackIds: string[], text: string): Promise<{ ts: string }> {
  if (!slackIds.length) throw new SlackError("no_recipients");
  const opened = await call<{ channel?: { id?: string } }>("conversations.open", { users: slackIds.join(","), return_im: "false" });
  const channel = opened.channel?.id;
  if (!channel) throw new SlackError("bad_response");
  const posted = await call<{ ts?: string }>("chat.postMessage", { channel, text, unfurl_links: "false", unfurl_media: "false" });
  return { ts: posted.ts ?? "" };
}

/** Opens (or finds) the one-to-one DM between the token owner and `slackId`. Returns the channel id. */
export async function openDm(slackId: string): Promise<string> {
  if (!slackId) throw new SlackError("no_recipients");
  const opened = await call<{ channel?: { id?: string } }>("conversations.open", { users: slackId, return_im: "false" });
  const channel = opened.channel?.id;
  if (!channel) throw new SlackError("bad_response");
  return channel;
}

/** Posts plain text to a conversation, with link previews off. Returns the message timestamp. */
export async function postDm(channel: string, text: string): Promise<{ ts: string }> {
  const posted = await call<{ ts?: string }>("chat.postMessage", { channel, text, unfurl_links: "false", unfurl_media: "false" });
  if (!posted.ts) throw new SlackError("bad_response");
  return { ts: posted.ts };
}

export type DmMessage = { user: string; text: string; ts: string };

/**
 * Messages in a conversation strictly after `oldest`, oldest first. Needs the `im:history` user scope.
 * Reads at most `maxPages` pages; callers advance their cursor to the newest ts returned.
 */
export async function dmHistory(channel: string, oldest: string, maxPages = 5): Promise<DmMessage[]> {
  const out: DmMessage[] = [];
  let cursor = "";
  for (let page = 0; page < maxPages; page++) {
    const body = await call<{
      messages?: { user?: string; text?: string; ts?: string; subtype?: string }[];
      response_metadata?: { next_cursor?: string };
    }>("conversations.history", { channel, oldest, inclusive: "false", limit: "200", ...(cursor ? { cursor } : {}) });
    for (const m of body.messages ?? []) {
      if (m.ts && m.user && !m.subtype) out.push({ user: m.user, text: m.text ?? "", ts: m.ts });
    }
    cursor = body.response_metadata?.next_cursor ?? "";
    if (!cursor) break;
  }
  return out.sort((a, b) => Number(a.ts) - Number(b.ts));
}
