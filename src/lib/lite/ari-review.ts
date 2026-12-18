import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, isNotNull, isNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { liteDays, liteLapseEntries, liteLedger, liteProjects, liteShipReviews, liteShips } from "@/db/schema";
import type { ShipContent, ShipStatus } from "@/lib/applications/shared";
import { loadUser } from "@/lib/auth/session";
import { decrypt, encrypt } from "@/lib/crypto";
import type { Tx } from "@/lib/locks";
import { claimsOf } from "@/lib/prototypes/service";
import { screenshotUrl } from "@/lib/screenshots/store";
import { ariIngestBody, ariSending, readAriAnswer, signForAri, type AriDecision, type AriDelivery } from "./ari";
import { liteUrl } from "./config";
import { lockParticipant, reviewBinding, shipBinding } from "./keys";
import { getParticipant, type Participant } from "./participants";
import { fundClaimed, projectView } from "./projects";
import { loadState, type DayPrice, type LiteState } from "./state";

// Ari reviews Lite's ships (docs/ari.md). This file sends a submitted ship there, applies what Ari
// decides, and pays. It is the only place the ledger is written: technical time when Ari approves,
// business time once Ari has approved and a Lite admin has reviewed it.

type ReviewStatus = Exclude<ShipStatus, "draft">;

const uuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const STATUS_FOR: Record<AriDecision, ReviewStatus> = { approve: "approved", needs_changes: "needs_changes", reject: "rejected" };

/** What the participant reads when Ari's reviewer left the note empty. */
export const NO_NOTE: Record<Exclude<AriDecision, "approve">, string> = {
  needs_changes: "the reviewer asked for changes but didn't leave a note. check your links and description, then send it again.",
  reject: "the reviewer rejected this ship and didn't leave a note.",
};

/** The days of a project that a ship covers. */
export const coveredBy = (state: LiteState, projectId: string, shipId: string): DayPrice[] => state.daysOf(projectId).filter((d) => d.shipId === shipId);

/** A day's technical coins after Ari approved `approved` of the `claimed` seconds: one factor for the whole ship, never above 1. */
export function deflated(coins: number, approved: number | null, claimed: number): number {
  if (approved === null || claimed <= 0 || approved >= claimed) return coins;
  return Math.floor((coins * approved) / claimed);
}

// --- Sending ---

const BACKOFF_MINUTES = [1, 5, 15, 60];
const SEND_TIMEOUT_MS = 10_000;

export type SendResult = "sent" | "refused" | "retry" | "skipped";

/**
 * Sends one submitted ship to Ari and records how it went on the ship's own row. Safe to call twice
 * for the same ship: Ari answers a repeat with the id of the ship it already holds.
 */
export async function deliverToAri(shipId: string, now: Date = new Date()): Promise<SendResult> {
  const config = ariSending();
  if (!config || !uuid(shipId)) return "skipped";
  const [row] = await db()
    .select({ ship: liteShips, project: liteProjects })
    .from(liteShips)
    .innerJoin(liteProjects, eq(liteProjects.id, liteShips.projectId))
    .where(and(eq(liteShips.id, shipId), eq(liteShips.status, "submitted")))
    .limit(1);
  if (!row) return "skipped";
  const { ship, project } = row;
  const refuse = async (detail: string): Promise<SendResult> => {
    await db()
      .update(liteShips)
      .set({ ariError: detail, ariNextAttemptAt: null, ariAttempts: ship.ariAttempts + 1 })
      .where(and(eq(liteShips.id, shipId), eq(liteShips.status, "submitted"), isNull(liteShips.ariSentAt)));
    return "refused";
  };

  const participant = await getParticipant(project.userId);
  const owner = await loadUser(project.userId);
  if (!participant || !owner) return refuse("owner not found");
  // Checked at submit; an account can still lose its Slack id before a retry.
  if (!owner.slackId || !owner.email) return refuse("maker has no slack id or email");

  const view = projectView(project);
  const state = await loadState(db(), participant, now);
  const days = coveredBy(state, project.id, ship.id);
  const technicalSeconds = ship.claimedTechnicalSeconds ?? days.reduce((n, d) => n + d.technicalSeconds, 0);
  if (ship.claimedTechnicalSeconds === null) await db().update(liteShips).set({ claimedTechnicalSeconds: technicalSeconds }).where(eq(liteShips.id, shipId));
  const content = decrypt<ShipContent>(ship.contentEnc, shipBinding("content_enc", ship.id));
  const [sentBack] = await db()
    .select()
    .from(liteShipReviews)
    .where(and(eq(liteShipReviews.shipId, ship.id), eq(liteShipReviews.decision, "needs_changes")))
    .orderBy(desc(liteShipReviews.decidedAt))
    .limit(1);
  const base = liteUrl();
  const body = ariIngestBody({
    projectId: project.id,
    projectName: view.name,
    projectUrl: base && !view.hidden ? `${base}/p/${view.slug}` : null,
    number: ship.number ?? 1,
    maker: { name: owner.name ?? "(no name)", email: owner.email, slackId: owner.slackId, hackatimeId: view.hackatimeId || null },
    codeUrl: content.codeUrl,
    playableUrl: content.playableUrl,
    screenshotUrl: screenshotUrl(content.screenshotKey),
    description: content.description,
    technicalSeconds,
    hackatimeProject: view.hackatimeProject,
    hackatimeProjectCount: view.hackatimeProjects.length,
    covers: { from: days[0]?.day ?? null, to: days.at(-1)?.day ?? null },
    fundClaimedSeconds: fundClaimed(await claimsOf(db(), project.userId), view),
    update: (ship.number ?? 1) > 1 || sentBack ? { note: sentBack?.messageEnc ? decrypt<string>(sentBack.messageEnc, reviewBinding("message_enc", sentBack.id)) : null } : null,
  });

  let outcome;
  try {
    const res = await fetch(config.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...signForAri(config.secret, body, now) },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    outcome = readAriAnswer(res.status, await res.json().catch(() => null));
  } catch (e) {
    // Error name only: never the body, the address or the secret.
    outcome = { kind: "retry" as const, detail: e instanceof Error ? e.name : "error" };
  }

  if (outcome.kind === "refused") return refuse(outcome.detail);
  // Only while it is still this submission waiting: a decision or a resubmit may have landed meanwhile.
  const stillWaiting = and(eq(liteShips.id, shipId), eq(liteShips.status, "submitted"), isNull(liteShips.ariSentAt));
  if (outcome.kind === "accepted") {
    await db()
      .update(liteShips)
      .set({ ariSentAt: now, ariShipId: outcome.ariId ?? ship.ariShipId, ariError: null, ariNextAttemptAt: null })
      .where(stillWaiting);
    return "sent";
  }
  const wait = BACKOFF_MINUTES[Math.min(ship.ariAttempts, BACKOFF_MINUTES.length - 1)];
  await db()
    .update(liteShips)
    .set({ ariAttempts: ship.ariAttempts + 1, ariError: outcome.detail, ariNextAttemptAt: new Date(now.getTime() + wait * 60_000) })
    .where(stillWaiting);
  return "retry";
}

/** Sends every submitted ship that Ari doesn't have yet and is due a try. Called after a submit and from the loop in instrumentation.ts. */
export async function deliverDue(now: Date = new Date(), limit = 20): Promise<number> {
  if (!ariSending()) return 0;
  const due = await db()
    .select({ id: liteShips.id })
    .from(liteShips)
    .where(and(eq(liteShips.status, "submitted"), isNull(liteShips.ariSentAt), isNotNull(liteShips.ariNextAttemptAt), lte(liteShips.ariNextAttemptAt, now)))
    .orderBy(asc(liteShips.ariNextAttemptAt))
    .limit(limit);
  let sent = 0;
  // One after another: a burst after an outage shouldn't open twenty connections to Ari at once.
  for (const { id } of due) if ((await deliverToAri(id, now)) === "sent") sent++;
  return sent;
}

// --- Paying ---

/**
 * Pays a ship's business time when both keys have turned: Ari approved the ship, and a Lite admin
 * reviewed its business entries. Called from both places that can turn the second key, inside their
 * transaction and under the participant lock. A ship with no business time left is settled at once.
 */
export async function payBusinessIfDue(tx: Tx, participant: Participant, shipId: string, now: Date): Promise<number> {
  const [ship] = await tx.select().from(liteShips).where(eq(liteShips.id, shipId)).limit(1);
  if (!ship || ship.status !== "approved" || ship.businessPaidAt) return 0;
  const state = await loadState(tx, participant, now);
  const days = coveredBy(state, ship.projectId, shipId).filter((d) => !d.businessPaid && d.businessSeconds > 0);
  if (days.length && !ship.businessReviewedAt) return 0;
  if (days.length) {
    await tx.insert(liteLedger).values(
      days.map((d) => ({
        userId: participant.userId,
        projectId: ship.projectId,
        shipId,
        day: d.day,
        part: "business" as const,
        hackatimeSeconds: 0,
        lapseSeconds: d.businessSeconds,
        rate: d.rate,
        // Priced now: a strike made since Ari's approval can have changed which days are productive.
        multiplier: state.streak.byDay.get(d.day)?.multiplier ?? 100,
        coins: d.businessCoins,
        createdAt: now,
      })),
    );
  }
  await tx.update(liteShips).set({ businessPaidAt: now, updatedAt: now }).where(eq(liteShips.id, shipId));
  return days.reduce((n, d) => n + d.businessCoins, 0);
}

// --- Deciding ---

export type ApplyResult =
  | { applied: true; shipId: string; status: ReviewStatus; coins: number }
  /** Acknowledged and nothing changed: no ship of that project is waiting, or the decision is for an earlier submission. */
  | { applied: false; reason: "no_ship" | "stale" | "flagged" | "ignored" };

/**
 * Applies one delivery from Ari, already verified. A decision decides the project's ship that is
 * under review, once: approving pays the technical time of every covered day in the same
 * transaction as the status change, changes and reject release the days. Anything Ari reports after
 * deciding is recorded on the ship for admins and changes nothing else.
 */
export async function applyAriDelivery(delivery: AriDelivery, now: Date = new Date()): Promise<ApplyResult> {
  if (delivery.kind === "ignored") return { applied: false, reason: "ignored" };
  if (!uuid(delivery.projectId)) return { applied: false, reason: "no_ship" };
  const [project] = await db().select().from(liteProjects).where(eq(liteProjects.id, delivery.projectId)).limit(1);
  const participant = project ? await getParticipant(project.userId) : null;
  if (!project || !participant) return { applied: false, reason: "no_ship" };

  if (delivery.kind === "flag") {
    const [latest] = await db()
      .select({ id: liteShips.id })
      .from(liteShips)
      .where(and(eq(liteShips.projectId, project.id), isNotNull(liteShips.number)))
      .orderBy(desc(liteShips.number))
      .limit(1);
    if (!latest) return { applied: false, reason: "no_ship" };
    await db().update(liteShips).set({ ariFlag: delivery.flag, ariFlagAt: now }).where(eq(liteShips.id, latest.id));
    return { applied: false, reason: "flagged" };
  }

  const { decision } = delivery;
  const status = STATUS_FOR[decision];
  return db().transaction(async (tx): Promise<ApplyResult> => {
    await lockParticipant(tx, participant.userId);
    const [ship] = await tx
      .select()
      .from(liteShips)
      .where(and(eq(liteShips.projectId, project.id), eq(liteShips.status, "submitted")))
      .limit(1);
    if (!ship) return { applied: false, reason: "no_ship" };
    // Ari's id for the submission, when both sides have one, tells a late decision for an earlier submit apart.
    if (ship.ariShipId && delivery.ariId && ship.ariShipId !== delivery.ariId) return { applied: false, reason: "stale" };

    const note = delivery.note || (decision === "approve" ? "" : NO_NOTE[decision]);
    const claimed = ship.claimedTechnicalSeconds;
    let coins = 0;
    let approvedSeconds: number | null = null;
    if (decision === "approve") {
      // Priced now, after any strikes, from the same pure functions the participant sees.
      const state = await loadState(tx, participant, now);
      const days = coveredBy(state, project.id, ship.id).filter((d) => !d.technicalPaid);
      const of = claimed ?? days.reduce((n, d) => n + d.technicalSeconds, 0);
      if (delivery.approvedSeconds !== null && delivery.approvedSeconds < of) approvedSeconds = delivery.approvedSeconds;
      const rows = days.map((d) => ({
        userId: participant.userId,
        projectId: project.id,
        shipId: ship.id,
        day: d.day,
        part: "technical" as const,
        // The seconds the ship claimed, even when fewer were approved: the streak counts these, so a deflation never moves it.
        hackatimeSeconds: d.technicalSeconds,
        lapseSeconds: 0,
        rate: d.rate,
        multiplier: d.multiplier,
        coins: deflated(d.technicalCoins, approvedSeconds, of),
        createdAt: now,
      }));
      if (rows.length) await tx.insert(liteLedger).values(rows);
      coins = rows.reduce((n, r) => n + r.coins, 0);
    } else {
      await tx.update(liteDays).set({ shipId: null }).where(eq(liteDays.shipId, ship.id));
      await tx.update(liteLapseEntries).set({ shipId: null }).where(eq(liteLapseEntries.shipId, ship.id));
    }

    await tx
      .update(liteShips)
      .set({
        status,
        decidedAt: now,
        decidedByUserId: null,
        updatedAt: now,
        messageEnc: note ? encrypt(note, shipBinding("message_enc", ship.id)) : null,
        justificationEnc: delivery.internalNote ? encrypt(delivery.internalNote, shipBinding("justification_enc", ship.id)) : null,
        approvedTechnicalSeconds: approvedSeconds,
        // A decision is proof Ari has the ship, whatever the outbox thought.
        ariSentAt: ship.ariSentAt ?? now,
        ariShipId: delivery.ariId ?? ship.ariShipId,
        ariNextAttemptAt: null,
        ariError: null,
      })
      .where(eq(liteShips.id, ship.id));

    const reviewId = randomUUID();
    await tx.insert(liteShipReviews).values({
      id: reviewId,
      shipId: ship.id,
      decision,
      source: "ari",
      messageEnc: note ? encrypt(note, reviewBinding("message_enc", reviewId)) : null,
      justificationEnc: delivery.internalNote ? encrypt(delivery.internalNote, reviewBinding("justification_enc", reviewId)) : null,
      reviewerEnc: delivery.reviewer ? encrypt(delivery.reviewer, reviewBinding("reviewer_enc", reviewId)) : null,
      decidedByUserId: null,
      decidedAt: now,
    });
    if (decision === "approve") coins += await payBusinessIfDue(tx, participant, ship.id, now);
    return { applied: true, shipId: ship.id, status, coins };
  });
}
