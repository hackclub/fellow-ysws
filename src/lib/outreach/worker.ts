import "server-only";
import { and, asc, eq, gt, inArray, lt, lte, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import { outreachStatus, programBans, slackCampaigns, slackDms, slackPollCursors, users } from "@/db/schema";
import { decrypt } from "@/lib/crypto";
import { env } from "@/lib/env";
import { piiBinding, type UserPii } from "@/lib/auth/session";
import { dmHistory, openDm, postDm, slackConfigured, SlackError, tokenOwner } from "@/lib/slack";
import { AUTOMATED_COPY, renderTemplate } from "./messages";
import { enqueue, skipQueuedFor, suppress, suppressionsOf } from "./queue";

// The outreach sender: runs about once a minute inside the app (see src/instrumentation.ts).
// One tick = check replies for STOP, then send due DMs about one per second.

const LOCK_KEY = "slack-outreach";
const BATCH = 50;
const MAX_ATTEMPTS = 3;
const EXPIRE_MS = 24 * 3600_000;
const STUCK_MS = 10 * 60_000;
const POLL_CHANNELS = 40;
const POLL_WINDOW_MS = 30 * 24 * 3600_000;
const STOP_WORDS = /\b(stop|unsubscribe)\b/i;

export type TickOptions = { sendGapMs?: number; now?: () => Date };
export type TickResult = { ran: boolean; polled: number; stopped: number; processed: number };

let running = false;

/** One sender run. Returns ran=false when another process (or an overlapping tick) holds the lock. */
export async function tick(opts: TickOptions = {}): Promise<TickResult> {
  const idle = { ran: false, polled: 0, stopped: 0, processed: 0 };
  if (running) return idle;
  running = true;
  const client = await pool().connect();
  try {
    const { rows } = await client.query<{ ok: boolean }>("SELECT pg_try_advisory_lock(hashtext($1)) AS ok", [LOCK_KEY]);
    if (!rows[0]?.ok) return idle;
    try {
      await sweepStuck(opts);
      const poll = await pollReplies(opts);
      const processed = await sendDue(opts);
      await setStatus({ lastTickAt: now(opts) });
      return { ran: true, ...poll, processed };
    } finally {
      await client.query("SELECT pg_advisory_unlock(hashtext($1))", [LOCK_KEY]);
    }
  } finally {
    client.release();
    running = false;
  }
}

const now = (opts: TickOptions) => opts.now?.() ?? new Date();

async function setStatus(patch: Partial<typeof outreachStatus.$inferInsert>) {
  await db()
    .insert(outreachStatus)
    .values({ id: 1, ...patch })
    .onConflictDoUpdate({ target: outreachStatus.id, set: patch });
}

/** A row left in `sending` by a crash may already be in Slack: fail it rather than risk a double DM. */
async function sweepStuck(opts: TickOptions) {
  await db()
    .update(slackDms)
    .set({ state: "failed", detail: "interrupted", updatedAt: now(opts) })
    .where(and(eq(slackDms.state, "sending"), lt(slackDms.updatedAt, new Date(now(opts).getTime() - STUCK_MS))));
}

// --- STOP replies ---

async function pollReplies(opts: TickOptions): Promise<{ polled: number; stopped: number }> {
  if (!slackConfigured()) return { polled: 0, stopped: 0 };
  const at = now(opts);
  const cursors = await db()
    .select()
    .from(slackPollCursors)
    .where(gt(slackPollCursors.lastSentAt, new Date(at.getTime() - POLL_WINDOW_MS)))
    .orderBy(sql`${slackPollCursors.lastPolledAt} ASC NULLS FIRST`, asc(slackPollCursors.lastSentAt))
    .limit(POLL_CHANNELS);
  let polled = 0;
  let stopped = 0;
  try {
    const owner = cursors.length ? await tokenOwner() : "";
    for (const c of cursors) {
      // Reply text is only held here, long enough to test it. It is never stored or logged.
      const messages = await dmHistory(c.channelId, c.oldestTs);
      const newest = messages.at(-1)?.ts ?? c.oldestTs;
      const saidStop = messages.some((m) => m.user !== owner && STOP_WORDS.test(m.text));
      await db().transaction(async (tx) => {
        if (saidStop) {
          const [u] = await tx.select({ h: users.hcIdHash }).from(users).where(eq(users.id, c.userId));
          if (u && !(await suppressionsOf(tx, u.h)).has("stop")) {
            await suppress(tx, u.h, "stop");
            await skipQueuedFor(tx, c.userId, "suppressed");
            await enqueue(tx, [{ userId: c.userId, kind: "stop_confirm" }]);
            stopped++;
          }
        }
        await tx
          .update(slackPollCursors)
          .set({ oldestTs: newest, lastPolledAt: at })
          .where(eq(slackPollCursors.channelId, c.channelId));
      });
      polled++;
    }
    await setStatus({ lastPollError: null, lastPollErrorAt: null });
  } catch (e) {
    // Most likely a missing im:history scope. Sending carries on; the funnel page shows the error.
    await setStatus({ lastPollError: e instanceof SlackError ? e.code : "internal", lastPollErrorAt: at });
  }
  return { polled, stopped };
}

// --- Sending ---

type Claimed = typeof slackDms.$inferSelect;

async function claim(opts: TickOptions): Promise<Claimed[]> {
  const due = db()
    .select({ id: slackDms.id })
    .from(slackDms)
    // The database's clock decides what's due (rows default to its now()), unless a test injects one.
    .where(and(eq(slackDms.state, "queued"), lte(slackDms.sendAfter, opts.now ? opts.now() : sql`now()`)))
    .orderBy(asc(slackDms.sendAfter))
    .limit(BATCH)
    .for("update", { skipLocked: true });
  return db()
    .update(slackDms)
    .set({ state: "sending", updatedAt: now(opts) })
    .where(inArray(slackDms.id, due))
    .returning();
}

async function finish(id: string, patch: Partial<typeof slackDms.$inferInsert>, opts: TickOptions) {
  await db()
    .update(slackDms)
    .set({ ...patch, updatedAt: now(opts) })
    .where(and(eq(slackDms.id, id), eq(slackDms.state, "sending")));
}

async function sendDue(opts: TickOptions): Promise<number> {
  const rows = await claim(opts);
  const gap = opts.sendGapMs ?? 1100;
  let sentBefore = false;
  for (const row of rows) {
    const outcome = await prepare(row, opts);
    if (outcome.kind === "skip") {
      await finish(row.id, { state: "skipped", detail: outcome.reason }, opts);
      continue;
    }
    if (sentBefore && gap > 0) await new Promise((r) => setTimeout(r, gap));
    sentBefore = true;
    try {
      const channel = await openDm(outcome.slackId);
      const { ts } = await postDm(channel, outcome.text);
      await db().transaction(async (tx) => {
        await tx
          .update(slackDms)
          .set({ state: "sent", detail: null, channelId: channel, slackTs: ts, attempts: row.attempts + 1, updatedAt: now(opts) })
          .where(eq(slackDms.id, row.id));
        await tx
          .insert(slackPollCursors)
          .values({ channelId: channel, userId: row.userId, oldestTs: ts, lastSentAt: now(opts) })
          .onConflictDoUpdate({ target: slackPollCursors.channelId, set: { lastSentAt: now(opts), userId: row.userId } });
      });
    } catch (e) {
      const code = e instanceof SlackError ? e.code : "internal";
      await setStatus({ lastSendError: code, lastSendErrorAt: now(opts) });
      await retryOrFail(row, code, opts);
    }
  }
  return rows.length;
}

async function retryOrFail(row: Claimed, code: string, opts: TickOptions) {
  const attempts = row.attempts + 1;
  if (attempts >= MAX_ATTEMPTS) {
    await finish(row.id, { state: "failed", detail: code, attempts }, opts);
    return;
  }
  const retryAt = new Date(now(opts).getTime() + 2 ** attempts * 60_000);
  try {
    await finish(row.id, { state: "queued", detail: code, attempts, sendAfter: retryAt }, opts);
  } catch {
    // A newer review update was queued meanwhile (one queued per person): that one will go out instead.
    await finish(row.id, { state: "skipped", detail: "superseded", attempts }, opts);
  }
}

type Prepared = { kind: "skip"; reason: string } | { kind: "send"; slackId: string; text: string };

async function prepare(row: Claimed, opts: TickOptions): Promise<Prepared> {
  const skip = (reason: string): Prepared => ({ kind: "skip", reason });
  // Expiry counts from first queueing, so retries can't stretch a DM past a day late.
  if (now(opts).getTime() - row.createdAt.getTime() > EXPIRE_MS) return skip("expired");
  if (!slackConfigured()) return skip("not_configured");
  const [user] = await db().select().from(users).where(eq(users.id, row.userId));
  if (!user) return skip("no_slack_id");
  const reasons = await suppressionsOf(db(), user.hcIdHash);
  if (row.kind === "stop_confirm" ? !reasons.has("stop") : reasons.size > 0) return skip("suppressed");
  if (row.kind === "campaign") {
    const [ban] = await db().select({ id: programBans.userId }).from(programBans).where(eq(programBans.userId, user.id));
    if (ban) return skip("banned");
  }
  const pii = decrypt<UserPii>(user.piiEnc, piiBinding(user.id));
  if (!pii.slackId) return skip("no_slack_id");
  try {
    if (pii.slackId === (await tokenOwner())) return skip("self");
  } catch {
    // Can't learn the owner right now; the send below will surface the Slack error and retry.
  }
  let template: string;
  if (row.kind === "campaign") {
    const [c] = await db().select({ t: slackCampaigns.template }).from(slackCampaigns).where(eq(slackCampaigns.id, row.campaignId!));
    template = c?.t ?? "";
  } else {
    template = AUTOMATED_COPY[row.kind];
  }
  const text = renderTemplate(template, { name: pii.name, givenName: pii.givenName }, { appUrl: env().APP_URL });
  return { kind: "send", slackId: pii.slackId, text };
}

// --- Read side for the admin page ---

export async function getOutreachStatus() {
  const [row] = await db().select().from(outreachStatus).where(eq(outreachStatus.id, 1));
  return {
    workerOn: env().SLACK_WORKER === "on",
    configured: slackConfigured(),
    lastTickAt: row?.lastTickAt ?? null,
    lastPollError: row?.lastPollError ?? null,
    lastPollErrorAt: row?.lastPollErrorAt ?? null,
    lastSendError: row?.lastSendError ?? null,
    lastSendErrorAt: row?.lastSendErrorAt ?? null,
  };
}
