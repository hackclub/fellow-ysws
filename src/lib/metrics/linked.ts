import "server-only";
import { and, asc, eq, isNotNull, isNull, notInArray } from "drizzle-orm";
import { db, type Db } from "@/db";
import { applicationMembers, applications, funnelEvents, liteProjects, programBans, programExits, shipContributions, ships, teamMembers, type Program } from "@/db/schema";
import { contentBinding } from "@/lib/applications/service";
import { hackatimeProjectNames, type PartnerProjectContent, type ProjectContent } from "@/lib/applications/shared";
import { decrypt } from "@/lib/crypto";
import { hackatimeLinks } from "@/lib/lite/projects";
import type { Tx } from "@/lib/locks";
import { contributionProjects } from "@/lib/prototypes/service";
import { memberContentBinding, partnerProjectBinding } from "@/lib/teams/service";

type Conn = Db | Tx;

/** A Hackatime project someone linked to a program, and when its time starts to count for metrics. */
export type LinkedProject = { program: Program; name: string; since: Date };

/** An application that ended: its people's Fund projects aren't read any more. */
const OVER = ["rejected_cut", "rejected_fraud"] as const;

/**
 * Every Hackatime project a person has linked, and nothing else of theirs. Lite projects count from
 * when each was linked. Fund ones count from their first Fund sign-in or their application, whichever
 * is earlier. Someone banned, cut or whose team left has no Fund projects here.
 */
export async function linkedProjects(userId: string, conn: Conn = db()): Promise<LinkedProject[]> {
  const lite = await conn.select().from(liteProjects).where(eq(liteProjects.userId, userId)).orderBy(asc(liteProjects.createdAt));
  const out: LinkedProject[] = lite.flatMap((row) => hackatimeLinks(row).map((l) => ({ program: "lite" as const, ...l })));
  return [...out, ...(await fundProjects(userId, conn))];
}

async function fundProjects(userId: string, conn: Conn): Promise<LinkedProject[]> {
  const [ban] = await conn.select({ userId: programBans.userId }).from(programBans).where(eq(programBans.userId, userId)).limit(1);
  if (ban) return [];
  const going = and(isNull(applications.supersededById), notInArray(applications.status, [...OVER]), isNull(programExits.applicationId));
  const own = await conn
    .select({ id: applications.id, kind: applications.kind, contentEnc: applications.contentEnc, createdAt: applications.createdAt })
    .from(applications)
    .leftJoin(programExits, eq(programExits.applicationId, applications.id))
    .where(and(eq(applications.userId, userId), going));
  const submitted = await conn
    .select({ applicationId: applications.id, contentEnc: applicationMembers.contentEnc, createdAt: applications.createdAt })
    .from(applicationMembers)
    .innerJoin(applications, eq(applications.id, applicationMembers.applicationId))
    .leftJoin(programExits, eq(programExits.applicationId, applications.id))
    .where(and(eq(applicationMembers.userId, userId), isNotNull(applicationMembers.contentEnc), going));
  const contributed = await conn
    .select({ c: shipContributions, createdAt: applications.createdAt })
    .from(shipContributions)
    .innerJoin(ships, eq(ships.id, shipContributions.shipId))
    .innerJoin(applications, eq(applications.id, ships.applicationId))
    .leftJoin(programExits, eq(programExits.applicationId, applications.id))
    .where(and(eq(shipContributions.userId, userId), going));
  // A partner's project saved on a team that hasn't applied yet. Once it has, the frozen copy above says whether it still counts.
  const saved = await conn
    .select({ id: teamMembers.id, projectEnc: teamMembers.projectEnc, savedAt: teamMembers.projectSavedAt })
    .from(teamMembers)
    .leftJoin(applications, eq(applications.teamId, teamMembers.teamId))
    .where(and(eq(teamMembers.userId, userId), isNull(teamMembers.releasedAt), isNotNull(teamMembers.projectEnc), isNull(applications.id)));

  const names = new Set<string>();
  const dates: Date[] = [];
  for (const a of own) {
    dates.push(a.createdAt);
    if (a.kind === "project") for (const n of hackatimeProjectNames(decrypt<ProjectContent>(a.contentEnc, contentBinding(a.id)))) names.add(n);
  }
  for (const m of submitted) {
    dates.push(m.createdAt);
    for (const n of hackatimeProjectNames(decrypt<PartnerProjectContent>(m.contentEnc!, memberContentBinding(m.applicationId, userId)))) names.add(n);
  }
  for (const s of contributed) {
    dates.push(s.createdAt);
    for (const p of contributionProjects(s.c)) names.add(p.name);
  }
  for (const s of saved) {
    dates.push(s.savedAt!);
    for (const n of hackatimeProjectNames(decrypt<PartnerProjectContent>(s.projectEnc!, partnerProjectBinding(s.id)))) names.add(n);
  }
  if (!names.size) return [];
  const [first] = await conn
    .select({ at: funnelEvents.createdAt })
    .from(funnelEvents)
    .where(and(eq(funnelEvents.userId, userId), eq(funnelEvents.step, "signed_in"), eq(funnelEvents.program, "fund")))
    .orderBy(asc(funnelEvents.createdAt))
    .limit(1);
  if (first) dates.push(first.at);
  const since = new Date(Math.min(...dates.map((d) => d.getTime())));
  return [...names].map((name) => ({ program: "fund" as const, name, since }));
}
