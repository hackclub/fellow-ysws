import "server-only";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { applicationMembers, applications, programExits, users } from "@/db/schema";
import { decrypt } from "@/lib/crypto";
import { piiBinding, type UserPii } from "@/lib/auth/session";
import type { TeamRole } from "@/lib/teams/service";

// A team is in the program when its live project application is approved. Approved applications
// are never superseded, so the application id is a stable anchor for solo founders and teams alike.

export type ProgramMember = { userId: string; role: TeamRole; name: string; slackId: string | null };

export type Program = {
  applicationId: string;
  founderUserId: string;
  /** Founder first, then partners by name. As frozen on the application. */
  members: ProgramMember[];
  selectedAt: Date | null;
  exit: { at: Date; founderUserId: string; adminSeenAt: Date | null } | null;
};

const inProgram = and(
  eq(applications.status, "approved"),
  eq(applications.kind, "project"),
  isNull(applications.supersededById),
);

export async function peopleOf(userIds: string[]): Promise<Map<string, { name: string; slackId: string | null }>> {
  if (!userIds.length) return new Map();
  const rows = await db().select({ id: users.id, piiEnc: users.piiEnc }).from(users).where(inArray(users.id, userIds));
  return new Map(
    rows.map((r) => {
      const pii = decrypt<UserPii>(r.piiEnc, piiBinding(r.id));
      return [r.id, { name: pii.name ?? pii.hcId, slackId: pii.slackId || null }];
    }),
  );
}

async function load(app: { id: string; userId: string; finalDecidedAt: Date | null; decidedAt: Date | null }): Promise<Program> {
  const [rows, [exit]] = await Promise.all([
    db()
      .select({ userId: applicationMembers.userId, role: applicationMembers.role })
      .from(applicationMembers)
      .where(eq(applicationMembers.applicationId, app.id)),
    db().select().from(programExits).where(eq(programExits.applicationId, app.id)).limit(1),
  ]);
  const people = await peopleOf(rows.map((r) => r.userId));
  const members = rows
    .map((r) => ({ ...r, name: people.get(r.userId)?.name ?? "(no name)", slackId: people.get(r.userId)?.slackId ?? null }))
    .sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === "founder" ? -1 : 1));
  return {
    applicationId: app.id,
    founderUserId: app.userId,
    members,
    selectedAt: app.finalDecidedAt ?? app.decidedAt,
    exit: exit ? { at: exit.createdAt, founderUserId: exit.founderUserId, adminSeenAt: exit.adminSeenAt } : null,
  };
}

const appColumns = {
  id: applications.id,
  userId: applications.userId,
  finalDecidedAt: applications.finalDecidedAt,
  decidedAt: applications.decidedAt,
};

/** The program this user is a member of (founder or partner), if any. The latest one wins. */
export async function programFor(userId: string): Promise<(Program & { role: TeamRole }) | null> {
  const [row] = await db()
    .select({ ...appColumns, role: applicationMembers.role })
    .from(applicationMembers)
    .innerJoin(applications, eq(applications.id, applicationMembers.applicationId))
    .where(and(eq(applicationMembers.userId, userId), inProgram))
    .orderBy(desc(applications.createdAt))
    .limit(1);
  if (!row) return null;
  return { ...(await load(row)), role: row.role };
}

/** The program anchored on this application, or null for aid, undecided or rejected applications. */
export async function programByApplication(applicationId: string): Promise<Program | null> {
  if (!/^[0-9a-f-]{36}$/i.test(applicationId)) return null;
  const [row] = await db()
    .select(appColumns)
    .from(applications)
    .where(and(eq(applications.id, applicationId), inProgram))
    .limit(1);
  return row ? load(row) : null;
}
