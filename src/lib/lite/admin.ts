import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { liteDays, liteLapseEntries, liteLedger, liteProjects, liteShipReviews, liteShips } from "@/db/schema";
import type { ShipContent, ShipStatus } from "@/lib/applications/shared";
import { loadUser } from "@/lib/auth/session";
import { decrypt, encrypt } from "@/lib/crypto";
import { claimedBefore } from "@/lib/prototypes/hours";
import { claimsOf } from "@/lib/prototypes/service";
import { screenshotUrl } from "@/lib/screenshots/store";
import { telescreenUrl } from "@/lib/telescreen";
import { assertLiteAdmin } from "./guards";
import { lockParticipant, reviewBinding, shipBinding } from "./keys";
import { lapseView, type LapseView } from "./log";
import { getParticipant, type Participant } from "./participants";
import { projectView, type ProjectView } from "./projects";
import { loadState, type DayPrice, type LedgerRow, type LiteState } from "./state";

// The Lite admin data layer. Every function asserts admin itself, against the current request's
// session, so the data stays protected even if a page forgets its own guard.

export type LiteDecision = "approve" | "needs_changes" | "reject";
type ReviewStatus = Exclude<ShipStatus, "draft">;
const STATUSES: readonly ReviewStatus[] = ["submitted", "needs_changes", "approved", "rejected"];
export const isReviewStatus = (v: unknown): v is ReviewStatus => STATUSES.includes(v as ReviewStatus);

const uuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const sum = (days: DayPrice[]) => ({
  seconds: days.reduce((n, d) => n + d.hackatimeSeconds + d.lapseSeconds, 0),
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
    });
  }
  return out;
}

export type AdminShipDay = DayPrice & { entries: LapseView[] };
export type AdminReview = { decision: LiteDecision; message: string | null; justification: string | null; by: string; at: Date };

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
  project: ProjectView;
  owner: { id: string; name: string | null; email: string | null; timezone: string };
  /** The days this ship covers (under review) or paid (approved). Empty once it is sent back or rejected. */
  days: AdminShipDay[];
  total: { seconds: number; coins: number };
  reviews: AdminReview[];
  /** Seconds the owner has claimed in Fellows Fund on the same Hackatime account and project. */
  fundClaimedSeconds: number;
  telescreenUrl: string;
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
  const entries = state.lapse.filter((e) => e.projectId === project.id && e.shipId === id).map(lapseView);
  const days = state
    .daysOf(project.id)
    .filter((d) => d.shipId === id)
    .map((d) => ({ ...d, entries: entries.filter((e) => e.day === d.day) }));
  const reviewers = new Map<string, string>();
  for (const r of reviewRows) {
    if (!reviewers.has(r.decidedByUserId)) reviewers.set(r.decidedByUserId, (await loadUser(r.decidedByUserId))?.name ?? "(no name)");
  }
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
    project: view,
    owner: { id: project.userId, name: owner?.name ?? null, email: owner?.email ?? null, timezone: participant.timezone },
    days,
    total: sum(days),
    reviews: reviewRows.map((r) => ({
      decision: r.decision,
      message: r.messageEnc ? decrypt<string>(r.messageEnc, reviewBinding("message_enc", r.id)) : null,
      justification: r.justificationEnc ? decrypt<string>(r.justificationEnc, reviewBinding("justification_enc", r.id)) : null,
      by: reviewers.get(r.decidedByUserId)!,
      at: r.decidedAt,
    })),
    fundClaimedSeconds: claimedBefore(claims, view.hackatimeId, view.hackatimeProject),
    telescreenUrl: telescreenUrl(view.hackatimeId, view.hackatimeProject),
    otherShips: siblings
      .filter((s) => s.id !== id)
      .sort((a, b) => a.number! - b.number!)
      .map((s) => ({ id: s.id, number: s.number!, status: s.status as ReviewStatus })),
  };
}

export type DecideErrors = Partial<Record<"message" | "justification" | "form", string>>;
export type DecideResult = { ok: true; status: ReviewStatus; coins: number } | { ok: false; errors: DecideErrors };

const STATUS_FOR: Record<LiteDecision, ReviewStatus> = { approve: "approved", needs_changes: "needs_changes", reject: "rejected" };

/**
 * Decides a submitted ship, once. Approving pays every covered day into the ledger in the same
 * transaction as the status change, so a ship is never approved without its payout or paid without
 * being approved. Needs-changes and reject release the covered days so a later ship can cover them.
 */
export async function decideLiteShip(
  shipId: string,
  decision: LiteDecision,
  message: string,
  justification: string,
  now: Date = new Date(),
): Promise<DecideResult> {
  const admin = await assertLiteAdmin();
  const note = message.trim();
  const reason = justification.trim();
  if (decision === "approve" && !reason) return { ok: false, errors: { justification: "say why this ship is approved (internal, never shown)" } };
  if (decision === "needs_changes" && !note) return { ok: false, errors: { message: "tell them what to change" } };
  if (decision === "reject" && !note) return { ok: false, errors: { message: "tell them why it's rejected" } };
  if (note.length > 4000 || reason.length > 4000) return { ok: false, errors: { form: "keep notes under 4000 characters" } };
  if (!uuid(shipId)) return { ok: false, errors: { form: "ship not found" } };

  const [row] = await db()
    .select({ ship: liteShips, project: liteProjects })
    .from(liteShips)
    .innerJoin(liteProjects, eq(liteProjects.id, liteShips.projectId))
    .where(eq(liteShips.id, shipId))
    .limit(1);
  const participant = row ? await getParticipant(row.project.userId) : null;
  if (!row || !participant) return { ok: false, errors: { form: "ship not found" } };

  return db().transaction(async (tx): Promise<DecideResult> => {
    await lockParticipant(tx, participant.userId);
    const status = STATUS_FOR[decision];
    const decided = await tx
      .update(liteShips)
      .set({
        status,
        decidedAt: now,
        decidedByUserId: admin.id,
        updatedAt: now,
        messageEnc: decision === "approve" ? null : encrypt(note, shipBinding("message_enc", shipId)),
        justificationEnc: decision === "approve" ? encrypt(reason, shipBinding("justification_enc", shipId)) : null,
      })
      .where(and(eq(liteShips.id, shipId), eq(liteShips.status, "submitted")))
      .returning({ id: liteShips.id });
    if (!decided.length) return { ok: false, errors: { form: "this ship was already decided" } };

    let coins = 0;
    if (decision === "approve") {
      // Priced now, after any strikes, from the same pure functions the participant sees.
      const state = await loadState(tx, participant, now);
      const days = state.daysOf(row.project.id).filter((d) => d.shipId === shipId && !d.paid);
      if (days.length) {
        await tx.insert(liteLedger).values(
          days.map((d) => ({
            userId: participant.userId,
            projectId: row.project.id,
            shipId,
            day: d.day,
            hackatimeSeconds: d.hackatimeSeconds,
            lapseSeconds: d.lapseSeconds,
            rate: d.rate,
            multiplier: d.multiplier,
            coins: d.coins,
            createdAt: now,
          })),
        );
      }
      coins = days.reduce((n, d) => n + d.coins, 0);
    } else {
      await tx.update(liteDays).set({ shipId: null }).where(eq(liteDays.shipId, shipId));
      await tx.update(liteLapseEntries).set({ shipId: null }).where(eq(liteLapseEntries.shipId, shipId));
    }
    const reviewId = randomUUID();
    await tx.insert(liteShipReviews).values({
      id: reviewId,
      shipId,
      decision,
      messageEnc: note ? encrypt(note, reviewBinding("message_enc", reviewId)) : null,
      justificationEnc: reason ? encrypt(reason, reviewBinding("justification_enc", reviewId)) : null,
      decidedByUserId: admin.id,
      decidedAt: now,
    });
    return { ok: true, status, coins };
  });
}

/**
 * Strikes (or restores) a Lapse entry in a ship that is still under review. A struck entry pays
 * nothing and doesn't count toward a productive day, so the ship's days are re-priced without it.
 */
export async function strikeLapseEntry(entryId: string, struck: boolean, now: Date = new Date()): Promise<boolean> {
  const admin = await assertLiteAdmin();
  if (!uuid(entryId)) return false;
  const [entry] = await db().select().from(liteLapseEntries).where(eq(liteLapseEntries.id, entryId)).limit(1);
  if (!entry?.shipId) return false;
  return db().transaction(async (tx) => {
    await lockParticipant(tx, entry.userId);
    const [ship] = await tx.select({ status: liteShips.status }).from(liteShips).where(eq(liteShips.id, entry.shipId!)).limit(1);
    if (ship?.status !== "submitted") return false;
    const updated = await tx
      .update(liteLapseEntries)
      .set(struck ? { struckAt: now, struckByUserId: admin.id } : { struckAt: null, struckByUserId: null })
      .where(and(eq(liteLapseEntries.id, entryId), eq(liteLapseEntries.shipId, entry.shipId!)))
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
