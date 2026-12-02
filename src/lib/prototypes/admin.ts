import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, ne, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { applications, shipContributions, shipReviews, ships, users } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/crypto";
import { assertAdmin } from "@/lib/auth/guards";
import { piiBinding, type UserPii } from "@/lib/auth/session";
import type { ApplicationKind, ShipStatus } from "@/lib/applications/shared";
import { enqueue } from "@/lib/outreach/queue";
import { minimumSeconds } from "./hours";
import {
  reviewJustificationBinding,
  reviewMessageBinding,
  shipJustificationBinding,
  shipMessageBinding,
  shipViews,
  teamOf,
  type ShipView,
} from "./service";

export type ShipDecision = "approve" | "needs_changes" | "reject";

export type DecideShipResult =
  | { ok: true }
  | { ok: false; error: "message_required" | "justification_required" | "already_decided" | "not_found" };

/**
 * Reviews a submitted ship. Approve needs an internal justification (synced to Airtable); needs
 * changes and reject need a message to the team. Reject is final for that ship and uses up no
 * hours. Each submission is decided once, and every review is kept.
 */
export async function decideShip(id: string, decision: ShipDecision, message: string, justification: string): Promise<DecideShipResult> {
  const admin = await assertAdmin();
  const msg = decision === "approve" ? "" : message.trim();
  const why = decision === "approve" ? justification.trim() : "";
  if (decision !== "approve" && !msg) return { ok: false, error: "message_required" };
  if (decision === "approve" && !why) return { ok: false, error: "justification_required" };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "not_found" };
  return db().transaction(async (tx) => {
    const now = new Date();
    const status: ShipStatus = decision === "approve" ? "approved" : decision === "reject" ? "rejected" : "needs_changes";
    const updated = await tx
      .update(ships)
      .set({
        status,
        reviewedAt: now,
        reviewedByUserId: admin.id,
        messageEnc: msg ? encrypt(msg, shipMessageBinding(id)) : null,
        justificationEnc: why ? encrypt(why, shipJustificationBinding(id)) : null,
        messageSeenAt: null,
      })
      .where(and(eq(ships.id, id), eq(ships.status, "submitted")))
      .returning({ id: ships.id, applicationId: ships.applicationId });
    if (!updated.length) {
      const [exists] = await tx.select({ id: ships.id }).from(ships).where(eq(ships.id, id));
      return { ok: false, error: exists ? "already_decided" : "not_found" } as DecideShipResult;
    }
    const reviewId = randomUUID();
    await tx.insert(shipReviews).values({
      id: reviewId,
      shipId: id,
      decision,
      messageEnc: msg ? encrypt(msg, reviewMessageBinding(reviewId)) : null,
      justificationEnc: why ? encrypt(why, reviewJustificationBinding(reviewId)) : null,
      decidedByUserId: admin.id,
      decidedAt: now,
    });
    // A neutral "check your dashboard" DM to the founder and everyone who put hours in.
    const [app] = await tx.select({ userId: applications.userId }).from(applications).where(eq(applications.id, updated[0].applicationId));
    const contributors = await tx.select({ userId: shipContributions.userId }).from(shipContributions).where(eq(shipContributions.shipId, id));
    const recipients = [...new Set([...(app ? [app.userId] : []), ...contributors.map((c) => c.userId)])];
    await enqueue(tx, recipients.map((userId) => ({ userId, kind: "review_update" as const })));
    return { ok: true } as DecideShipResult;
  });
}

export type ShipFeedRow = {
  id: string;
  applicationId: string;
  number: number;
  status: Exclude<ShipStatus, "draft">;
  founderName: string;
  submittedAt: Date;
  totalSeconds: number;
};

/** Ships for the admin feed. Drafts never appear: they haven't been submitted. */
export async function shipFeedRows(status?: ShipStatus): Promise<ShipFeedRow[]> {
  await assertAdmin();
  const where: SQL[] = [ne(ships.status, "draft")];
  if (status) where.push(eq(ships.status, status));
  const rows = await db()
    .select({
      id: ships.id,
      applicationId: ships.applicationId,
      number: ships.number,
      status: ships.status,
      submittedAt: ships.submittedAt,
      savedAt: ships.savedAt,
      userId: users.id,
      piiEnc: users.piiEnc,
    })
    .from(ships)
    .innerJoin(applications, eq(applications.id, ships.applicationId))
    .innerJoin(users, eq(users.id, applications.userId))
    .where(and(...where))
    .orderBy(desc(ships.submittedAt));
  const totals = rows.length
    ? await db()
        .select({ shipId: shipContributions.shipId, seconds: shipContributions.putInSeconds })
        .from(shipContributions)
        .where(inArray(shipContributions.shipId, rows.map((r) => r.id)))
    : [];
  return rows.map((r) => ({
    id: r.id,
    applicationId: r.applicationId,
    number: r.number ?? 0,
    status: r.status as Exclude<ShipStatus, "draft">,
    founderName: decrypt<UserPii>(r.piiEnc, piiBinding(r.userId)).name ?? "(no name)",
    submittedAt: r.submittedAt ?? r.savedAt,
    totalSeconds: totals.filter((t) => t.shipId === r.id).reduce((s, t) => s + t.seconds, 0),
  }));
}

export type ShipReviewView = {
  decision: ShipDecision;
  message: string | null;
  justification: string | null;
  decidedBy: string;
  decidedAt: Date;
};

export type ShipDetail = {
  ship: ShipView;
  applicationKind: ApplicationKind;
  founder: UserPii;
  teamSize: number;
  minimumSeconds: number;
  /** The team's other submitted ships, newest first. */
  otherShips: { id: string; number: number; status: ShipStatus }[];
  /** Latest approval's justification (what Airtable gets). */
  justification: string | null;
  reviews: ShipReviewView[];
};

export async function getShipDetail(id: string): Promise<ShipDetail | null> {
  await assertAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db()
    .select({ s: ships, app: applications, founder: users })
    .from(ships)
    .innerJoin(applications, eq(applications.id, ships.applicationId))
    .innerJoin(users, eq(users.id, applications.userId))
    .where(eq(ships.id, id));
  if (!row) return null;
  const team = await teamOf(db(), row.app);
  const [view] = await shipViews(db(), [row.s], new Map(team.members.map((m) => [m.userId, m.name])));
  const [reviews, others] = await Promise.all([
    db()
      .select({ r: shipReviews, admin: users })
      .from(shipReviews)
      .innerJoin(users, eq(users.id, shipReviews.decidedByUserId))
      .where(eq(shipReviews.shipId, id))
      .orderBy(asc(shipReviews.decidedAt)),
    db()
      .select({ id: ships.id, number: ships.number, status: ships.status })
      .from(ships)
      .where(and(eq(ships.applicationId, row.app.id), ne(ships.status, "draft"), ne(ships.id, id)))
      .orderBy(desc(ships.number)),
  ]);
  return {
    ship: view,
    applicationKind: row.app.kind,
    founder: decrypt<UserPii>(row.founder.piiEnc, piiBinding(row.founder.id)),
    teamSize: team.members.length,
    minimumSeconds: minimumSeconds(team.members.length),
    otherShips: others.map((o) => ({ id: o.id, number: o.number ?? 0, status: o.status })),
    justification: row.s.justificationEnc ? decrypt<string>(row.s.justificationEnc, shipJustificationBinding(id)) : null,
    reviews: reviews.map(({ r, admin }) => ({
      decision: r.decision,
      message: r.messageEnc ? decrypt<string>(r.messageEnc, reviewMessageBinding(r.id)) : null,
      justification: r.justificationEnc ? decrypt<string>(r.justificationEnc, reviewJustificationBinding(r.id)) : null,
      decidedBy: decrypt<UserPii>(admin.piiEnc, piiBinding(admin.id)).name ?? "unknown",
      decidedAt: r.decidedAt,
    })),
  };
}
