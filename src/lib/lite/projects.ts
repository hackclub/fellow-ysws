import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { db, type Db } from "@/db";
import { liteProjects } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/crypto";
import { fetchHackatimeId, fetchProjects, HackatimeUnavailableError } from "@/lib/hackatime";
import type { Tx } from "@/lib/locks";
import { claimedBefore } from "@/lib/prototypes/hours";
import { claimsOf } from "@/lib/prototypes/service";
import { liteKey, lockParticipant, projectBinding } from "./keys";
import { getParticipant } from "./participants";

type Conn = Db | Tx;

export const MAX_PROJECTS = 5;
export const NAME_MAX = 80;
export const DESCRIPTION_MAX = 2000;

export type ProjectInput = { name?: string; description?: string; hackatimeProject?: string };
export type ProjectErrors = Partial<Record<keyof ProjectInput | "form", string>>;

export type ProjectView = {
  id: string;
  slug: string;
  name: string;
  description: string;
  hackatimeProject: string;
  hackatimeId: string;
  hidden: boolean;
  createdAt: Date;
};

type Row = typeof liteProjects.$inferSelect;

export function projectView(row: Row): ProjectView {
  return {
    id: row.id,
    slug: row.slug,
    name: decrypt<string>(row.nameEnc, projectBinding("name_enc", row.id)),
    description: decrypt<string>(row.descriptionEnc, projectBinding("description_enc", row.id)),
    hackatimeProject: decrypt<string>(row.hackatimeProjectEnc, projectBinding("hackatime_project_enc", row.id)),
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

/**
 * Creates a solo project linked to one of the participant's own Hackatime projects. The link is
 * read from Hackatime with their own token, can't be one they already use in Lite, and can't be
 * one they have claimed hours on in Fellows Fund (read only: Fund's records are never changed).
 */
export async function createProject(user: { id: string }, input: ProjectInput, hackatimeToken: string | null): Promise<CreateResult> {
  if (!(await getParticipant(user.id))) return { ok: false, errors: { form: "join fellows lite first" } };
  const text = validateText(input);
  const chosen = (input.hackatimeProject ?? "").trim();
  const errors: ProjectErrors = text.ok ? {} : { ...text.errors };
  if (!chosen) errors.hackatimeProject = "pick the hackatime project you're building this in";
  if (!text.ok || !chosen) return { ok: false, errors };
  if (!hackatimeToken) return { ok: false, errors: { hackatimeProject: "connect hackatime, then pick your project" } };

  let hackatimeId: string | null;
  try {
    const projects = await fetchProjects(hackatimeToken);
    if (!projects.some((p) => p.name === chosen)) {
      return { ok: false, errors: { hackatimeProject: "that isn't one of your hackatime projects" } };
    }
    hackatimeId = await fetchHackatimeId(hackatimeToken);
  } catch (e) {
    if (!(e instanceof HackatimeUnavailableError)) throw e;
    return { ok: false, errors: { form: "hackatime can't be reached right now. try again in a minute" } };
  }
  if (!hackatimeId) return { ok: false, errors: { form: "hackatime can't be reached right now. try again in a minute" } };

  const claims = await claimsOf(db(), user.id);
  if (claimedBefore(claims, hackatimeId, chosen) > 0) return { ok: false, errors: { hackatimeProject: FUND_CLAIMED } };

  const id = randomUUID();
  const hackatimeKey = liteKey("hackatime-project", `${hackatimeId}|${chosen.trim()}`);
  return db().transaction(async (tx): Promise<CreateResult> => {
    await lockParticipant(tx, user.id);
    const mine = await tx.select({ id: liteProjects.id, key: liteProjects.hackatimeKey }).from(liteProjects).where(eq(liteProjects.userId, user.id));
    if (mine.some((p) => p.key === hackatimeKey)) {
      return { ok: false, errors: { hackatimeProject: "you already have a project linked to that hackatime project" } };
    }
    if (mine.length >= MAX_PROJECTS) return { ok: false, errors: { form: `you can have up to ${MAX_PROJECTS} projects` } };
    await tx.insert(liteProjects).values({
      id,
      userId: user.id,
      slug: slugFor(text.name),
      nameEnc: encrypt(text.name, projectBinding("name_enc", id)),
      descriptionEnc: encrypt(text.description, projectBinding("description_enc", id)),
      hackatimeProjectEnc: encrypt(chosen, projectBinding("hackatime_project_enc", id)),
      hackatimeIdEnc: encrypt(hackatimeId, projectBinding("hackatime_id_enc", id)),
      hackatimeKey,
    });
    return { ok: true, id };
  });
}

export type UpdateResult = { ok: true } | { ok: false; errors: ProjectErrors };

/** Only the owner edits. The Hackatime link is not editable. */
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
