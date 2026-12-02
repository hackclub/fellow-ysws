import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { programExits, programMessages, programThreads } from "@/db/schema";
import { encrypt } from "@/lib/crypto";
import { lockUser } from "@/lib/locks";
import { programFor, type Program } from "./membership";
import { cleanText, LIMITS, type MilestoneState, type ThreadKind } from "./shared";
import { exitReasonBinding, messagesOf, milestonesOf, newMessage, summarize, threadById, threadsOf, type ThreadSummary } from "./store";

// Team side of the program CRM. Access always comes from programFor(userId), never from a
// client-supplied application id, and is checked again on every write.

export type TeamResult<E extends string = string> = { ok: true } | { ok: false; error: E | "not_in_program" | "invalid"; message?: string };

/** What the team sees of a milestone: never who confirmed it, never the internal paid note. */
export type TeamMilestone = {
  id: string;
  title: string;
  goal: string;
  amountCents: number | null;
  state: MilestoneState;
};

export type PortalProgram = {
  applicationId: string;
  role: "founder" | "partner";
  left: { at: Date } | null;
  milestones: TeamMilestone[];
  threads: ThreadSummary[];
};

export async function portalProgram(userId: string): Promise<PortalProgram | null> {
  const program = await programFor(userId);
  if (!program) return null;
  const [milestones, threads] = await Promise.all([milestonesOf(program.applicationId), threadsOf([program.applicationId])]);
  return {
    applicationId: program.applicationId,
    role: program.role,
    left: program.exit ? { at: program.exit.at } : null,
    milestones: milestones.map((m) => ({ id: m.id, title: m.title, goal: m.goal, amountCents: m.amountCents, state: m.state })),
    threads: threads.get(program.applicationId) ?? [],
  };
}

const KINDS: readonly ThreadKind[] = ["meeting", "resource"];

export async function openRequest(
  userId: string,
  kind: unknown,
  rawBody: unknown,
): Promise<{ ok: true; threadId: string } | { ok: false; error: "not_in_program" | "team_left" | "invalid"; message?: string }> {
  if (!KINDS.includes(kind as ThreadKind)) return { ok: false, error: "invalid", message: "pick a request type" };
  const body = cleanText(rawBody, "a message", LIMITS.message);
  if (!body.ok) return { ok: false, error: "invalid", message: body.error };
  const program = await programFor(userId);
  if (!program) return { ok: false, error: "not_in_program" };
  if (program.exit) return { ok: false, error: "team_left" };
  const threadId = randomUUID();
  const now = new Date();
  await db().transaction(async (tx) => {
    await tx.insert(programThreads).values({
      id: threadId,
      applicationId: program.applicationId,
      kind: kind as ThreadKind,
      openedByUserId: userId,
      lastTeamMessageAt: now,
      teamReadAt: now,
      createdAt: now,
    });
    await tx.insert(programMessages).values(newMessage(threadId, userId, "team", body.value, now));
  });
  return { ok: true, threadId };
}

/** The thread if this user's team owns it, else null. */
async function ownThread(userId: string, threadId: string) {
  const [program, row] = await Promise.all([programFor(userId), threadById(threadId)]);
  if (!program || !row || row.applicationId !== program.applicationId) return null;
  return { program, row };
}

export type TeamThread = {
  program: Program & { role: "founder" | "partner" };
  thread: ThreadSummary;
  messages: { id: string; fromTeam: boolean; authorName: string; body: string; createdAt: Date }[];
};

/** A request thread for a team member. Opening it marks admin replies read for the team. */
export async function teamThread(userId: string, threadId: string): Promise<TeamThread | null> {
  const own = await ownThread(userId, threadId);
  if (!own) return null;
  const now = new Date();
  await db().update(programThreads).set({ teamReadAt: now }).where(eq(programThreads.id, threadId));
  const messages = await messagesOf(threadId);
  const opener = messages.find((m) => m.authorUserId === own.row.openedByUserId)?.authorName ?? "(no name)";
  return {
    program: own.program,
    thread: summarize({ ...own.row, teamReadAt: now }, opener),
    // Admins speak as the program team; their names and Slack status stay on the admin side.
    messages: messages.map((m) => ({
      id: m.id,
      fromTeam: m.authorRole === "team",
      authorName: m.authorRole === "team" ? m.authorName : "Fellows Fund team",
      body: m.body,
      createdAt: m.createdAt,
    })),
  };
}

/** A team reply. Reopens a resolved thread so admins see it again. */
export async function replyAsTeam(userId: string, threadId: string, rawBody: unknown): Promise<TeamResult<"closed">> {
  const body = cleanText(rawBody, "a reply", LIMITS.message);
  if (!body.ok) return { ok: false, error: "invalid", message: body.error };
  const own = await ownThread(userId, threadId);
  if (!own) return { ok: false, error: "not_in_program" };
  if (own.program.exit || own.row.state === "closed") return { ok: false, error: "closed" };
  const now = new Date();
  await db().transaction(async (tx) => {
    await tx.insert(programMessages).values(newMessage(threadId, userId, "team", body.value, now));
    await tx
      .update(programThreads)
      .set({ lastTeamMessageAt: now, teamReadAt: now, state: "open" })
      .where(and(eq(programThreads.id, threadId), ne(programThreads.state, "closed")));
  });
  return { ok: true };
}

/**
 * The founder takes the whole team out of the program. Needs a reason and the acknowledgement.
 * Closes every thread; milestones freeze (admins can still record owed payouts).
 */
export async function leaveProgram(userId: string, rawReason: unknown, acknowledged: unknown): Promise<TeamResult<"not_founder" | "already_left">> {
  const program = await programFor(userId);
  if (!program) return { ok: false, error: "not_in_program" };
  if (program.role !== "founder" || program.founderUserId !== userId) return { ok: false, error: "not_founder" };
  const reason = cleanText(rawReason, "a reason", LIMITS.reason);
  if (!reason.ok) return { ok: false, error: "invalid", message: reason.error };
  if (acknowledged !== true) return { ok: false, error: "invalid", message: "tick the box to confirm you understand" };
  if (program.exit) return { ok: false, error: "already_left" };
  const now = new Date();
  return db().transaction(async (tx) => {
    await lockUser(tx, userId);
    const inserted = await tx
      .insert(programExits)
      .values({
        applicationId: program.applicationId,
        founderUserId: userId,
        reasonEnc: encrypt(reason.value, exitReasonBinding(program.applicationId)),
        acknowledgedAt: now,
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: programExits.applicationId });
    if (!inserted.length) return { ok: false as const, error: "already_left" as const };
    await tx.update(programThreads).set({ state: "closed" }).where(eq(programThreads.applicationId, program.applicationId));
    return { ok: true as const };
  });
}
