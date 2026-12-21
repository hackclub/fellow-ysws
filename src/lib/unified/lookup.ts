import "server-only";
import { normalizeCodeUrl } from "@/lib/applications/shared";
import { env } from "@/lib/env";

/**
 * Asks the unified database (an Airtable base of everyone's past Hack Club projects) whether an
 * email has a record. Read-only, with its own token: see docs/airtable.md.
 *
 * Only a well-formed, empty answer means "new". Anything that goes wrong is "unavailable", so an
 * outage can never hand out financial aid (openspec/changes/auto-aid-for-newcomers/design.md).
 */
export type NewcomerLookup = "new" | "known" | "unavailable";

/** Short, because this runs while someone is signing in. */
const TIMEOUT_MS = 4_000;

type UnifiedConfig = { api: string; pat: string; base: string; table: string; emailField: string; codeUrlField: string; programField: string | null };

/** The answer, and for someone known the program their record names (when one could be read). */
export type PersonLookup = { result: NewcomerLookup; program: string | null };

export function unifiedConfig(): UnifiedConfig | null {
  const e = env();
  if (!e.UNIFIED_PAT_TOKEN || !e.UNIFIED_APP_NAME || !e.UNIFIED_TABLE_NAME) return null;
  return {
    api: e.AIRTABLE_API_URL.replace(/\/$/, ""),
    pat: e.UNIFIED_PAT_TOKEN,
    base: e.UNIFIED_APP_NAME,
    table: e.UNIFIED_TABLE_NAME,
    emailField: e.UNIFIED_EMAIL_FIELD,
    codeUrlField: e.UNIFIED_CODE_URL_FIELD,
    programField: e.UNIFIED_PROGRAM_FIELD ?? null,
  };
}

/** The email as it's matched: trimmed and lowercased. Null when there's nothing to match. */
export function normalizeEmail(email: string | null | undefined): string | null {
  const clean = email?.trim().toLowerCase();
  return clean ? clean : null;
}

/** An Airtable formula matching exactly this email. The email is escaped: it's the person's own text. */
export function emailFormula(field: string, email: string): string {
  const escaped = email.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `LOWER(TRIM({${field}})) = '${escaped}'`;
}

const PROGRAM_MAX = 80;

/**
 * A program name out of an Airtable cell: text, or the first entry of a list (a lookup or
 * multi-select). Linked-record cells hold record ids, which aren't names, so those give nothing.
 */
export function programName(cell: unknown): string | null {
  const first = Array.isArray(cell) ? cell[0] : cell;
  if (typeof first !== "string") return null;
  const name = first.replace(/\s+/g, " ").trim();
  if (!name || /^rec[A-Za-z0-9]{14}$/.test(name)) return null;
  return name.length > PROGRAM_MAX ? `${name.slice(0, PROGRAM_MAX - 1)}…` : name;
}

export async function lookupEmail(email: string | null | undefined): Promise<NewcomerLookup> {
  return (await lookupPerson(email)).result;
}

export async function lookupPerson(email: string | null | undefined): Promise<PersonLookup> {
  const unavailable: PersonLookup = { result: "unavailable", program: null };
  const config = unifiedConfig();
  const clean = normalizeEmail(email);
  if (!config || !clean) return unavailable;

  const url = new URL(`${config.api}/v0/${encodeURIComponent(config.base)}/${encodeURIComponent(config.table)}`);
  url.searchParams.set("filterByFormula", emailFormula(config.emailField, clean));
  url.searchParams.set("maxRecords", "1");
  url.searchParams.append("fields[]", config.emailField);
  if (config.programField) url.searchParams.append("fields[]", config.programField);

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${config.pat}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (res.status !== 200) return unavailable;
    const body = (await res.json()) as { records?: unknown } | null;
    if (!body || !Array.isArray(body.records)) return unavailable;
    if (body.records.length === 0) return { result: "new", program: null };
    const fields = (body.records[0] as { fields?: Record<string, unknown> } | null)?.fields;
    return { result: "known", program: config.programField ? programName(fields?.[config.programField]) : null };
  } catch {
    return unavailable;
  }
}

// --- Has this repository already been shipped to a Hack Club program? ---

/** `clear`: no record has this repository. `taken`: one does. `unavailable`: the question couldn't be answered. */
export type RepoLookup = { result: "clear" | "taken" | "unavailable"; program: string | null };

/** How a repository is compared: its canonical URL without the scheme, lowercased. Null when it isn't a repository URL. */
export function repoKey(codeUrl: string | null | undefined): string | null {
  const repo = typeof codeUrl === "string" ? normalizeCodeUrl(codeUrl) : null;
  return repo ? repo.replace(/^https?:\/\//, "").toLowerCase() : null;
}

/**
 * An Airtable formula for every record whose code URL contains this repository's key. It's loose on
 * purpose (it also finds "you/app-2" for "you/app"): `sameRepo` decides which of them really match.
 */
export function repoFormula(field: string, key: string): string {
  const escaped = key.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `FIND('${escaped}', LOWER({${field}})) > 0`;
}

/** Whether a code URL as someone typed it into Airtable names the repository with this key. */
export function sameRepo(candidate: unknown, key: string): boolean {
  return typeof candidate === "string" && repoKey(candidate) === key;
}

/** One page is asked for. A repository would need over 100 look-alikes for a real match to be missed. */
const REPO_PAGE = 100;

export async function lookupRepo(codeUrl: string | null | undefined): Promise<RepoLookup> {
  const unavailable: RepoLookup = { result: "unavailable", program: null };
  const config = unifiedConfig();
  const key = repoKey(codeUrl);
  if (!config || !key) return unavailable;

  const url = new URL(`${config.api}/v0/${encodeURIComponent(config.base)}/${encodeURIComponent(config.table)}`);
  url.searchParams.set("filterByFormula", repoFormula(config.codeUrlField, key));
  url.searchParams.set("pageSize", String(REPO_PAGE));
  url.searchParams.append("fields[]", config.codeUrlField);
  if (config.programField) url.searchParams.append("fields[]", config.programField);

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${config.pat}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (res.status !== 200) return unavailable;
    const body = (await res.json()) as { records?: unknown } | null;
    if (!body || !Array.isArray(body.records)) return unavailable;
    for (const record of body.records) {
      const fields = (record as { fields?: Record<string, unknown> } | null)?.fields;
      if (!sameRepo(fields?.[config.codeUrlField], key)) continue;
      return { result: "taken", program: config.programField ? programName(fields?.[config.programField]) : null };
    }
    return { result: "clear", program: null };
  } catch {
    return unavailable;
  }
}

/** What someone is told when their repository is already in the unified database. */
export function repoTakenMessage(program: string | null): string {
  return program
    ? `this project was already submitted to ${program}. submit something you haven't shipped to a hack club program`
    : "this project was already submitted to another hack club program. submit something you haven't shipped before";
}

/**
 * The error for a submitted code URL, or null when it can be submitted. `own` are repositories this
 * team already had approved here: one of those is never looked up, so shipping it again works. When
 * the unified database can't answer, the submit goes through.
 */
export async function repoTakenError(codeUrl: string, own: readonly (string | null | undefined)[] = []): Promise<string | null> {
  const key = repoKey(codeUrl);
  if (!key || own.some((o) => repoKey(o) === key)) return null;
  const found = await lookupRepo(codeUrl);
  return found.result === "taken" ? repoTakenMessage(found.program) : null;
}
