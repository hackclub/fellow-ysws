import "server-only";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { liteLapseEntries, liteProjects, liteShipReviews, liteShips } from "@/db/schema";
import type { ShipContent, ShipStatus } from "@/lib/applications/shared";
import { loadUser } from "@/lib/auth/session";
import { decrypt } from "@/lib/crypto";
import { claimsOf } from "@/lib/prototypes/service";
import { screenshotUrl } from "@/lib/screenshots/store";
import { telescreenUrl } from "@/lib/telescreen";
import type { AriDecision } from "./ari";
import { coveredBy, deliverToAri, payBusinessIfDue, type SendResult } from "./ari-review";
import { assertLiteAdmin } from "./guards";
import { lockParticipant, reviewBinding, shipBinding } from "./keys";
import { lapseView, type LapseView } from "./log";
import { getParticipant, type Participant } from "./participants";
import { fundClaimed, projectView, type ProjectView } from "./projects";
import { loadState, type DayPrice, type LedgerRow, type LiteState } from "./state";

// The Lite admin data layer. Every function asserts admin itself, against the current request's
// session, so the data stays protected even if a page forgets its own guard.
// Nothing here decides a ship or pays its technical time: Ari does (see ari-review.ts). What an
// admin still does is review the business time a ship covers.

export type LiteDecision = AriDecision;
type ReviewStatus = Exclude<ShipStatus, "draft">;
const STATUSES: readonly ReviewStatus[] = ["submitted", "needs_changes", "approved", "rejected"];
export const isReviewStatus = (v: unknown): v is ReviewStatus => STATUSES.includes(v as ReviewStatus);

const uuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const sum = (days: DayPrice[]) => ({
  seconds: days.reduce((n, d) => n + d.seconds, 0),
  coins: days.reduce((n, d) => n + d.coins, 0),
});

export type AdminShipRow = {
  id: string;
  number: number;
  status: ReviewStatus;
  projectName: string;
  ownerName: string;
  submittedAt: Date | null;
  seconds: number;
  coins: number;
  /** Waiting for a decision and Ari doesn't have it: not sent yet, or refused. */
  notSent: boolean;
  /** Covers business time no admin has reviewed yet. */
  businessToReview: boolean;
  /** Ari reported something after deciding: a revert, a requeue or a fraud result. */
  flag: string | null;
};

/** The business coins of a ship's days that aren't paid, and whether an admin still has to look at them. */
const businessOf = (ship: typeof liteShips.$inferSelect, days: DayPrice[]) => {
  const open = (ship.status === "submitted" || ship.status === "approved") && !ship.businessPaidAt;
  const pending = open ? days.filter((d) => !d.businessPaid).reduce((n, d) => n + d.businessCoins, 0) : 0;
  const seconds = open ? days.filter((d) => !d.businessPaid).reduce((n, d) => n + d.businessSeconds, 0) : 0;
  return { pending, toReview: seconds > 0 && !ship.businessReviewedAt };
};

/** Submitted Lite ships, oldest first. Drafts are never listed, and nothing from Fellows Fund is here. */
export async function listLiteShips(status?: ReviewStatus): Promise<AdminShipRow[]> {
  await assertLiteAdmin();
  const rows = await db()
    .select({ ship: liteShips, project: liteProjects })
    .from(liteShips)
    .innerJoin(liteProjects, eq(liteProjects.id, liteShips.projectId))
    .where(and(isNotNull(liteShips.number), status ? eq(liteShips.status, status) : undefined))
    .orderBy(asc(liteShips.submittedAt));
  const states = new Map<string, LiteState | null>();
  const names = new Map<string, string>();
  const out: AdminShipRow[] = [];
  for (const { ship, project } of rows) {
    if (!states.has(project.userId)) {
      const participant = await getParticipant(project.userId);
      states.set(project.userId, participant ? await loadState(db(), participant) : null);
      names.set(project.userId, (await loadUser(project.userId))?.name ?? "(no name)");
    }
    const days = states.get(project.userId)?.daysOf(project.id).filter((d) => d.shipId === ship.id) ?? [];
    out.push({
      id: ship.id,
      number: ship.number!,
      status: ship.status as ReviewStatus,
      projectName: projectView(project).name,
      ownerName: names.get(project.userId)!,
      submittedAt: ship.submittedAt,
      ...sum(days),
      notSent: ship.status === "submitted" && !ship.ariSentAt,
      businessToReview: businessOf(ship, days).toReview,
      flag: ship.ariFlag,
    });
  }
  return out;
}

export type AdminShipDay = DayPrice & { entries: LapseView[] };
export type AdminReview = { decision: LiteDecision; message: string | null; justification: string | null; by: string; source: "admin" | "ari"; at: Date };

export type AdminShipDetail = {
  ship: {
    id: string;
    number: number;
    status: ReviewStatus;
    content: ShipContent;
    screenshotUrl: string | null;
    submittedAt: Date | null;
    throughDay: string | null;
  };
  /** Where the ship stands with Ari, which decides it. */
  ari: { shipId: string | null; sentAt: Date | null; attempts: number; nextAttemptAt: Date | null; error: string | null; flag: string | null; flagAt: Date | null };
  /** The technical time the ship asked Ari for, and what Ari approved when that was less. */
  technical: { claimedSeconds: number | null; approvedSeconds: number | null };
  /** The business time, reviewed here: paid once Ari has approved the ship and an admin has marked it reviewed. */
  business: { seconds: number; pending: number; toReview: boolean; reviewedAt: Date | null; reviewedBy: string | null; paidAt: Date | null; canReview: boolean };
  project: ProjectView;
  owner: { id: string; name: string | null; email: string | null; timezone: string };
  /** The days this ship covers (under review) or paid (approved). Empty once it is sent back or rejected. */
  days: AdminShipDay[];
  total: { seconds: number; coins: number };
  reviews: AdminReview[];
  /** Seconds the owner has claimed in Fellows Fund on the same Hackatime account and projects. */
  fundClaimedSeconds: number;
  /** One Telescreen link for each Hackatime project the Lite project is built in. */
  telescreen: { project: string; url: string }[];
  otherShips: { id: string; number: number; status: ReviewStatus }[];
};

export async function getLiteShip(id: string): Promise<AdminShipDetail | null> {
  await assertLiteAdmin();
  if (!uuid(id)) return null;
  const [row] = await db()
    .select({ ship: liteShips, project: liteProjects })
    .from(liteShips)
    .innerJoin(liteProjects, eq(liteProjects.id, liteShips.projectId))
    .where(and(eq(liteShips.id, id), isNotNull(liteShips.number)))
    .limit(1);
  if (!row) return null;
  const { ship, project } = row;
  const participant = await getParticipant(project.userId);
  if (!participant) return null;
  const [owner, state, reviewRows, siblings, claims] = await Promise.all([
    loadUser(project.userId),
    loadState(db(), participant),
    db().select().from(liteShipReviews).where(eq(liteShipReviews.shipId, id)).orderBy(asc(liteShipReviews.decidedAt)),
    db().select().from(liteShips).where(and(eq(liteShips.projectId, project.id), isNotNull(liteShips.number))),
    claimsOf(db(), project.userId),
  ]);
  const view = projectView(project);
  const content = decrypt<ShipContent>(ship.contentEnc, shipBinding("content_enc", ship.id));
  const entries = state.lapse.filter((e) => e.projectId === project.id && e.shipId === id).map((e) => lapseView(e, state.carried.get(e.id) ?? 0));
  const covered = coveredBy(state, project.id, id);
  // An entry is listed on the day it was written, or on the last covered day when it was written after them.
  const rowOf = (day: string) => (covered.some((d) => d.day === day) ? day : covered.at(-1)?.day);
  const days = covered.map((d) => ({ ...d, entries: entries.filter((e) => rowOf(e.day) === d.day) }));
  const reviewers = new Map<string, string>();
  for (const id of [...reviewRows.map((r) => r.decidedByUserId), ship.businessReviewedByUserId]) {
    if (id && !reviewers.has(id)) reviewers.set(id, (await loadUser(id))?.name ?? "(no name)");
  }
  const business = businessOf(ship, covered);
  return {
    ship: {
      id: ship.id,
      number: ship.number!,
      status: ship.status as ReviewStatus,
      content,
      screenshotUrl: screenshotUrl(content.screenshotKey),
      submittedAt: ship.submittedAt,
      throughDay: ship.throughDay,
    },
    ari: {
      shipId: ship.ariShipId,
      sentAt: ship.ariSentAt,
      attempts: ship.ariAttempts,
      nextAttemptAt: ship.ariNextAttemptAt,
      error: ship.ariError,
      flag: ship.ariFlag,
      flagAt: ship.ariFlagAt,
    },
    technical: { claimedSeconds: ship.claimedTechnicalSeconds, approvedSeconds: ship.approvedTechnicalSeconds },
    business: {
      seconds: covered.reduce((n, d) => n + d.businessSeconds, 0),
      pending: business.pending,
      toReview: business.toReview,
      reviewedAt: ship.businessReviewedAt,
      reviewedBy: ship.businessReviewedByUserId ? reviewers.get(ship.businessReviewedByUserId)! : null,
      paidAt: ship.businessPaidAt,
      canReview: canReviewBusiness(ship),
    },
    project: view,
    owner: { id: project.userId, name: owner?.name ?? null, email: owner?.email ?? null, timezone: participant.timezone },
    days,
    total: sum(days),
    reviews: reviewRows.map((r) => ({
      decision: r.decision,
      message: r.messageEnc ? decrypt<string>(r.messageEnc, reviewBinding("message_enc", r.id)) : null,
      justification: r.justificationEnc ? decrypt<string>(r.justificationEnc, reviewBinding("justification_enc", r.id)) : null,
      by: r.decidedByUserId ? reviewers.get(r.decidedByUserId)! : r.reviewerEnc ? decrypt<string>(r.reviewerEnc, reviewBinding("reviewer_enc", r.id)) : "Ari",
      source: r.source,
      at: r.decidedAt,
    })),
    fundClaimedSeconds: fundClaimed(claims, view),
    telescreen: view.hackatimeProjects.map((name) => ({ project: name, url: telescreenUrl(view.hackatimeId, name) })),
    otherShips: siblings
      .filter((s) => s.id !== id)
      .sort((a, b) => a.number! - b.number!)
      .map((s) => ({ id: s.id, number: s.number!, status: s.status as ReviewStatus })),
  };
}

/** Business time can be reviewed, and its entries struck, until it is paid: while Ari is deciding, and after Ari approved. */
const canReviewBusiness = (ship: { status: string; businessPaidAt: Date | null }) => (ship.status === "submitted" || ship.status === "approved") && !ship.businessPaidAt;

export type BusinessReviewResult = { ok: true; coins: number } | { ok: false; error: string };

/**
 * Marks a ship's business time as reviewed. That is one of the two things its business coins wait
 * for; the other is Ari approving the ship. When Ari already has, the coins are paid here, in the
 * same transaction; otherwise they are paid the moment Ari's approval is applied.
 */
export async function markBusinessReviewed(shipId: string, now: Date = new Date()): Promise<BusinessReviewResult> {
  const admin = await assertLiteAdmin();
  if (!uuid(shipId)) return { ok: false, error: "ship not found" };
  const [row] = await db()
    .select({ userId: liteProjects.userId })
    .from(liteShips)
    .innerJoin(liteProjects, eq(liteProjects.id, liteShips.projectId))
    .where(eq(liteShips.id, shipId))
    .limit(1);
  const participant = row ? await getParticipant(row.userId) : null;
  if (!row || !participant) return { ok: false, error: "ship not found" };
  return db().transaction(async (tx): Promise<BusinessReviewResult> => {
    await lockParticipant(tx, participant.userId);
    const [ship] = await tx.select().from(liteShips).where(eq(liteShips.id, shipId)).limit(1);
    if (!ship || !canReviewBusiness(ship)) return { ok: false, error: "this ship's business time can't be reviewed: it was sent back, rejected or already paid" };
    await tx.update(liteShips).set({ businessReviewedAt: now, businessReviewedByUserId: admin.id, updatedAt: now }).where(eq(liteShips.id, shipId));
    return { ok: true, coins: await payBusinessIfDue(tx, participant, shipId, now) };
  });
}

/** Sends a ship that is under review to Ari again, whatever the outbox last recorded. Ari answers a ship it already holds with that ship's id. */
export async function resendToAri(shipId: string, now: Date = new Date()): Promise<SendResult> {
  await assertLiteAdmin();
  if (!uuid(shipId)) return "skipped";
  const reset = await db()
    .update(liteShips)
    .set({ ariSentAt: null, ariAttempts: 0, ariError: null, ariNextAttemptAt: now })
    .where(and(eq(liteShips.id, shipId), eq(liteShips.status, "submitted")))
    .returning({ id: liteShips.id });
  return reset.length ? deliverToAri(shipId, now) : "skipped";
}

/**
 * Strikes (or restores) a business journal entry of a ship whose business time isn't paid yet. The
 * time a struck entry carries pays nothing and doesn't count toward a productive day, so the ship's
 * unpaid parts are re-priced without it. Technical entries aren't struck here: Ari reviews that time.
 */
export async function strikeLapseEntry(entryId: string, struck: boolean, now: Date = new Date()): Promise<boolean> {
  const admin = await assertLiteAdmin();
  if (!uuid(entryId)) return false;
  const [entry] = await db().select().from(liteLapseEntries).where(eq(liteLapseEntries.id, entryId)).limit(1);
  if (!entry?.shipId || entry.kind !== "business") return false;
  return db().transaction(async (tx) => {
    await lockParticipant(tx, entry.userId);
    const [ship] = await tx.select({ status: liteShips.status, businessPaidAt: liteShips.businessPaidAt }).from(liteShips).where(eq(liteShips.id, entry.shipId!)).limit(1);
    if (!ship || !canReviewBusiness(ship)) return false;
    const updated = await tx
      .update(liteLapseEntries)
      .set(struck ? { struckAt: now, struckByUserId: admin.id } : { struckAt: null, struckByUserId: null })
      .where(and(eq(liteLapseEntries.id, entryId), eq(liteLapseEntries.shipId, entry.shipId!), eq(liteLapseEntries.kind, "business")))
      .returning({ id: liteLapseEntries.id });
    return updated.length > 0;
  });
}

export type ParticipantEarnings = {
  user: { id: string; name: string | null; email: string | null };
  participant: Participant;
  balance: number;
  streak: number;
  projects: { project: ProjectView; pending: number; paid: LedgerRow[] }[];
};

/** A participant's balance, pending coins per project and every paid day. */
export async function participantEarnings(userId: string): Promise<ParticipantEarnings | null> {
  await assertLiteAdmin();
  if (!uuid(userId)) return null;
  const participant = await getParticipant(userId);
  if (!participant) return null;
  const [user, state] = await Promise.all([loadUser(userId), loadState(db(), participant)]);
  return {
    user: { id: userId, name: user?.name ?? null, email: user?.email ?? null },
    participant,
    balance: state.balance,
    streak: state.streak.current,
    projects: state.projects.map((p) => ({
      project: projectView(p),
      pending: state.pendingOf(p.id),
      paid: state.ledger.filter((l) => l.projectId === p.id),
    })),
  };
}
