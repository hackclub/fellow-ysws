import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { db, type Db } from "@/db";
import { liteParticipants, liteProjects } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/crypto";
import { fetchHackatimeId, fetchProjects, HackatimeUnavailableError } from "@/lib/hackatime";
import { MAX_PICKED_PROJECTS, pickedNames } from "@/lib/hackatime-shared";
import type { Tx } from "@/lib/locks";
import { linkedMore } from "@/lib/metrics/grants";
import { claimedBefore, type Claim } from "@/lib/prototypes/hours";
import { claimsOf } from "@/lib/prototypes/service";
import { liteKey, lockParticipant, projectBinding } from "./keys";
import { getParticipant } from "./participants";
import type { LiteState } from "./state";

type Conn = Db | Tx;

export const MAX_PROJECTS = 5;
export const NAME_MAX = 80;
export const DESCRIPTION_MAX = 2000;

/** `hackatimeProjects` is every Hackatime project ticked; `hackatimeProject` alone still works for one. */
export type ProjectInput = { name?: string; description?: string; hackatimeProject?: string; hackatimeProjects?: string[] };
export type ProjectErrors = Partial<Record<"name" | "description" | "hackatimeProject" | "form", string>>;

/** A Hackatime project a Lite project is built in. Only time logged from `since` on is ever read. */
export type HackatimeLink = { name: string; since: Date };

export type ProjectView = {
  id: string;
  slug: string;
  name: string;
  description: string;
  /** The Hackatime project it's built in, or all of them ("a, b") when there are several. */
  hackatimeProject: string;
  /** Each Hackatime project it's built in, oldest link first. Their time is counted together. */
  hackatimeProjects: string[];
  hackatimeId: string;
  hidden: boolean;
  createdAt: Date;
};

type Row = typeof liteProjects.$inferSelect;

/** A link as stored. One made when the project was created has no `since`: it counts from the project's own start. */
type StoredLink = { name: string; since?: string };

function storedLinks(row: Pick<Row, "id" | "hackatimeProjectEnc">): StoredLink[] {
  const stored = decrypt<string | StoredLink[]>(row.hackatimeProjectEnc, projectBinding("hackatime_project_enc", row.id));
  return typeof stored === "string" ? [{ name: stored }] : stored;
}

/**
 * The Hackatime projects a Lite project is built in. A project with one link stores just its name;
 * more are kept as a list, and the ones linked after the project was created say when.
 */
export function hackatimeLinks(row: Pick<Row, "id" | "hackatimeProjectEnc" | "createdAt">): HackatimeLink[] {
  return storedLinks(row).map((l) => ({ name: l.name, since: l.since ? new Date(l.since) : row.createdAt }));
}

function encryptLinks(projectId: string, links: StoredLink[]): string {
  return encrypt(links.length === 1 && !links[0].since ? links[0].name : links, projectBinding("hackatime_project_enc", projectId));
}

const linkKey = (hackatimeId: string, name: string) => liteKey("hackatime-project", `${hackatimeId}|${name.trim()}`);

/** The key of every Hackatime project these Lite projects are linked to, so none is linked twice. */
function linkedKeys(rows: Row[]): Set<string> {
  const keys = new Set<string>();
  for (const row of rows) {
    const hackatimeId = decrypt<string>(row.hackatimeIdEnc, projectBinding("hackatime_id_enc", row.id));
    // The first link's key is stored on the row; it is taken as it is, whatever it was made from.
    keys.add(row.hackatimeKey);
    for (const link of hackatimeLinks(row)) keys.add(linkKey(hackatimeId, link.name));
  }
  return keys;
}

export function projectView(row: Row): ProjectView {
  const names = hackatimeLinks(row).map((l) => l.name);
  return {
    id: row.id,
    slug: row.slug,
    name: decrypt<string>(row.nameEnc, projectBinding("name_enc", row.id)),
    description: decrypt<string>(row.descriptionEnc, projectBinding("description_enc", row.id)),
    hackatimeProject: names.join(", "),
    hackatimeProjects: names,
    hackatimeId: decrypt<string>(row.hackatimeIdEnc, projectBinding("hackatime_id_enc", row.id)),
    hidden: !!row.hiddenAt,
    createdAt: row.createdAt,
  };
}

function validateText(input: ProjectInput): { ok: true; name: string; description: string } | { ok: false; errors: ProjectErrors } {
  const name = (input.name ?? "").trim();
  const description = (input.description ?? "").trim();
  const errors: ProjectErrors = {};
  if (!name) errors.name = "give your project a name";
  else if (name.length > NAME_MAX) errors.name = `keep the name under ${NAME_MAX} characters`;
  if (!description) errors.description = "say what you're building";
  else if (description.length > DESCRIPTION_MAX) errors.description = `keep the description under ${DESCRIPTION_MAX} characters`;
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, name, description };
}

function slugFor(name: string) {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${base || "project"}-${randomBytes(3).toString("hex")}`;
}

export async function listProjects(userId: string, conn: Conn = db()): Promise<ProjectView[]> {
  const rows = await conn.select().from(liteProjects).where(eq(liteProjects.userId, userId)).orderBy(asc(liteProjects.createdAt));
  return rows.map(projectView);
}

/** The owner's project, or null when it doesn't exist or belongs to someone else. */
export async function ownedProject(userId: string, projectId: string, conn: Conn = db()): Promise<Row | null> {
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) return null;
  const [row] = await conn
    .select()
    .from(liteProjects)
    .where(and(eq(liteProjects.id, projectId), eq(liteProjects.userId, userId)))
    .limit(1);
  return row ?? null;
}

export type CreateResult = { ok: true; id: string } | { ok: false; errors: ProjectErrors };

export const FUND_CLAIMED = "this project's hours are already counted in fellows fund, so it can't be used here";

const UNREACHABLE = "hackatime can't be reached right now. try again in a minute";

/**
 * Checks that these are the participant's own Hackatime projects, read with their own token, and
 * that none has hours claimed in Fellows Fund (read only: Fund's records are never changed).
 */
async function readLinks(userId: string, names: string[], hackatimeToken: string): Promise<{ ok: true; hackatimeId: string } | { ok: false; errors: ProjectErrors }> {
  const one = names.length === 1;
  let hackatimeId: string | null;
  try {
    const projects = await fetchProjects(hackatimeToken);
    const unknown = names.find((name) => !projects.some((p) => p.name === name));
    if (unknown !== undefined) {
      return { ok: false, errors: { hackatimeProject: one ? "that isn't one of your hackatime projects" : `${unknown} isn't one of your hackatime projects` } };
    }
    hackatimeId = await fetchHackatimeId(hackatimeToken);
  } catch (e) {
    if (!(e instanceof HackatimeUnavailableError)) throw e;
    return { ok: false, errors: { form: UNREACHABLE } };
  }
  if (!hackatimeId) return { ok: false, errors: { form: UNREACHABLE } };
  const claims = await claimsOf(db(), userId);
  const claimed = names.find((name) => claimedBefore(claims, hackatimeId, name) > 0);
  if (claimed !== undefined) return { ok: false, errors: { hackatimeProject: one ? FUND_CLAIMED : `${claimed}: ${FUND_CLAIMED}` } };
  return { ok: true, hackatimeId };
}

const alreadyLinked = (name: string, one: boolean) =>
  one ? "you already have a project linked to that hackatime project" : `you already have a project linked to ${name}`;

/**
 * Creates a solo project linked to one or more of the participant's own Hackatime projects, whose
 * time is counted together. Each link is read from Hackatime with their own token, can't be one
 * they already use in Lite, and can't be one they have claimed hours on in Fellows Fund.
 */
export async function createProject(user: { id: string }, input: ProjectInput, hackatimeToken: string | null): Promise<CreateResult> {
  if (!(await getParticipant(user.id))) return { ok: false, errors: { form: "join fellows lite first" } };
  const text = validateText(input);
  const chosen = pickedNames(input.hackatimeProjects?.length ? input.hackatimeProjects : [input.hackatimeProject]);
  const errors: ProjectErrors = text.ok ? {} : { ...text.errors };
  if (!chosen.length) errors.hackatimeProject = "pick the hackatime project you're building this in";
  else if (chosen.length > MAX_PICKED_PROJECTS) errors.hackatimeProject = `pick up to ${MAX_PICKED_PROJECTS} hackatime projects`;
  if (!text.ok || errors.hackatimeProject) return { ok: false, errors };
  if (!hackatimeToken) return { ok: false, errors: { hackatimeProject: "connect hackatime, then pick your project" } };

  const read = await readLinks(user.id, chosen, hackatimeToken);
  if (!read.ok) return read;
  const { hackatimeId } = read;

  const id = randomUUID();
  return db().transaction(async (tx): Promise<CreateResult> => {
    await lockParticipant(tx, user.id);
    const mine = await tx.select().from(liteProjects).where(eq(liteProjects.userId, user.id));
    const taken = linkedKeys(mine);
    const clash = chosen.find((name) => taken.has(linkKey(hackatimeId, name)));
    if (clash !== undefined) return { ok: false, errors: { hackatimeProject: alreadyLinked(clash, chosen.length === 1) } };
    if (mine.length >= MAX_PROJECTS) return { ok: false, errors: { form: `you can have up to ${MAX_PROJECTS} projects` } };
    await tx.insert(liteProjects).values({
      id,
      userId: user.id,
      slug: slugFor(text.name),
      nameEnc: encrypt(text.name, projectBinding("name_enc", id)),
      descriptionEnc: encrypt(text.description, projectBinding("description_enc", id)),
      hackatimeProjectEnc: encryptLinks(id, chosen.map((name) => ({ name }))),
      hackatimeIdEnc: encrypt(hackatimeId, projectBinding("hackatime_id_enc", id)),
      hackatimeKey: linkKey(hackatimeId, chosen[0]),
    });
    await linkedMore(user.id, tx);
    // A new project is what they came to work on: the garage shows it.
    await tx.update(liteParticipants).set({ activeProjectId: id }).where(eq(liteParticipants.userId, user.id));
    return { ok: true, id };
  });
}

/** Seconds the owner has claimed in Fellows Fund on any of the Hackatime projects this one is built in. */
export function fundClaimed(claims: Claim[], view: Pick<ProjectView, "hackatimeId" | "hackatimeProjects">): number {
  return view.hackatimeProjects.reduce((sum, name) => sum + claimedBefore(claims, view.hackatimeId, name), 0);
}

export type UpdateResult = { ok: true } | { ok: false; errors: ProjectErrors };

export type LinkResult = { ok: true; added: string[] } | { ok: false; errors: ProjectErrors };

/**
 * Links more of the owner's Hackatime projects to a project they already have. Time on a new link
 * counts from now on, the same as a new project's. A link is never removed: days already counted
 * or paid were read from it.
 */
export async function addHackatimeLinks(user: { id: string }, projectId: string, picked: string[], hackatimeToken: string | null, now: Date = new Date()): Promise<LinkResult> {
  const row = await ownedProject(user.id, projectId);
  if (!row) return { ok: false, errors: { form: "that isn't your project" } };
  const chosen = pickedNames(picked);
  if (!chosen.length) return { ok: false, errors: { hackatimeProject: "pick the hackatime project to link" } };
  if (!hackatimeToken) return { ok: false, errors: { hackatimeProject: "connect hackatime, then pick your project" } };
  const read = await readLinks(user.id, chosen, hackatimeToken);
  if (!read.ok) return read;
  // Every link on a project is on one Hackatime account: the one it was created with.
  if (read.hackatimeId !== decrypt<string>(row.hackatimeIdEnc, projectBinding("hackatime_id_enc", row.id))) {
    return { ok: false, errors: { form: "this project was started with a different hackatime account. connect that one to link more to it" } };
  }
  return db().transaction(async (tx): Promise<LinkResult> => {
    await lockParticipant(tx, user.id);
    const mine = await tx.select().from(liteProjects).where(eq(liteProjects.userId, user.id));
    const current = mine.find((p) => p.id === row.id);
    if (!current) return { ok: false, errors: { form: "that isn't your project" } };
    const taken = linkedKeys(mine);
    const clash = chosen.find((name) => taken.has(linkKey(read.hackatimeId, name)));
    if (clash !== undefined) return { ok: false, errors: { hackatimeProject: alreadyLinked(clash, chosen.length === 1) } };
    const links = storedLinks(current);
    if (links.length + chosen.length > MAX_PICKED_PROJECTS) {
      return { ok: false, errors: { hackatimeProject: `a project can be linked to up to ${MAX_PICKED_PROJECTS} hackatime projects` } };
    }
    await tx
      .update(liteProjects)
      .set({ hackatimeProjectEnc: encryptLinks(current.id, [...links, ...chosen.map((name) => ({ name, since: now.toISOString() }))]) })
      .where(and(eq(liteProjects.id, current.id), eq(liteProjects.userId, user.id)));
    await linkedMore(user.id, tx);
    return { ok: true, added: chosen };
  });
}

/** Only the owner edits. Hackatime links are added with `addHackatimeLinks`, never changed here. */
export async function updateProject(user: { id: string }, projectId: string, input: ProjectInput): Promise<UpdateResult> {
  const row = await ownedProject(user.id, projectId);
  if (!row) return { ok: false, errors: { form: "that isn't your project" } };
  const text = validateText(input);
  if (!text.ok) return text;
  await db()
    .update(liteProjects)
    .set({
      nameEnc: encrypt(text.name, projectBinding("name_enc", row.id)),
      descriptionEnc: encrypt(text.description, projectBinding("description_enc", row.id)),
    })
    .where(and(eq(liteProjects.id, row.id), eq(liteProjects.userId, user.id)));
  return { ok: true };
}

/** Hides or shows the project's public page. Takes effect on the next request. */
export async function setProjectHidden(user: { id: string }, projectId: string, hidden: boolean): Promise<boolean> {
  const row = await ownedProject(user.id, projectId);
  if (!row) return false;
  await db()
    .update(liteProjects)
    .set({ hiddenAt: hidden ? (row.hiddenAt ?? new Date()) : null })
    .where(and(eq(liteProjects.id, row.id), eq(liteProjects.userId, user.id)));
  return true;
}

/**
 * The project the garage shows. In order: the owned project a link asked for (`override`), the one
 * the participant chose if they still own it, the one with the most recent recorded day, the
 * newest. Null when they have no project. `state.projects` is the participant's own, oldest first.
 */
export function activeProject(state: LiteState, override?: string | null): Row | null {
  const own = (id: string | null | undefined) => (id ? (state.projects.find((p) => p.id === id) ?? null) : null);
  const chosen = own(override) ?? own(state.participant.activeProjectId);
  if (chosen) return chosen;
  let best: Row | null = null;
  let bestDay = "";
  // Newest first, so a tie on the day, or no days at all, goes to the newest project.
  for (const p of [...state.projects].reverse()) {
    const last = state.daysOf(p.id).at(-1)?.day ?? "";
    if (!best || last > bestDay) [best, bestDay] = [p, last];
  }
  return best;
}

/** Remembers which project the participant's garage shows. False when the project isn't theirs. */
export async function setActiveProject(user: { id: string }, projectId: string): Promise<boolean> {
  const row = await ownedProject(user.id, projectId);
  if (!row) return false;
  const updated = await db().update(liteParticipants).set({ activeProjectId: row.id }).where(eq(liteParticipants.userId, user.id)).returning({ userId: liteParticipants.userId });
  return updated.length > 0;
}
