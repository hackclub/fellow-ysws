import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { applications, programExits, programMessages, programMilestones, programNotes, programThreads } from "@/db/schema";
import { assertAdmin } from "@/lib/auth/guards";
import { decrypt, encrypt } from "@/lib/crypto";
import { peopleOf, programByApplication, type Program } from "./membership";
import { cleanText, LIMITS } from "./shared";
import {
  exitReasonBinding,
  messagesOf,
  milestoneContentBinding,
  milestonePaidNoteBinding,
  milestonesOf,
  mirrorToSlack,
  newMessage,
  noteBodyBinding,
  summarize,
  threadById,
  threadsOf,
  type AdminMilestone,
  type Message,
  type ThreadSummary,
} from "./store";

// Admin side of the program CRM. Every export calls assertAdmin() first.

export type Result<E extends string = string> = { ok: true } | { ok: false; error: E | "not_found" | "invalid"; message?: string };

const invalid = (message: string) => ({ ok: false as const, error: "invalid" as const, message });
const notFound = { ok: false as const, error: "not_found" as const };

export type ProgramListRow = {
  applicationId: string;
  founderName: string;
  memberCount: number;
  selectedAt: Date | null;
  milestones: { total: number; hit: number; paid: number; owed: number; owedCents: number };
  left: boolean;
  unreadThreads: number;
  exitUnseen: boolean;
  flagged: boolean;
  lastActivityAt: Date | null;
};

/** Every team in the program, flagged first (unread team messages, or an exit no admin has opened). */
export async function listPrograms(): Promise<ProgramListRow[]> {
  await assertAdmin();
  const apps = await db()
    .select({ id: applications.id })
    .from(applications)
    .where(and(eq(applications.status, "approved"), eq(applications.kind, "project"), isNull(applications.supersededById)));
  const ids = apps.map((a) => a.id);
  if (!ids.length) return [];
  const [programs, milestones, threads] = await Promise.all([
    Promise.all(ids.map((id) => programByApplication(id))),
    db()
      .select({ applicationId: programMilestones.applicationId, state: programMilestones.state, amountCents: programMilestones.amountCents })
      .from(programMilestones)
      .where(inArray(programMilestones.applicationId, ids)),
    threadsOf(ids),
  ]);
  const rows = programs
    .filter((p): p is Program => !!p)
    .map((p): ProgramListRow => {
      const mine = milestones.filter((m) => m.applicationId === p.applicationId);
      const owed = mine.filter((m) => m.state === "hit" && m.amountCents !== null);
      const ts = threads.get(p.applicationId) ?? [];
      const unreadThreads = ts.filter((t) => t.adminUnread).length;
      const exitUnseen = !!p.exit && !p.exit.adminSeenAt;
      return {
        applicationId: p.applicationId,
        founderName: p.members.find((m) => m.role === "founder")?.name ?? "(no name)",
        memberCount: p.members.length,
        selectedAt: p.selectedAt,
        milestones: {
          total: mine.length,
          hit: mine.filter((m) => m.state !== "open").length,
          paid: mine.filter((m) => m.state === "paid").length,
          owed: owed.length,
          owedCents: owed.reduce((sum, m) => sum + (m.amountCents ?? 0), 0),
        },
        left: !!p.exit,
        unreadThreads,
        exitUnseen,
        flagged: unreadThreads > 0 || exitUnseen,
        lastActivityAt: ts[0]?.lastActivityAt ?? null,
      };
    });
  const time = (r: ProgramListRow) => Math.max(r.lastActivityAt?.getTime() ?? 0, r.selectedAt?.getTime() ?? 0);
  return rows.sort((a, b) => Number(b.flagged) - Number(a.flagged) || time(b) - time(a));
}

export type ProgramNote = { id: string; author: string; body: string; createdAt: Date };

export type ProgramDetail = {
  program: Program;
  exit: { at: Date; founderName: string; reason: string } | null;
  milestones: AdminMilestone[];
  notes: ProgramNote[];
  threads: ThreadSummary[];
};

/** A team's CRM page. Opening it clears the "left the program" flag. */
export async function getProgram(applicationId: string): Promise<ProgramDetail | null> {
  await assertAdmin();
  const program = await programByApplication(applicationId);
  if (!program) return null;
  const [exitRow] = await db().select().from(programExits).where(eq(programExits.applicationId, applicationId)).limit(1);
  if (exitRow && !exitRow.adminSeenAt) {
    await db()
      .update(programExits)
      .set({ adminSeenAt: new Date() })
      .where(and(eq(programExits.applicationId, applicationId), isNull(programExits.adminSeenAt)));
  }
  const [milestones, noteRows, threads] = await Promise.all([
    milestonesOf(applicationId),
    db().select().from(programNotes).where(eq(programNotes.applicationId, applicationId)).orderBy(desc(programNotes.createdAt), desc(programNotes.id)),
    threadsOf([applicationId]),
  ]);
  const people = await peopleOf([...new Set([...noteRows.map((n) => n.authorUserId), ...(exitRow ? [exitRow.founderUserId] : [])])]);
  return {
    program,
    exit: exitRow
      ? {
          at: exitRow.createdAt,
          founderName: people.get(exitRow.founderUserId)?.name ?? "(no name)",
          reason: decrypt<string>(exitRow.reasonEnc, exitReasonBinding(applicationId)),
        }
      : null,
    milestones,
    notes: noteRows.map((n) => ({
      id: n.id,
      author: people.get(n.authorUserId)?.name ?? "(no name)",
      body: decrypt<string>(n.bodyEnc, noteBodyBinding(n.id)),
      createdAt: n.createdAt,
    })),
    threads: threads.get(applicationId) ?? [],
  };
}

// --- Notes ---

export async function addNote(applicationId: string, rawBody: unknown): Promise<Result> {
  const admin = await assertAdmin();
  const body = cleanText(rawBody, "a note", LIMITS.note);
  if (!body.ok) return invalid(body.error);
  if (!(await programByApplication(applicationId))) return notFound;
  const id = randomUUID();
  await db().insert(programNotes).values({ id, applicationId, authorUserId: admin.id, bodyEnc: encrypt(body.value, noteBodyBinding(id)) });
  return { ok: true };
}

// --- Milestones ---

export type MilestoneInput = { title: unknown; goal: unknown; amountCents: number | null };

function cleanMilestone(input: MilestoneInput) {
  const title = cleanText(input.title, "a title", LIMITS.title);
  if (!title.ok) return title;
  const goal = cleanText(input.goal, "a goal", LIMITS.goal);
  if (!goal.ok) return goal;
  if (input.amountCents !== null && (!Number.isInteger(input.amountCents) || input.amountCents < 0)) {
    return { ok: false as const, error: "the amount must be a dollar amount, like 200 or 250.50" };
  }
  return { ok: true as const, value: { title: title.value, goal: goal.value, amountCents: input.amountCents } };
}

type MilestoneError = "team_left" | "wrong_state";

/** The milestone and its program, if it exists. */
async function milestoneWithProgram(milestoneId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(milestoneId)) return null;
  const [row] = await db().select().from(programMilestones).where(eq(programMilestones.id, milestoneId)).limit(1);
  if (!row) return null;
  const program = await programByApplication(row.applicationId);
  return program ? { row, program } : null;
}

export async function addMilestone(applicationId: string, input: MilestoneInput): Promise<Result<MilestoneError>> {
  const admin = await assertAdmin();
  const clean = cleanMilestone(input);
  if (!clean.ok) return invalid(clean.error);
  const program = await programByApplication(applicationId);
  if (!program) return notFound;
  if (program.exit) return { ok: false, error: "team_left" };
  const id = randomUUID();
  await db()
    .insert(programMilestones)
    .values({
      id,
      applicationId,
      contentEnc: encrypt({ title: clean.value.title, goal: clean.value.goal }, milestoneContentBinding(id)),
      amountCents: clean.value.amountCents,
      createdByUserId: admin.id,
    });
  return { ok: true };
}

/** Edits the title, goal and amount of a milestone that isn't paid yet. */
export async function editMilestone(milestoneId: string, input: MilestoneInput): Promise<Result<MilestoneError>> {
  await assertAdmin();
  const clean = cleanMilestone(input);
  if (!clean.ok) return invalid(clean.error);
  const found = await milestoneWithProgram(milestoneId);
  if (!found) return notFound;
  if (found.program.exit) return { ok: false, error: "team_left" };
  const updated = await db()
    .update(programMilestones)
    .set({
      contentEnc: encrypt({ title: clean.value.title, goal: clean.value.goal }, milestoneContentBinding(milestoneId)),
      amountCents: clean.value.amountCents,
    })
    .where(and(eq(programMilestones.id, milestoneId), ne(programMilestones.state, "paid")))
    .returning({ id: programMilestones.id });
  return updated.length ? { ok: true } : { ok: false, error: "wrong_state" };
}

export async function deleteMilestone(milestoneId: string): Promise<Result<MilestoneError>> {
  await assertAdmin();
  const found = await milestoneWithProgram(milestoneId);
  if (!found) return notFound;
  if (found.program.exit) return { ok: false, error: "team_left" };
  const deleted = await db()
    .delete(programMilestones)
    .where(and(eq(programMilestones.id, milestoneId), eq(programMilestones.state, "open")))
    .returning({ id: programMilestones.id });
  return deleted.length ? { ok: true } : { ok: false, error: "wrong_state" };
}

export async function markHit(milestoneId: string): Promise<Result<MilestoneError>> {
  const admin = await assertAdmin();
  const found = await milestoneWithProgram(milestoneId);
  if (!found) return notFound;
  if (found.program.exit) return { ok: false, error: "team_left" };
  const updated = await db()
    .update(programMilestones)
    .set({ state: "hit", hitAt: new Date(), hitByUserId: admin.id })
    .where(and(eq(programMilestones.id, milestoneId), eq(programMilestones.state, "open")))
    .returning({ id: programMilestones.id });
  return updated.length ? { ok: true } : { ok: false, error: "wrong_state" };
}

export async function undoHit(milestoneId: string): Promise<Result<MilestoneError>> {
  await assertAdmin();
  const found = await milestoneWithProgram(milestoneId);
  if (!found) return notFound;
  if (found.program.exit) return { ok: false, error: "team_left" };
  const updated = await db()
    .update(programMilestones)
    .set({ state: "open", hitAt: null, hitByUserId: null })
    .where(and(eq(programMilestones.id, milestoneId), eq(programMilestones.state, "hit")))
    .returning({ id: programMilestones.id });
  return updated.length ? { ok: true } : { ok: false, error: "wrong_state" };
}

/**
 * Records that the admin paid a hit milestone. Only a record: no money moves.
 * Still allowed after the team left, so owed payouts can be closed out.
 */
export async function markPaid(
  milestoneId: string,
  input: { amountCents: number | null; note: unknown },
): Promise<Result<MilestoneError | "no_amount">> {
  const admin = await assertAdmin();
  const found = await milestoneWithProgram(milestoneId);
  if (!found) return notFound;
  if (found.row.amountCents === null) return { ok: false, error: "no_amount" };
  const amount = input.amountCents ?? found.row.amountCents;
  if (!Number.isInteger(amount) || amount < 0) return invalid("the amount paid must be a dollar amount, like 200 or 250.50");
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > LIMITS.paidNote) return invalid(`keep the note under ${LIMITS.paidNote} characters`);
  const updated = await db()
    .update(programMilestones)
    .set({
      state: "paid",
      paidAt: new Date(),
      paidByUserId: admin.id,
      paidAmountCents: amount,
      paidNoteEnc: note ? encrypt(note, milestonePaidNoteBinding(milestoneId)) : null,
    })
    .where(and(eq(programMilestones.id, milestoneId), eq(programMilestones.state, "hit")))
    .returning({ id: programMilestones.id });
  return updated.length ? { ok: true } : { ok: false, error: "wrong_state" };
}

export async function undoPaid(milestoneId: string): Promise<Result<MilestoneError>> {
  await assertAdmin();
  const found = await milestoneWithProgram(milestoneId);
  if (!found) return notFound;
  if (found.program.exit) return { ok: false, error: "team_left" };
  const updated = await db()
    .update(programMilestones)
    .set({ state: "hit", paidAt: null, paidByUserId: null, paidAmountCents: null, paidNoteEnc: null })
    .where(and(eq(programMilestones.id, milestoneId), eq(programMilestones.state, "paid")))
    .returning({ id: programMilestones.id });
  return updated.length ? { ok: true } : { ok: false, error: "wrong_state" };
}

// --- Threads ---

export type AdminThread = { program: Program; thread: ThreadSummary; messages: Message[] };

/** A thread on a team's page. Opening it marks the team's messages read for admins. */
export async function getThread(applicationId: string, threadId: string): Promise<AdminThread | null> {
  await assertAdmin();
  const row = await threadById(threadId);
  if (!row || row.applicationId !== applicationId) return null;
  const program = await programByApplication(applicationId);
  if (!program) return null;
  const now = new Date();
  await db().update(programThreads).set({ adminReadAt: now }).where(eq(programThreads.id, threadId));
  const people = await peopleOf([row.openedByUserId]);
  return {
    program,
    thread: summarize({ ...row, adminReadAt: now }, people.get(row.openedByUserId)?.name ?? "(no name)"),
    messages: await messagesOf(threadId),
  };
}

export async function replyAsAdmin(threadId: string, rawBody: unknown): Promise<Result<"closed"> & { slack?: "sent" | "skipped" | "failed" }> {
  const admin = await assertAdmin();
  const body = cleanText(rawBody, "a reply", LIMITS.message);
  if (!body.ok) return invalid(body.error);
  const row = await threadById(threadId);
  if (!row) return notFound;
  const program = await programByApplication(row.applicationId);
  if (!program) return notFound;
  if (row.state === "closed" || program.exit) return { ok: false, error: "closed" };
  const now = new Date();
  const message = newMessage(threadId, admin.id, "admin", body.value, now);
  // Saved first: Slack trouble must never lose a reply.
  await db().transaction(async (tx) => {
    await tx.insert(programMessages).values(message);
    await tx.update(programThreads).set({ lastAdminMessageAt: now, adminReadAt: now }).where(eq(programThreads.id, threadId));
  });
  const slack = await mirrorToSlack({ id: message.id, body: body.value, authorSlackId: admin.slackId }, program, threadId);
  return { ok: true, slack };
}

/** Tries Slack again for an admin message whose delivery failed, as its original author. */
export async function retrySlack(messageId: string): Promise<Result<"wrong_state"> & { slack?: "sent" | "skipped" | "failed" }> {
  await assertAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(messageId)) return notFound;
  const [msg] = await db().select().from(programMessages).where(eq(programMessages.id, messageId)).limit(1);
  if (!msg) return notFound;
  if (msg.authorRole !== "admin" || msg.slackStatus !== "failed") return { ok: false, error: "wrong_state" };
  const row = await threadById(msg.threadId);
  const program = row ? await programByApplication(row.applicationId) : null;
  if (!row || !program) return notFound;
  const author = await peopleOf([msg.authorUserId]);
  const body = (await messagesOf(row.id)).find((m) => m.id === messageId)!.body;
  const slack = await mirrorToSlack({ id: messageId, body, authorSlackId: author.get(msg.authorUserId)?.slackId ?? null }, program, row.id);
  return { ok: true, slack };
}

async function setThreadState(threadId: string, from: "open" | "resolved", to: "open" | "resolved"): Promise<Result<"wrong_state">> {
  await assertAdmin();
  const row = await threadById(threadId);
  if (!row || !(await programByApplication(row.applicationId))) return notFound;
  const updated = await db()
    .update(programThreads)
    .set({ state: to })
    .where(and(eq(programThreads.id, threadId), eq(programThreads.state, from)))
    .returning({ id: programThreads.id });
  return updated.length ? { ok: true } : { ok: false, error: "wrong_state" };
}

export const resolveThread = (threadId: string) => setThreadState(threadId, "open", "resolved");
export const reopenThread = (threadId: string) => setThreadState(threadId, "resolved", "open");
