import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, isNull, max, or } from "drizzle-orm";
import { db, type Db } from "@/db";
import { applicationMembers, applications, programExits, shipContributions, ships, shipSubmissions, users } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/crypto";
import { piiBinding, type UserPii } from "@/lib/auth/session";
import { contentBinding, hackatimeIdBinding } from "@/lib/applications/service";
import {
  validateShip,
  type ApplicationKind,
  type PartnerProjectContent,
  type ProjectContent,
  type ShipContent,
  type ShipErrors,
  type ShipInput,
  type ShipStatus,
} from "@/lib/applications/shared";
import { fetchHackatimeId, fetchProjects, HackatimeUnavailableError } from "@/lib/hackatime";
import { listProjectNames, MAX_PICKED_PROJECTS, pickedNames } from "@/lib/hackatime-shared";
import { lockUser, type Tx } from "@/lib/locks";
import { cleanupScreenshot, prepareScreenshot } from "@/lib/screenshots/resolve";
import { SCREENSHOT_REQUIRED } from "@/lib/screenshots/upload";
import { memberContentBinding, memberHackatimeBinding } from "@/lib/teams/service";
import { hackatimePicks, screenshotConfirmError } from "@/lib/applications/shared";
import { repoTakenError } from "@/lib/unified/lookup";
import { linkedMore } from "@/lib/metrics/grants";
import { availableSeconds, claimedBefore, minimumSeconds, shareOut, totalsOf, type Claim, type ProjectHours } from "./hours";

// An accepted team's ships (openspec/changes/weekly-ships). The founder writes each ship; every
// member adds their own Hackatime hours; the founder splits them. Submitted ships are permanent
// (the database refuses to delete or rewrite them).
//   draft --submit--> submitted --approve--> approved (synced, one record per member with hours)
//                        |  ^ \--reject---> rejected (final; the team ships again)
//            needs_changes --/  (founder edits and resubmits the same number)

type Conn = Db | Tx;
type AppRow = typeof applications.$inferSelect;
type ShipRow = typeof ships.$inferSelect;
type ContributionRow = typeof shipContributions.$inferSelect;

export const shipContentBinding = (id: string) => ({ table: "ships", column: "content_enc", rowId: id });
export const shipMessageBinding = (id: string) => ({ table: "ships", column: "message_enc", rowId: id });
export const shipJustificationBinding = (id: string) => ({ table: "ships", column: "justification_enc", rowId: id });
export const contributionProjectBinding = (shipId: string, userId: string) => ({
  table: "ship_contributions",
  column: "project_enc",
  rowId: `${shipId}:${userId}`,
});
export const contributionHackatimeBinding = (shipId: string, userId: string) => ({
  table: "ship_contributions",
  column: "hackatime_id_enc",
  rowId: `${shipId}:${userId}`,
});

/**
 * The Hackatime projects in a member's part of a ship, each with its own hours. A part with one
 * project stores just its name, and the row's numbers are that project's.
 */
export function contributionProjects(c: ContributionRow): ProjectHours[] {
  const stored = decrypt<string | ProjectHours[]>(c.projectEnc, contributionProjectBinding(c.shipId, c.userId));
  if (typeof stored !== "string") return stored;
  return [{ name: stored, loggedSeconds: c.loggedSeconds, claimedSeconds: c.claimedSeconds, putInSeconds: c.putInSeconds }];
}

/** What a contribution row holds for these projects: the names and each one's hours, and the totals. */
function contributionValues(shipId: string, userId: string, projects: ProjectHours[]) {
  const totals = totalsOf(projects);
  return {
    projectEnc: encrypt(projects.length === 1 ? projects[0].name : projects, contributionProjectBinding(shipId, userId)),
    loggedSeconds: totals.loggedSeconds,
    claimedSeconds: projects.length === 1 ? projects[0].claimedSeconds : totals.claimedSeconds,
    putInSeconds: totals.putInSeconds,
  };
}
export const reviewMessageBinding = (id: string) => ({ table: "ship_reviews", column: "message_enc", rowId: id });
export const reviewJustificationBinding = (id: string) => ({ table: "ship_reviews", column: "justification_enc", rowId: id });

/** Statuses the founder can still edit, and members can still add hours to. */
export const OPEN: readonly ShipStatus[] = ["draft", "needs_changes"];
/** Statuses Airtable already has the application's own project for (its hours are claimed). */
const SYNCED_APPLICATION_STATUSES = ["interview", "approved", "rejected_cut"] as const;

const EMPTY_CONTENT: ShipContent = { codeUrl: "", playableUrl: "", description: "" };

// --- Team ------------------------------------------------------------------------------------

export type TeamMember = { userId: string; role: "founder" | "partner"; name: string };

type Team = { app: AppRow; members: TeamMember[]; exited: boolean };

/** The latest approved, live application this user is on (founder or partner), if any. */
async function acceptedApplicationOf(conn: Conn, userId: string): Promise<AppRow | null> {
  const [row] = await conn
    .select({ app: applications })
    .from(applications)
    .leftJoin(applicationMembers, and(eq(applicationMembers.applicationId, applications.id), eq(applicationMembers.userId, userId)))
    .where(
      and(
        eq(applications.status, "approved"),
        isNull(applications.supersededById),
        or(eq(applications.userId, userId), isNotNull(applicationMembers.userId)),
      ),
    )
    .orderBy(desc(applications.createdAt))
    .limit(1);
  return row?.app ?? null;
}

async function teamOf(conn: Conn, app: AppRow): Promise<Team> {
  const [rows, [exit]] = await Promise.all([
    conn
      .select({ userId: applicationMembers.userId, role: applicationMembers.role, piiEnc: users.piiEnc })
      .from(applicationMembers)
      .innerJoin(users, eq(users.id, applicationMembers.userId))
      .where(eq(applicationMembers.applicationId, app.id)),
    conn.select({ id: programExits.applicationId }).from(programExits).where(eq(programExits.applicationId, app.id)).limit(1),
  ]);
  const members = rows.map((r) => ({
    userId: r.userId,
    role: r.role,
    name: decrypt<UserPii>(r.piiEnc, piiBinding(r.userId)).name ?? "(no name)",
  }));
  // Older solo applications may have no member row for the founder.
  if (!members.some((m) => m.userId === app.userId)) {
    const [f] = await conn.select().from(users).where(eq(users.id, app.userId));
    members.push({ userId: app.userId, role: "founder", name: f ? (decrypt<UserPii>(f.piiEnc, piiBinding(f.id)).name ?? "(no name)") : "(no name)" });
  }
  members.sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === "founder" ? -1 : 1));
  return { app, members, exited: !!exit };
}

// --- Claimed hours ----------------------------------------------------------------------------

/**
 * Everything this person has already claimed: their own application projects (as founder) and
 * "everyone pays" partner projects that went to Airtable, plus their hours in approved ships.
 */
export async function claimsOf(conn: Conn, userId: string): Promise<Claim[]> {
  const [apps, partnerRows, shipRows] = await Promise.all([
    conn
      .select()
      .from(applications)
      .where(
        and(
          eq(applications.userId, userId),
          eq(applications.kind, "project"),
          inArray(applications.status, [...SYNCED_APPLICATION_STATUSES]),
        ),
      ),
    conn
      .select({ member: applicationMembers })
      .from(applicationMembers)
      .innerJoin(applications, eq(applications.id, applicationMembers.applicationId))
      .where(
        and(
          eq(applicationMembers.userId, userId),
          isNotNull(applicationMembers.contentEnc),
          inArray(applications.status, [...SYNCED_APPLICATION_STATUSES]),
        ),
      ),
    conn
      .select({ c: shipContributions })
      .from(shipContributions)
      .innerJoin(ships, eq(ships.id, shipContributions.shipId))
      .where(and(eq(shipContributions.userId, userId), eq(ships.status, "approved"))),
  ]);
  return [
    // One claim for each Hackatime project picked, so none of them can be counted again.
    ...apps.flatMap((a) => {
      const hackatimeId = a.hackatimeIdEnc ? decrypt<string>(a.hackatimeIdEnc, hackatimeIdBinding(a.id)) : null;
      const content = decrypt<ProjectContent>(a.contentEnc, contentBinding(a.id));
      return hackatimePicks(content, a.hackatimeSecondsSnapshot ?? 0).map((p): Claim => ({ hackatimeId, project: p.name, seconds: p.seconds, source: "application" }));
    }),
    ...partnerRows.flatMap(({ member: m }) => {
      const hackatimeId = m.hackatimeIdEnc ? decrypt<string>(m.hackatimeIdEnc, memberHackatimeBinding(m.applicationId, m.userId)) : null;
      const content = decrypt<PartnerProjectContent>(m.contentEnc!, memberContentBinding(m.applicationId, m.userId));
      return hackatimePicks(content, m.hackatimeSecondsSnapshot ?? 0).map((p): Claim => ({ hackatimeId, project: p.name, seconds: p.seconds, source: "partner_fee" }));
    }),
    ...shipRows.flatMap(({ c }) => {
      const hackatimeId = decrypt<string>(c.hackatimeIdEnc, contributionHackatimeBinding(c.shipId, c.userId));
      return contributionProjects(c).map((p): Claim => ({ hackatimeId, project: p.name, seconds: p.putInSeconds, source: "ship" }));
    }),
  ];
}

// --- Views ------------------------------------------------------------------------------------

export type ContributionView = {
  userId: string;
  name: string;
  /** The Hackatime project, or all of them in a sentence ("a, b and c") when several were put in. */
  project: string;
  /** Each Hackatime project put in, with its own hours. `availableSeconds` follows the same rule as the total. */
  projects: (ProjectHours & { availableSeconds: number })[];
  hackatimeId: string;
  loggedSeconds: number;
  /** Claimed when this ship's hours were read (frozen at submit). */
  claimedSeconds: number;
  /** What could go in: for an open ship, recomputed now; for a submitted one, as at submit. */
  availableSeconds: number;
  putInSeconds: number;
  readAt: Date;
  airtable: { recordId: string; syncedAt: Date } | null;
};

export type ShipView = {
  id: string;
  applicationId: string;
  number: number | null;
  status: ShipStatus;
  content: ShipContent;
  savedAt: Date;
  submittedAt: Date | null;
  reviewedAt: Date | null;
  /** The needs-changes note or rejection message (never the internal justification). */
  message: string | null;
  contributions: ContributionView[];
  totalSeconds: number;
};

function contributionView(c: ContributionRow, name: string, projects: ContributionView["projects"]): ContributionView {
  return {
    userId: c.userId,
    name,
    project: listProjectNames(projects.map((p) => p.name)),
    projects,
    hackatimeId: decrypt<string>(c.hackatimeIdEnc, contributionHackatimeBinding(c.shipId, c.userId)),
    loggedSeconds: c.loggedSeconds,
    claimedSeconds: c.claimedSeconds,
    availableSeconds: projects.reduce((sum, p) => sum + p.availableSeconds, 0),
    putInSeconds: c.putInSeconds,
    readAt: c.readAt,
    airtable: c.airtableRecordId && c.airtableSyncedAt ? { recordId: c.airtableRecordId, syncedAt: c.airtableSyncedAt } : null,
  };
}

/** Loads ships with their contributions. Open ships get their available hours recomputed now. */
export async function shipViews(conn: Conn, rows: ShipRow[], names: Map<string, string>): Promise<ShipView[]> {
  if (!rows.length) return [];
  const contributions = await conn.select().from(shipContributions).where(inArray(shipContributions.shipId, rows.map((r) => r.id)));
  const claimCache = new Map<string, Claim[]>();
  const claims = async (userId: string) => {
    if (!claimCache.has(userId)) claimCache.set(userId, await claimsOf(conn, userId));
    return claimCache.get(userId)!;
  };
  const out: ShipView[] = [];
  for (const r of rows) {
    const cs: ContributionView[] = [];
    for (const c of contributions.filter((x) => x.shipId === r.id)) {
      const open = OPEN.includes(r.status);
      const id = decrypt<string>(c.hackatimeIdEnc, contributionHackatimeBinding(c.shipId, c.userId));
      const mine = open ? await claims(c.userId) : [];
      const projects = contributionProjects(c).map((p) => ({
        ...p,
        availableSeconds: availableSeconds(p.loggedSeconds, open ? claimedBefore(mine, id, p.name) : p.claimedSeconds),
      }));
      cs.push(contributionView(c, names.get(c.userId) ?? "(no name)", projects));
    }
    cs.sort((a, b) => a.name.localeCompare(b.name));
    out.push({
      id: r.id,
      applicationId: r.applicationId,
      number: r.number,
      status: r.status,
      content: decrypt<ShipContent>(r.contentEnc, shipContentBinding(r.id)),
      savedAt: r.savedAt,
      submittedAt: r.submittedAt,
      reviewedAt: r.reviewedAt,
      message:
        (r.status === "needs_changes" || r.status === "rejected") && r.messageEnc
          ? decrypt<string>(r.messageEnc, shipMessageBinding(r.id))
          : null,
      contributions: cs,
      totalSeconds: cs.reduce((s, c) => s + c.putInSeconds, 0),
    });
  }
  return out;
}

export type PortalShips = {
  applicationId: string;
  kind: ApplicationKind;
  role: "founder" | "partner";
  /** The team left the program: history only. */
  exited: boolean;
  members: TeamMember[];
  founderName: string;
  teamSize: number;
  minimumSeconds: number;
  /** The draft, or the ship that needs changes. Partners get it without content. */
  working: ShipView | null;
  /** A ship is waiting for review, so the working draft can't be submitted yet. */
  inReview: boolean;
  /** The number the working ship will get (or has). */
  nextNumber: number;
  /** Every submitted ship, newest first. */
  history: ShipView[];
};

/** What the portal shows this user about their team's ships, or null if they're not on an accepted team. */
export async function portalShips(userId: string): Promise<PortalShips | null> {
  const app = await acceptedApplicationOf(db(), userId);
  if (!app) return null;
  const team = await teamOf(db(), app);
  const role = app.userId === userId ? "founder" : "partner";
  const rows = await db().select().from(ships).where(eq(ships.applicationId, app.id)).orderBy(desc(ships.number));
  const names = new Map(team.members.map((m) => [m.userId, m.name]));
  const views = await shipViews(db(), rows, names);
  const needsChanges = views.find((v) => v.status === "needs_changes") ?? null;
  const draft = views.find((v) => v.status === "draft") ?? null;
  let working = needsChanges ?? draft;
  if (working && role === "partner") {
    // Partners see their own hours, and the reviewer's note on a ship that needs changes.
    working = {
      ...working,
      content: needsChanges ? working.content : EMPTY_CONTENT,
      contributions: working.contributions.filter((c) => c.userId === userId),
    };
  }
  const maxNumber = Math.max(0, ...views.map((v) => v.number ?? 0));
  return {
    applicationId: app.id,
    kind: app.kind,
    role,
    exited: team.exited,
    members: team.members,
    founderName: team.members.find((m) => m.role === "founder")?.name.split(/\s+/)[0] || "your founder",
    teamSize: team.members.length,
    minimumSeconds: minimumSeconds(team.members.length),
    working,
    inReview: views.some((v) => v.status === "submitted"),
    nextNumber: needsChanges?.number ?? maxNumber + 1,
    history: views.filter((v) => v.status !== "draft"),
  };
}

// --- Writes -----------------------------------------------------------------------------------

type Refusal = "not_accepted" | "exited" | "not_founder" | "in_review" | "screenshot_required";

export const SHIP_REFUSED: Record<Exclude<Refusal, "screenshot_required">, string> = {
  not_accepted: "only accepted teams can ship",
  exited: "your team left the program, so it can't ship anymore",
  not_founder: "only your founder can edit and submit the team's ship",
  in_review: "a ship is still under review. you can keep editing this draft and submit it once that review is done",
};

const refused = (r: Refusal): { ok: false; errors: ShipErrors } => ({
  ok: false,
  errors: r === "screenshot_required" ? { screenshot: SCREENSHOT_REQUIRED } : { form: SHIP_REFUSED[r] },
});

/**
 * The repositories this team already had approved here: the project on its accepted application,
 * each partner's own project, and its approved ships. Their records are in the unified database, so
 * shipping one of them again is never looked up there.
 */
async function approvedRepos(conn: Conn, app: AppRow): Promise<string[]> {
  const [partners, shipped] = await Promise.all([
    conn
      .select({ userId: applicationMembers.userId, contentEnc: applicationMembers.contentEnc })
      .from(applicationMembers)
      .where(and(eq(applicationMembers.applicationId, app.id), isNotNull(applicationMembers.contentEnc))),
    conn
      .select({ id: ships.id, contentEnc: ships.contentEnc })
      .from(ships)
      .where(and(eq(ships.applicationId, app.id), eq(ships.status, "approved"))),
  ]);
  return [
    ...(app.kind === "project" ? [decrypt<ProjectContent>(app.contentEnc, contentBinding(app.id)).codeUrl] : []),
    ...partners.map((m) => decrypt<PartnerProjectContent>(m.contentEnc!, memberContentBinding(app.id, m.userId)).codeUrl),
    ...shipped.map((s) => decrypt<ShipContent>(s.contentEnc, shipContentBinding(s.id)).codeUrl),
  ].filter(Boolean);
}

/** The team and whether this user may write to it. */
async function writableTeam(conn: Conn, userId: string, founderOnly: boolean): Promise<Team | Refusal> {
  const app = await acceptedApplicationOf(conn, userId);
  if (!app) return "not_accepted";
  const team = await teamOf(conn, app);
  if (!team.members.some((m) => m.userId === userId)) return "not_accepted";
  if (team.exited) return "exited";
  if (founderOnly && app.userId !== userId) return "not_founder";
  return team;
}

/** The ship that's being worked on (needs changes first, else the draft), created as a draft if missing. */
async function workingShip(tx: Tx, applicationId: string): Promise<ShipRow> {
  const open = await tx
    .select()
    .from(ships)
    .where(and(eq(ships.applicationId, applicationId), inArray(ships.status, ["draft", "needs_changes"])))
    .for("update");
  const found = open.find((s) => s.status === "needs_changes") ?? open.find((s) => s.status === "draft");
  if (found) return found;
  // A new draft starts from the latest ship's content, ready to update.
  const [latest] = await tx
    .select()
    .from(ships)
    .where(and(eq(ships.applicationId, applicationId), isNotNull(ships.number)))
    .orderBy(desc(ships.number))
    .limit(1);
  const content = latest ? decrypt<ShipContent>(latest.contentEnc, shipContentBinding(latest.id)) : EMPTY_CONTENT;
  const id = randomUUID();
  const [row] = await tx
    .insert(ships)
    .values({ id, applicationId, status: "draft", contentEnc: encrypt(content, shipContentBinding(id)), savedAt: new Date() })
    .returning();
  return row;
}

/** Reads what's logged on each of these Hackatime projects, by name. All of them have to be the person's own. */
async function readHackatime(token: string | null, names: string[]): Promise<{ ok: true; logged: Map<string, number>; hackatimeId: string } | { ok: false; errors: ShipErrors }> {
  if (!token) return { ok: false, errors: { hackatimeProject: "reconnect hackatime so we can confirm your hours, then try again" } };
  try {
    const [projects, id] = await Promise.all([fetchProjects(token), fetchHackatimeId(token)]);
    const logged = new Map<string, number>();
    for (const name of names) {
      const match = projects.find((p) => p.name.trim() !== "" && p.name === name);
      if (!match) {
        return { ok: false, errors: { hackatimeProject: names.length === 1 ? "that project isn't one of your hackatime projects" : `${name} isn't one of your hackatime projects` } };
      }
      logged.set(name, match.totalSeconds);
    }
    if (!id) return { ok: false, errors: { hackatimeProject: "we couldn't read your hackatime account. reconnect hackatime, then try again" } };
    return { ok: true, logged, hackatimeId: id };
  } catch (e) {
    if (e instanceof HackatimeUnavailableError) return { ok: false, errors: { hackatimeProject: e.message.toLowerCase() } };
    throw e;
  }
}

export type AddHoursResult = { ok: true; availableSeconds: number } | { ok: false; errors: ShipErrors };

/**
 * Adds (or refreshes) this member's hours on the team's working ship, from their own Hackatime.
 * They can put in one Hackatime project or several, and the hours on them are added together.
 * Runs in the member's own request, because only their token can confirm their hours.
 */
export async function addMyHours(user: { id: string }, picked: string | string[], token: string | null): Promise<AddHoursResult> {
  const pre = await writableTeam(db(), user.id, false);
  if (typeof pre === "string") return refused(pre);
  const names = pickedNames(typeof picked === "string" ? [picked] : picked);
  if (!names.length) return { ok: false, errors: { hackatimeProject: "pick a hackatime project" } };
  if (names.length > MAX_PICKED_PROJECTS) return { ok: false, errors: { hackatimeProject: `pick up to ${MAX_PICKED_PROJECTS} hackatime projects` } };
  const read = await readHackatime(token, names);
  if (!read.ok) return read;
  return db().transaction(async (tx) => {
    await lockUser(tx, user.id);
    const team = await writableTeam(tx, user.id, false);
    if (typeof team === "string") return refused(team);
    await tx.select({ id: applications.id }).from(applications).where(eq(applications.id, team.app.id)).for("update");
    const ship = await workingShip(tx, team.app.id);
    const claims = await claimsOf(tx, user.id);
    const current = names.map((name) => ({ name, loggedSeconds: read.logged.get(name)!, claimedSeconds: claimedBefore(claims, read.hackatimeId, name) }));
    const available = current.reduce((sum, p) => sum + availableSeconds(p.loggedSeconds, p.claimedSeconds), 0);
    const [existing] = await tx
      .select()
      .from(shipContributions)
      .where(and(eq(shipContributions.shipId, ship.id), eq(shipContributions.userId, user.id)));
    // First time in: everything available goes in, and the founder can lower it. A refresh keeps the
    // founder's amount, lowered if it's now above what's available.
    const putIn = existing ? Math.min(existing.putInSeconds, available) : available;
    const values = {
      ...contributionValues(ship.id, user.id, shareOut(current, putIn)),
      hackatimeIdEnc: encrypt(read.hackatimeId, contributionHackatimeBinding(ship.id, user.id)),
      readAt: new Date(),
    };
    if (existing) {
      await tx
        .update(shipContributions)
        .set(values)
        .where(and(eq(shipContributions.shipId, ship.id), eq(shipContributions.userId, user.id)));
    } else {
      await tx.insert(shipContributions).values({ shipId: ship.id, userId: user.id, ...values });
    }
    await linkedMore(user.id, tx);
    return { ok: true, availableSeconds: available } as AddHoursResult;
  });
}

export type SaveShipResult = { ok: true; status: ShipStatus; number: number | null } | { ok: false; errors: ShipErrors };

/**
 * Saves the founder's ship (content and hours split), and with `submit`, submits it for review.
 * Submitting re-reads the founder's own hours, rechecks every member's claimed hours, and needs
 * at least 10h per person on the team.
 */
export async function saveShip(
  user: { id: string },
  input: ShipInput,
  screenshot: File | null,
  split: Record<string, number>,
  opts: { submit: boolean; hackatimeToken?: string | null },
): Promise<SaveShipResult> {
  const pre = await writableTeam(db(), user.id, true);
  if (typeof pre === "string") return refused(pre);
  const checked = validateShip(input);
  if (!checked.ok) return checked;
  const content = checked.value;
  if (opts.submit) {
    const unconfirmed = screenshotConfirmError(input.ackScreenshot);
    if (unconfirmed) return { ok: false, errors: { ackScreenshot: unconfirmed } };
    // A repository that's already in the unified database can't be shipped, unless it's this team's
    // own. Drafts aren't asked about. If the unified database can't answer, the submit goes on.
    const taken = await repoTakenError(content.codeUrl, await approvedRepos(db(), pre.app));
    if (taken) return { ok: false, errors: { codeUrl: taken } };
  }

  // The founder's own hours are re-read on submit, so their part is current.
  let founderRead: { logged: Map<string, number>; hackatimeId: string } | null = null;
  if (opts.submit) {
    const [mine] = await db()
      .select({ c: shipContributions })
      .from(shipContributions)
      .innerJoin(ships, eq(ships.id, shipContributions.shipId))
      .where(
        and(
          eq(ships.applicationId, pre.app.id),
          inArray(ships.status, ["draft", "needs_changes"]),
          eq(shipContributions.userId, user.id),
        ),
      );
    if (mine) {
      const read = await readHackatime(opts.hackatimeToken ?? null, contributionProjects(mine.c).map((p) => p.name));
      if (!read.ok) return read;
      founderRead = { logged: read.logged, hackatimeId: read.hackatimeId };
    }
  }

  const prepared = await prepareScreenshot(screenshot);
  if (!prepared.ok) return { ok: false, errors: { screenshot: prepared.error } };
  const { uploaded } = prepared;

  return cleanupScreenshot(uploaded, () =>
    db().transaction(async (tx): Promise<SaveShipResult> => {
      await lockUser(tx, user.id);
      const team = await writableTeam(tx, user.id, true);
      if (typeof team === "string") return refused(team);
      // One writer per team at a time: submits, hours and reviews all lock the application row.
      await tx.select({ id: applications.id }).from(applications).where(eq(applications.id, team.app.id)).for("update");
      const ship = await workingShip(tx, team.app.id);
      if (opts.submit && ship.status === "draft") {
        const [waiting] = await tx
          .select({ id: ships.id })
          .from(ships)
          .where(and(eq(ships.applicationId, team.app.id), eq(ships.status, "submitted")));
        if (waiting) return refused("in_review");
      }
      const screenshotKey = uploaded ?? decrypt<ShipContent>(ship.contentEnc, shipContentBinding(ship.id)).screenshotKey;
      if (!screenshotKey) return refused("screenshot_required");

      // The split, checked against what each member has available right now.
      const contributions = await tx.select().from(shipContributions).where(eq(shipContributions.shipId, ship.id));
      const names = new Map(team.members.map((m) => [m.userId, m.name]));
      const splitFor: Record<string, string> = {};
      const plan: { c: ContributionRow; hackatimeId: string; projects: ProjectHours[] }[] = [];
      for (const c of contributions) {
        const fresh = founderRead && c.userId === user.id ? founderRead : null;
        const hackatimeId = fresh?.hackatimeId ?? decrypt<string>(c.hackatimeIdEnc, contributionHackatimeBinding(c.shipId, c.userId));
        const claims = await claimsOf(tx, c.userId);
        // Each project's hours as they stand now: the founder's re-read, everyone's claims rechecked.
        const current = contributionProjects(c).map((p) => ({
          name: p.name,
          loggedSeconds: fresh?.logged.get(p.name) ?? p.loggedSeconds,
          claimedSeconds: claimedBefore(claims, hackatimeId, p.name),
        }));
        const available = current.reduce((sum, p) => sum + availableSeconds(p.loggedSeconds, p.claimedSeconds), 0);
        const wanted = c.userId in split ? split[c.userId] : Math.min(c.putInSeconds, available);
        if (!Number.isInteger(wanted) || wanted < 0) splitFor[c.userId] = "enter 0 or more hours";
        else if (wanted > available) {
          splitFor[c.userId] = `${names.get(c.userId) ?? "this member"} only has ${(Math.floor((available / 3600) * 100) / 100).toFixed(2)}h available`;
        } else plan.push({ c, hackatimeId, projects: shareOut(current, wanted) });
      }
      // Checked in full before anything is written.
      if (Object.keys(splitFor).length) return { ok: false, errors: { splitFor } };
      const total = plan.reduce((sum, p) => sum + totalsOf(p.projects).putInSeconds, 0);
      const minimum = minimumSeconds(team.members.length);
      if (opts.submit && total < minimum) {
        return {
          ok: false,
          errors: { split: `this ship has ${(total / 3600).toFixed(1)}h of the ${minimum / 3600}h it needs (10h per person on the team)` },
        };
      }

      for (const p of plan) {
        await tx
          .update(shipContributions)
          .set({
            ...contributionValues(p.c.shipId, p.c.userId, p.projects),
            hackatimeIdEnc: encrypt(p.hackatimeId, contributionHackatimeBinding(p.c.shipId, p.c.userId)),
            ...(founderRead && p.c.userId === user.id ? { readAt: new Date() } : {}),
          })
          .where(and(eq(shipContributions.shipId, p.c.shipId), eq(shipContributions.userId, p.c.userId)));
      }

      const now = new Date();
      let number = ship.number;
      if (opts.submit && number === null) {
        const [{ n }] = await tx.select({ n: max(ships.number) }).from(ships).where(eq(ships.applicationId, team.app.id));
        number = (n ?? 0) + 1;
      }
      const status: ShipStatus = opts.submit ? "submitted" : ship.status;
      await tx
        .update(ships)
        .set({
          contentEnc: encrypt({ ...content, screenshotKey }, shipContentBinding(ship.id)),
          savedAt: now,
          ...(opts.submit
            ? { status, number, submittedAt: now, reviewedAt: null, reviewedByUserId: null, messageEnc: null, messageSeenAt: null }
            : {}),
        })
        .where(eq(ships.id, ship.id));
      if (opts.submit) {
        await tx.insert(shipSubmissions).values({ fundShipId: ship.id, seconds: total, submittedAt: now });
      }
      return { ok: true, status, number };
    }),
  );
}

export { acceptedApplicationOf, teamOf };
