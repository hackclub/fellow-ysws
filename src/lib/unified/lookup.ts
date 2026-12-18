import "server-only";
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

type UnifiedConfig = { api: string; pat: string; base: string; table: string; emailField: string; programField: string | null };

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
