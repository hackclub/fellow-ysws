import "server-only";
import { randomUUID } from "node:crypto";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { programMessages, programMilestones, programThreads } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/crypto";
import { env } from "@/lib/env";
import { postToTeam, slackConfigured, SlackError, tokenOwner } from "@/lib/slack";
import { peopleOf, type Program } from "./membership";
import type { MilestoneState, ThreadKind, ThreadState } from "./shared";

// Shared reads and writes for the admin and team sides. Callers do the access checks.

export const milestoneContentBinding = (id: string) => ({ table: "program_milestones", column: "content_enc", rowId: id });
export const milestonePaidNoteBinding = (id: string) => ({ table: "program_milestones", column: "paid_note_enc", rowId: id });
export const noteBodyBinding = (id: string) => ({ table: "program_notes", column: "body_enc", rowId: id });
export const messageBodyBinding = (id: string) => ({ table: "program_messages", column: "body_enc", rowId: id });
export const exitReasonBinding = (applicationId: string) => ({ table: "program_exits", column: "reason_enc", rowId: applicationId });

export type MilestoneContent = { title: string; goal: string };

export type Milestone = {
  id: string;
  title: string;
  goal: string;
  amountCents: number | null;
  state: MilestoneState;
  hitAt: Date | null;
  paidAt: Date | null;
  paidAmountCents: number | null;
  createdAt: Date;
};

export type AdminMilestone = Milestone & {
  hitBy: string | null;
  paidBy: string | null;
  paidNote: string | null;
  /** Hit with an amount, not paid yet. */
  owed: boolean;
};

export async function milestonesOf(applicationId: string): Promise<AdminMilestone[]> {
  const rows = await db()
    .select()
    .from(programMilestones)
    .where(eq(programMilestones.applicationId, applicationId))
    .orderBy(asc(programMilestones.createdAt));
  const people = await peopleOf([...new Set(rows.flatMap((r) => [r.hitByUserId, r.paidByUserId]).filter((x): x is string => !!x))]);
  return rows.map((r) => {
    const content = decrypt<MilestoneContent>(r.contentEnc, milestoneContentBinding(r.id));
    return {
      id: r.id,
      title: content.title,
      goal: content.goal,
      amountCents: r.amountCents,
      state: r.state,
      hitAt: r.hitAt,
      paidAt: r.paidAt,
      paidAmountCents: r.paidAmountCents,
      createdAt: r.createdAt,
      hitBy: r.hitByUserId ? (people.get(r.hitByUserId)?.name ?? null) : null,
      paidBy: r.paidByUserId ? (people.get(r.paidByUserId)?.name ?? null) : null,
      paidNote: r.paidNoteEnc ? decrypt<string>(r.paidNoteEnc, milestonePaidNoteBinding(r.id)) : null,
      owed: r.state === "hit" && r.amountCents !== null,
    };
  });
}

export type ThreadSummary = {
  id: string;
  kind: ThreadKind;
  state: ThreadState;
  openedBy: string;
  createdAt: Date;
  lastActivityAt: Date;
  /** Team messages no admin has read. */
  adminUnread: boolean;
  /** Admin replies the team hasn't opened. */
  teamUnread: boolean;
};

type ThreadRow = typeof programThreads.$inferSelect;

const after = (a: Date | null, b: Date | null) => !!a && (!b || a > b);

export function summarize(t: ThreadRow, openedBy: string): ThreadSummary {
  const times = [t.createdAt, t.lastTeamMessageAt, t.lastAdminMessageAt].filter((d): d is Date => !!d);
  return {
    id: t.id,
    kind: t.kind,
    state: t.state,
    openedBy,
    createdAt: t.createdAt,
    lastActivityAt: new Date(Math.max(...times.map((d) => d.getTime()))),
    adminUnread: after(t.lastTeamMessageAt, t.adminReadAt),
    teamUnread: after(t.lastAdminMessageAt, t.teamReadAt),
  };
}

export async function threadsOf(applicationIds: string[]): Promise<Map<string, ThreadSummary[]>> {
  const out = new Map<string, ThreadSummary[]>();
  if (!applicationIds.length) return out;
  const rows = await db().select().from(programThreads).where(inArray(programThreads.applicationId, applicationIds));
  const people = await peopleOf([...new Set(rows.map((r) => r.openedByUserId))]);
  for (const r of rows) {
    const list = out.get(r.applicationId) ?? [];
    list.push(summarize(r, people.get(r.openedByUserId)?.name ?? "(no name)"));
    out.set(r.applicationId, list);
  }
  for (const list of out.values()) list.sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime());
  return out;
}

export type Message = {
  id: string;
  authorRole: "team" | "admin";
  authorUserId: string;
  authorName: string;
  body: string;
  createdAt: Date;
  slackStatus: "sent" | "skipped" | "failed" | null;
  slackDetail: string | null;
};

export async function messagesOf(threadId: string): Promise<Message[]> {
  const rows = await db()
    .select()
    .from(programMessages)
    .where(eq(programMessages.threadId, threadId))
    .orderBy(asc(programMessages.createdAt), asc(programMessages.id));
  const people = await peopleOf([...new Set(rows.map((r) => r.authorUserId))]);
  return rows.map((r) => ({
    id: r.id,
    authorRole: r.authorRole,
    authorUserId: r.authorUserId,
    authorName: people.get(r.authorUserId)?.name ?? "(no name)",
    body: decrypt<string>(r.bodyEnc, messageBodyBinding(r.id)),
    createdAt: r.createdAt,
    slackStatus: r.slackStatus,
    slackDetail: r.slackDetail,
  }));
}

export async function threadById(threadId: string): Promise<ThreadRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(threadId)) return null;
  const [row] = await db().select().from(programThreads).where(eq(programThreads.id, threadId)).limit(1);
  return row ?? null;
}

export function newMessage(threadId: string, authorUserId: string, authorRole: "team" | "admin", body: string, at: Date) {
  const id = randomUUID();
  return { id, threadId, authorUserId, authorRole, bodyEnc: encrypt(body, messageBodyBinding(id)), createdAt: at };
}

export const threadLink = (threadId: string) => `${env().APP_URL}/submissions/requests/${threadId}`;

/**
 * Mirrors one admin message to the team's Slack group DM, as the token owner, and records the outcome.
 * Never throws: the message is already saved, and Slack trouble only shows up in the CRM.
 */
export async function mirrorToSlack(
  message: { id: string; body: string; authorSlackId: string | null },
  program: Program,
  threadId: string,
): Promise<"sent" | "skipped" | "failed"> {
  const record = async (status: "sent" | "skipped" | "failed", detail: string | null, ts: string | null = null) => {
    await db()
      .update(programMessages)
      .set({ slackStatus: status, slackDetail: detail, slackTs: ts })
      .where(eq(programMessages.id, message.id));
    return status;
  };
  if (!slackConfigured()) return record("skipped", "not_configured");
  if (program.exit) return record("skipped", "team_left");
  try {
    const owner = await tokenOwner();
    if (!message.authorSlackId || message.authorSlackId !== owner) return record("skipped", "sender_not_token_owner");
    const ids = program.members.map((m) => m.slackId).filter((id): id is string => !!id && id !== owner);
    const missing = program.members.filter((m) => !m.slackId).length;
    if (!ids.length) return record("skipped", "no_member_slack_ids");
    const { ts } = await postToTeam([...new Set(ids)].sort(), `${message.body}\n\n(reply on the platform: ${threadLink(threadId)})`);
    return record("sent", missing ? `not_reached:${missing}` : null, ts || null);
  } catch (e) {
    return record("failed", e instanceof SlackError ? e.code : "error");
  }
}
