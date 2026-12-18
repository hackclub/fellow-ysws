// Mock Hack Club Auth + Hackatime (+ Airtable, the unified database, R2, Slack, Ari) for end-to-end tests.
// 404s unless isTestMode().
import { randomBytes } from "node:crypto";
import { notFound } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { isTestMode } from "@/lib/test-mode";
import { mockAddressFor } from "@/lib/test-mode-identity";

type Identity = { sub: string; name: string; email: string; slack_id: string; address?: Record<string, string> };
type Project = { name: string; total_seconds: number };
type Recording = { project: string; id: string; range: [string, string] };

const g = globalThis as unknown as {
  __mockOAuth?: {
    codes: Map<string, Identity>;
    tokens: Map<string, Identity>;
    projects: Map<string, Project[]>;
    /** `${sub}|${project}` -> coding spans as [start, end] ISO instants (Fellows Lite's per-day read). */
    spans: Map<string, [string, string][]>;
    /** sub -> Lapse recordings: the Hackatime project each was filed under, its id, and when it ran. */
    lapse: Map<string, Recording[]>;
    down: boolean;
  };
  __mockR2?: Map<string, ArrayBuffer>;
  __mockSlack?: { opened: string[][]; posts: { channel: string; text: string }[] };
  /** Every ship Lite sent to the mock Ari, as received. */
  __mockAri?: Record<string, unknown>[];
};
const state = (g.__mockOAuth ??= { codes: new Map(), tokens: new Map(), projects: new Map(), spans: new Map(), lapse: new Map(), down: false });
const r2 = (g.__mockR2 ??= new Map());
const slack = (g.__mockSlack ??= { opened: [], posts: [] });
const ari = (g.__mockAri ??= []);

/** A stable fake Slack id per Hack Club id. The mock Slack token belongs to the e2e admin. */
const mockSlackId = (sub: string) => `U${mockHackatimeId(sub)}`;
const SLACK_TOKEN_OWNER = "ident!e2e-admin";

const DEFAULT_PROJECTS: Project[] = [
  { name: "big-project", total_seconds: 5 * 3600 + 10 * 60 },
  { name: "almost-there", total_seconds: 2 * 3600 - 60 },
];

/** A stable fake Hackatime id per Hack Club id. */
const mockHackatimeId = (sub: string) => 1000 + ([...sub].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 90000, 7));

const html = (body: string) =>
  new NextResponse(`<!doctype html><meta charset="utf-8"><title>Mock provider</title>${body}`, {
    headers: { "content-type": "text/html" },
  });

type Ctx = { params: Promise<{ provider: string; path: string[] }> };

/**
 * `<bucket>/screenshots/<id>`. The S3 client uses virtual-hosted addressing, so uploads arrive as
 * `<bucket>.localhost/.../screenshots/<id>` and the bucket comes from the host; public reads are path-style.
 */
async function r2ObjectPath(ctx: Ctx, req?: NextRequest) {
  const { provider, path } = await ctx.params;
  if (!isTestMode() || provider !== "r2") notFound();
  const hostBucket = req?.headers.get("host")?.match(/^([^.:]+)\.localhost(:\d+)?$/)?.[1];
  const full = path.length === 2 && hostBucket ? [hostBucket, ...path] : path;
  if (full.length !== 3 || full[1] !== "screenshots") notFound();
  return full.join("/");
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const route = await r2ObjectPath(ctx, req);
  r2.set(route, await req.arrayBuffer());
  return new NextResponse(null, { status: 200 });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  r2.delete(await r2ObjectPath(ctx, req));
  return new NextResponse(null, { status: 204 });
}

export async function GET(req: NextRequest, ctx: Ctx) {
  if (!isTestMode()) notFound();
  const { provider, path } = await ctx.params;
  const route = path.join("/");
  const q = req.nextUrl.searchParams;

  if (provider === "r2") {
    const bytes = r2.get(await r2ObjectPath(ctx));
    if (!bytes) notFound();
    return new NextResponse(bytes, {
      headers: { "content-type": "image/webp", "x-content-type-options": "nosniff" },
    });
  }
  if (route === "oauth/authorize") {
    const back = new URL(q.get("redirect_uri")!);
    const deny = new URL(back);
    deny.searchParams.set("error", "access_denied");
    deny.searchParams.set("state", q.get("state") ?? "");
    return html(`<h1>Mock ${provider}</h1>
      <form method="post" action="/test-oauth/${provider}/oauth/approve">
        <input type="hidden" name="redirect_uri" value="${back}">
        <input type="hidden" name="state" value="${q.get("state") ?? ""}">
        <label>Hack Club id <input name="sub" value="ident!e2e-user"></label>
        <button>Approve</button>
      </form>
      <a href="${deny}">Deny</a>`);
  }
  if (route === "oembed") {
    // Mock YouTube oEmbed: video ids starting with "private" are not found.
    const v = new URL(q.get("url") ?? "http://x").searchParams.get("v") ?? "";
    return v.startsWith("private") ? NextResponse.json({}, { status: 401 }) : NextResponse.json({ title: "pitch" });
  }
  // Mock unified database: everyone has a record except Hack Club ids starting "ident!new", whose
  // emails start "identnew". So only tests that sign in as such an id see automatic financial aid.
  // Records name the program "Summer of Making", except for ids starting "ident!noprog".
  if (provider === "airtable" && route === "v0/appUNIFIED/tblUNIFIED") {
    if (req.headers.get("authorization") !== "Bearer pat-unified-e2e") {
      return NextResponse.json({ error: { type: "AUTHENTICATION_REQUIRED" } }, { status: 401 });
    }
    const m = /^LOWER\(TRIM\(\{Email\}\)\) = '((?:[^'\\]|\\.)*)'$/.exec(q.get("filterByFormula") ?? "");
    if (!m) return NextResponse.json({ error: { type: "INVALID_FILTER_BY_FORMULA" } }, { status: 422 });
    const email = m[1].replace(/\\(.)/g, "$1");
    return NextResponse.json({
      records: email.startsWith("identnew")
        ? []
        : [{ id: "recUNIFIEDe2e0001", createdTime: new Date().toISOString(), fields: { Email: email, ...(q.getAll("fields[]").includes("Program") && !email.startsWith("identnoprog") ? { Program: "Summer of Making" } : {}) } }],
    });
  }
  const who = state.tokens.get(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  if (route === "oauth/userinfo") {
    return who ? NextResponse.json(who) : NextResponse.json({ error: "invalid_token" }, { status: 401 });
  }
  if (route === "api/v1/authenticated/me") {
    if (!who) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.json({ id: mockHackatimeId(who.sub), emails: [who.email], slack_id: who.slack_id });
  }
  if (route === "api/v1/users/my/heartbeats/spans") {
    if (state.down) return NextResponse.json({ error: "down" }, { status: 503 });
    if (!who) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const from = new Date(q.get("start_date") ?? 0).getTime();
    const to = new Date(q.get("end_date") ?? Date.now()).getTime();
    const stored: [string, string][] = state.spans.get(`${who.sub}|${q.get("project")}`) ?? [];
    const spans = stored
      .map(([a, b]): [number, number] => [Math.max(new Date(a).getTime(), from), Math.min(new Date(b).getTime(), to)])
      .filter(([a, b]) => b > a)
      .map(([a, b]) => ({ start_time: a / 1000, end_time: b / 1000, duration: Math.round((b - a) / 1000) }));
    return NextResponse.json({ spans });
  }
  // Every heartbeat in a range. Only Lapse's are kept here: one a minute for each recording, as Lapse sends them when a recording is published.
  if (route === "api/v1/my/heartbeats") {
    if (state.down) return NextResponse.json({ error: "down" }, { status: 503 });
    if (!who) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const from = new Date(q.get("start_time") ?? 0).getTime();
    const to = new Date(q.get("end_time") ?? Date.now()).getTime();
    const heartbeats = (state.lapse.get(who.sub) ?? []).flatMap((r: Recording) => {
      const beats: Record<string, string | number>[] = [];
      for (let t = new Date(r.range[0]).getTime(); t <= new Date(r.range[1]).getTime(); t += 60_000) {
        if (t >= from && t <= to) beats.push({ time: t / 1000, project: r.project, type: "timelapse", category: "timelapsing", language: "Lapse", entity: `recording (${r.id})` });
      }
      return beats;
    });
    return NextResponse.json({ start_time: q.get("start_time"), end_time: q.get("end_time"), total_seconds: 0, heartbeats });
  }
  if (route === "api/v1/authenticated/projects") {
    if (state.down) return NextResponse.json({ error: "down" }, { status: 503 });
    if (!who) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.json({ projects: state.projects.get(who.sub) ?? DEFAULT_PROJECTS });
  }
  notFound();
}

export async function POST(req: NextRequest, ctx: Ctx) {
  if (!isTestMode()) notFound();
  const { provider, path } = await ctx.params;
  const route = path.join("/");

  // Mock Airtable: create records in the YSWS table.
  if (provider === "airtable" && path[0] === "v0" && path.length === 3) {
    const body = (await req.json()) as { records: { fields: Record<string, unknown> }[] };
    const records = body.records.map((r) => ({
      id: `rec${randomBytes(7).toString("hex")}`,
      createdTime: new Date().toISOString(),
      fields: r.fields,
    }));
    return NextResponse.json({ records });
  }
  // Ari's ingest endpoint (docs/ari.md): takes any signed ship and gives it an id.
  if (provider === "ari" && route === "api/ingest/e2e") {
    if (!req.headers.get("x-ari-signature") || !req.headers.get("x-ari-timestamp")) return NextResponse.json({ error: "bad_signature" }, { status: 401 });
    ari.push((await req.json()) as Record<string, unknown>);
    return NextResponse.json({ status: "accepted", id: `AR-E2E-${ari.length}` }, { status: 202 });
  }

  const form = new URLSearchParams(await req.text());

  // Mock Slack Web API (user token). Records what would have been posted.
  if (provider === "slack") {
    if (req.headers.get("authorization") !== "Bearer xoxp-e2e") return NextResponse.json({ ok: false, error: "invalid_auth" });
    if (route === "api/auth.test") return NextResponse.json({ ok: true, user_id: mockSlackId(SLACK_TOKEN_OWNER) });
    if (route === "api/conversations.open") {
      const users = (form.get("users") ?? "").split(",").filter(Boolean);
      slack.opened.push(users);
      return NextResponse.json({ ok: true, channel: { id: `G${slack.opened.length}` } });
    }
    if (route === "api/chat.postMessage") {
      slack.posts.push({ channel: form.get("channel") ?? "", text: form.get("text") ?? "" });
      return NextResponse.json({ ok: true, ts: `${slack.posts.length}.0001` });
    }
    return NextResponse.json({ ok: false, error: "unknown_method" });
  }

  if (route === "oauth/approve") {
    const sub = form.get("sub") || "ident!e2e-user";
    const code = randomBytes(8).toString("hex");
    state.codes.set(code, { sub, name: `Test ${sub}`, email: `${sub.replace(/\W/g, "")}@example.com`, slack_id: mockSlackId(sub), address: mockAddressFor(sub) });
    const back = new URL(form.get("redirect_uri")!);
    back.searchParams.set("code", code);
    back.searchParams.set("state", form.get("state") ?? "");
    return NextResponse.redirect(back, 303);
  }
  if (route === "oauth/token") {
    const who = state.codes.get(form.get("code") ?? "");
    if (!who) return NextResponse.json({ error: "invalid_grant" }, { status: 400 });
    state.codes.delete(form.get("code")!);
    const token = randomBytes(16).toString("hex");
    state.tokens.set(token, who);
    return NextResponse.json({ access_token: token, token_type: "Bearer", expires_in: 3600 });
  }
  // Test controls: set a user's projects, or take Hackatime down.
  if (route === "control") {
    const body = JSON.parse(form.get("json") ?? "{}") as {
      sub?: string;
      projects?: Project[];
      spans?: { project: string; ranges: [string, string][] };
      lapse?: Recording[];
      down?: boolean;
    };
    if (body.sub && body.projects) state.projects.set(body.sub, body.projects);
    if (body.sub && body.spans) state.spans.set(`${body.sub}|${body.spans.project}`, body.spans.ranges);
    if (body.sub && body.lapse) state.lapse.set(body.sub, body.lapse);
    if (typeof body.down === "boolean") state.down = body.down;
    return NextResponse.json({ ok: true });
  }
  notFound();
}
