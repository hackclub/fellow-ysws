// Fake Hack Club Auth + Hackatime, served through a stubbed global fetch.
import { vi } from "vitest";

/** `address` is the OIDC claim as Hack Club Auth sends it; leave it out for someone with no address on file. */
export type FakeIdentity = { sub: string; name?: string; email?: string; slack_id?: string; address?: Record<string, string> };

export const fake = {
  identities: new Map<string, FakeIdentity>(), // code -> identity
  tokens: new Map<string, FakeIdentity>(), // access token -> identity
  projects: new Map<string, { name: string; total_seconds: number }[]>(), // sub -> projects
  hackatimeIds: new Map<string, number | null>(), // sub -> Hackatime id (null: /me fails); default 4242
  hackatimeDown: false,
  /** `${sub}|${project}` -> coding spans as [start, end] instants, for Fellows Lite's per-day read. */
  spans: new Map<string, [Date, Date][]>(),
  /** sub -> every heartbeat Hackatime holds for them, as its heartbeats read returns them. */
  heartbeats: new Map<string, { time: number; project: string; type: string; entity: string | null }[]>(),
  /** Set to make only the heartbeats read fail, as if it timed out. */
  heartbeatsDown: false,
  youtubeDown: false,
  /** Records created in the fake Airtable table, in order. */
  airtable: [] as { id: string; fields: Record<string, unknown> }[],
  /** Set to make the next Airtable create fail with this status. */
  airtableFailStatus: null as number | null,
  /** The fake unified table: lowercase emails that have a record. Everyone else is new. */
  unifiedEmails: new Set<string>(),
  /** What the program field holds on a person's record (lowercase email → cell). Only sent when asked for. */
  unifiedPrograms: new Map<string, unknown>(),
  /** Approved projects in the fake unified table: the code URL as typed there → what its program field holds. */
  unifiedRepos: new Map<string, unknown>(),
  /** Set to make every unified lookup fail with this status until cleared. */
  unifiedFailStatus: null as number | null,
  /** Set to make every unified lookup throw, as if the network were down. */
  unifiedDown: false,
  /** Set to make every unified lookup answer 200 with a body that has no `records`. */
  unifiedMalformed: false,
  /** Every request made to the unified table. */
  unifiedCalls: [] as { method: string; formula: string | null; fields: string[]; maxRecords: string | null; pageSize?: string | null }[],
  /** Fake Slack: the token owner, opened conversations and posted messages. */
  slack: {
    ownerId: "UADMIN",
    opened: [] as string[][],
    posts: [] as { channel: string; text: string }[],
    /** Set to make the next chat.postMessage fail with this Slack error code. */
    failNext: null as string | null,
    /** Set to make every chat.postMessage fail with this Slack error code until cleared. */
    failAll: null as string | null,
    /** Set to make every conversations.history fail with this Slack error code (e.g. missing_scope). */
    historyError: null as string | null,
    /** Every message per channel, oldest first: the owner's posts plus scripted replies. */
    history: new Map<string, { user: string; text: string; ts: string }[]>(),
    historyCalls: [] as { channel: string; oldest: string }[],
    seq: 0,
  },
  /** Fake Ari (docs/ari.md): every ship sent to it, and what it answers next. */
  ari: {
    requests: [] as { timestamp: string | null; signature: string | null; raw: string; body: Record<string, unknown> }[],
    status: 202,
    answer: { status: "accepted", id: "AR-1" } as Record<string, unknown>,
    /** Set to make every send throw, as if Ari couldn't be reached. */
    down: false,
  },
  /** Scripts a reply from `user` in a DM channel, as if they typed it in Slack. */
  slackReply(channel: string, user: string, text: string) {
    const ts = `${++this.slack.seq}.0001`;
    const list = this.slack.history.get(channel) ?? [];
    list.push({ user, text, ts });
    this.slack.history.set(channel, list);
    return ts;
  },
  reset() {
    this.slack = {
      ownerId: "UADMIN",
      opened: [],
      posts: [],
      failNext: null,
      failAll: null,
      historyError: null,
      history: new Map(),
      historyCalls: [],
      seq: 0,
    };
    this.ari = { requests: [], status: 202, answer: { status: "accepted", id: "AR-1" }, down: false };
    this.youtubeDown = false;
    this.identities.clear();
    this.tokens.clear();
    this.projects.clear();
    this.hackatimeIds.clear();
    this.hackatimeDown = false;
    this.spans.clear();
    this.heartbeats.clear();
    this.heartbeatsDown = false;
    this.airtable = [];
    this.airtableFailStatus = null;
    this.unifiedEmails.clear();
    this.unifiedPrograms.clear();
    this.unifiedRepos.clear();
    this.unifiedFailStatus = null;
    this.unifiedDown = false;
    this.unifiedMalformed = false;
    this.unifiedCalls = [];
  },
  /** Simulates the user approving at the provider; returns the code the provider would send back. */
  approve(identity: FakeIdentity) {
    const code = `code-${Math.random().toString(36).slice(2)}`;
    this.identities.set(code, identity);
    return code;
  },
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function handle(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const req = new Request(input, init);
  const url = new URL(req.url);
  const auth = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";

  if (url.host === "ari.test") {
    if (fake.ari.down) throw new TypeError("network down");
    const raw = await req.text();
    fake.ari.requests.push({ timestamp: req.headers.get("x-ari-timestamp"), signature: req.headers.get("x-ari-signature"), raw, body: JSON.parse(raw) as Record<string, unknown> });
    return json(fake.ari.answer, fake.ari.status);
  }
  if (url.pathname === "/oauth/token") {
    const form = new URLSearchParams(await req.text());
    const who = fake.identities.get(form.get("code") ?? "");
    if (!who || !form.get("code_verifier")) return json({ error: "invalid_grant" }, 400);
    fake.identities.delete(form.get("code")!);
    const token = `tok-${url.host}-${Math.random().toString(36).slice(2)}`;
    fake.tokens.set(token, who);
    return json({ access_token: token, token_type: "Bearer", expires_in: 3600 });
  }
  if (url.pathname === "/oauth/userinfo") {
    const who = fake.tokens.get(auth);
    return who ? json(who) : json({ error: "invalid_token" }, 401);
  }
  if (url.pathname === "/api/v1/authenticated/projects") {
    if (fake.hackatimeDown) return json({ error: "down" }, 503);
    const who = fake.tokens.get(auth);
    if (!who) return json({ error: "Unauthorized" }, 401);
    return json({ projects: fake.projects.get(who.sub) ?? [] });
  }
  if (url.pathname === "/api/v1/users/my/heartbeats/spans") {
    if (fake.hackatimeDown) return json({ error: "down" }, 503);
    const who = fake.tokens.get(auth);
    if (!who) return json({ error: "Unauthorized" }, 401);
    const from = new Date(url.searchParams.get("start_date") ?? 0).getTime();
    const to = new Date(url.searchParams.get("end_date") ?? Date.now()).getTime();
    // Like Hackatime: only heartbeats inside the range make spans, so spans are clipped to it.
    const spans = (fake.spans.get(`${who.sub}|${url.searchParams.get("project")}`) ?? [])
      .map(([a, b]) => [Math.max(a.getTime(), from), Math.min(b.getTime(), to)])
      .filter(([a, b]) => b > a)
      .map(([a, b]) => ({ start_time: a / 1000, end_time: b / 1000, duration: Math.round((b - a) / 1000) }));
    return json({ spans });
  }
  if (url.pathname === "/api/v1/my/heartbeats") {
    if (fake.hackatimeDown || fake.heartbeatsDown) return json({ error: "down" }, 503);
    const who = fake.tokens.get(auth);
    if (!who) return json({ error: "Unauthorized" }, 401);
    const from = new Date(url.searchParams.get("start_time") ?? 0).getTime() / 1000;
    const to = new Date(url.searchParams.get("end_time") ?? Date.now()).getTime() / 1000;
    const heartbeats = (fake.heartbeats.get(who.sub) ?? []).filter((h) => h.time >= from && h.time <= to).sort((a, b) => a.time - b.time);
    return json({ start_time: url.searchParams.get("start_time"), end_time: url.searchParams.get("end_time"), total_seconds: 0, heartbeats });
  }
  if (url.pathname === "/api/v1/authenticated/me") {
    const who = fake.tokens.get(auth);
    if (!who) return json({ error: "Unauthorized" }, 401);
    const id = fake.hackatimeIds.has(who.sub) ? fake.hackatimeIds.get(who.sub) : 4242;
    return id === null ? json({ error: "boom" }, 500) : json({ id, emails: [], slack_id: who.slack_id ?? null });
  }
  if (url.host === "airtable.test" && url.pathname === "/v0/appUNIFIED/tblUNIFIED") {
    const formula = url.searchParams.get("filterByFormula");
    fake.unifiedCalls.push({
      method: req.method,
      formula,
      fields: url.searchParams.getAll("fields[]"),
      maxRecords: url.searchParams.get("maxRecords"),
      ...(url.searchParams.has("pageSize") ? { pageSize: url.searchParams.get("pageSize") } : {}),
    });
    if (fake.unifiedDown) throw new TypeError("network down");
    if (auth !== "pat-unified") return json({ error: { type: "AUTHENTICATION_REQUIRED" } }, 401);
    if (req.method !== "GET") return json({ error: { type: "INVALID_PERMISSIONS" } }, 403);
    if (fake.unifiedFailStatus) return json({ error: { type: "ERROR" } }, fake.unifiedFailStatus);
    if (fake.unifiedMalformed) return json({ ok: true });
    // The repository lookup: every record whose code URL contains the needle, whatever follows it.
    const find = /^FIND\('((?:[^'\\]|\\.)*)', LOWER\(\{([^{}]+)\}\)\) > 0$/.exec(formula ?? "");
    if (find) {
      const needle = find[1].replace(/\\(.)/g, "$1");
      const asked = url.searchParams.getAll("fields[]");
      const records = [...fake.unifiedRepos]
        .filter(([codeUrl]) => codeUrl.toLowerCase().includes(needle))
        .map(([codeUrl, program], i) => {
          const fields: Record<string, unknown> = { [find[2]]: codeUrl };
          for (const f of asked) if (f !== find[2] && program != null) fields[f] = program;
          return { id: `recUNIFIEDREPO${String(i).padStart(3, "0")}`, fields };
        });
      return json({ records });
    }
    // Like Airtable: a string literal in single quotes, with \' and \\ escaped.
    const m = /^LOWER\(TRIM\(\{([^{}]+)\}\)\) = '((?:[^'\\]|\\.)*)'$/.exec(formula ?? "");
    if (!m) return json({ error: { type: "INVALID_FILTER_BY_FORMULA" } }, 422);
    const email = m[2].replace(/\\(.)/g, "$1");
    const fields: Record<string, unknown> = { [m[1]]: email };
    // Like Airtable: only the fields asked for come back, and an empty cell is left out.
    for (const f of url.searchParams.getAll("fields[]")) {
      if (f !== m[1] && fake.unifiedPrograms.has(email)) fields[f] = fake.unifiedPrograms.get(email);
    }
    return json({ records: fake.unifiedEmails.has(email) ? [{ id: "recUNIFIED0000001", fields }] : [] });
  }
  if (url.host === "airtable.test" && req.method === "POST" && /^\/v0\/[^/]+\/[^/]+$/.test(url.pathname)) {
    if (auth !== "pat-test") return json({ error: { type: "AUTHENTICATION_REQUIRED" } }, 401);
    if (fake.airtableFailStatus) {
      const status = fake.airtableFailStatus;
      fake.airtableFailStatus = null;
      return json({ error: { type: "INVALID_REQUEST", message: "boom" } }, status);
    }
    const body = (await req.json()) as { records: { fields: Record<string, unknown> }[] };
    const created = body.records.map((r) => ({ id: `rec${String(fake.airtable.length + 1).padStart(14, "0")}`, fields: r.fields }));
    for (const r of created) fake.airtable.push(r);
    return json({ records: created.map((r) => ({ id: r.id, createdTime: new Date().toISOString(), fields: r.fields })) });
  }
  if (url.host === "slack.test") {
    if (auth !== "xoxp-test") return json({ ok: false, error: "invalid_auth" });
    const form = new URLSearchParams(await req.text());
    if (url.pathname === "/api/auth.test") return json({ ok: true, user_id: fake.slack.ownerId });
    if (url.pathname === "/api/conversations.open") {
      const ids = (form.get("users") ?? "").split(",").filter(Boolean);
      fake.slack.opened.push(ids);
      return json({ ok: true, channel: { id: ids.length > 1 ? `G-${ids.join("-")}` : `D-${ids[0]}` } });
    }
    if (url.pathname === "/api/chat.postMessage") {
      if (fake.slack.failNext || fake.slack.failAll) {
        const error = fake.slack.failNext ?? fake.slack.failAll;
        fake.slack.failNext = null;
        return json({ ok: false, error });
      }
      const channel = form.get("channel") ?? "";
      const text = form.get("text") ?? "";
      fake.slack.posts.push({ channel, text });
      const ts = `${++fake.slack.seq}.0001`;
      const list = fake.slack.history.get(channel) ?? [];
      list.push({ user: fake.slack.ownerId, text, ts });
      fake.slack.history.set(channel, list);
      return json({ ok: true, ts });
    }
    if (url.pathname === "/api/conversations.history") {
      if (fake.slack.historyError) return json({ ok: false, error: fake.slack.historyError });
      const channel = form.get("channel") ?? "";
      const oldest = form.get("oldest") ?? "0";
      fake.slack.historyCalls.push({ channel, oldest });
      const limit = Number(form.get("limit") ?? "100");
      const offset = Number(form.get("cursor") || "0");
      // Like Slack: newest first, strictly after `oldest`, paged with a cursor.
      const after = (fake.slack.history.get(channel) ?? []).filter((m) => Number(m.ts) > Number(oldest)).reverse();
      const page = after.slice(offset, offset + limit);
      const more = after.length > offset + limit;
      return json({
        ok: true,
        messages: page.map((m) => ({ type: "message", ...m })),
        has_more: more,
        response_metadata: { next_cursor: more ? String(offset + limit) : "" },
      });
    }
    return json({ ok: false, error: "unknown_method" });
  }
  if (url.pathname === "/oembed") {
    if (fake.youtubeDown) throw new TypeError("network down");
    const v = new URL(url.searchParams.get("url") ?? "").searchParams.get("v") ?? "";
    return v.startsWith("private") ? json({}, 401) : json({ title: "pitch" });
  }
  return json({ error: "not found" }, 404);
}

export function installFakeProviders() {
  vi.stubGlobal("fetch", vi.fn(handle));
}
