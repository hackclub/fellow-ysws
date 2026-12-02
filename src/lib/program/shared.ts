// Pure program-CRM rules shared by forms (client) and the server.

export type MilestoneState = "open" | "hit" | "paid";
export type ThreadKind = "meeting" | "resource";
export type ThreadState = "open" | "resolved" | "closed";

export const LIMITS = { title: 120, goal: 2000, note: 5000, message: 5000, reason: 2000, paidNote: 1000 } as const;

export const THREAD_KIND_LABEL: Record<ThreadKind, string> = {
  meeting: "Meeting request",
  resource: "Resource / connection request",
};

export const THREAD_STATE_LABEL: Record<ThreadState, string> = {
  open: "Open",
  resolved: "Resolved",
  closed: "Closed",
};

export const MILESTONE_STATE_LABEL: Record<MilestoneState, string> = {
  open: "Open",
  hit: "Hit",
  paid: "Paid",
};

/** What the founder must tick to leave the program. */
export const EXIT_ACKNOWLEDGEMENT = "I understand I cannot unship this project or ship it anywhere else.";

/** Trimmed text, or an error message when blank or too long. */
export function cleanText(raw: unknown, label: string, max: number): { ok: true; value: string } | { ok: false; error: string } {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return { ok: false, error: `add ${label}` };
  if (value.length > max) return { ok: false, error: `keep ${label} under ${max} characters` };
  return { ok: true, value };
}

/**
 * Parses a dollar amount like "200", "$1,250.50" into cents.
 * Blank means no amount (an unpaid milestone): returns null. Anything else invalid: "invalid".
 */
export function parseDollars(raw: unknown): number | null | "invalid" {
  const s = typeof raw === "string" ? raw.trim().replace(/^\$/, "").replace(/,/g, "") : "";
  if (!s) return null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return "invalid";
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export function formatDollars(cents: number): string {
  const whole = Math.floor(cents / 100);
  const rest = cents % 100;
  return `$${whole.toLocaleString("en-US")}${rest ? `.${String(rest).padStart(2, "0")}` : ""}`;
}

/** Why an admin reply did or didn't reach Slack, in admin-facing words. */
export function slackStatusText(status: "sent" | "skipped" | "failed" | null, detail: string | null): string | null {
  if (!status) return null;
  if (status === "sent") {
    const n = detail?.startsWith("not_reached:") ? Number(detail.slice("not_reached:".length)) : 0;
    return n ? `sent to slack · ${n} member${n === 1 ? "" : "s"} not reached (no slack id)` : "sent to slack";
  }
  if (status === "failed") return `slack delivery failed${detail ? ` (${detail})` : ""}`;
  const reasons: Record<string, string> = {
    not_configured: "slack isn't set up on this server",
    sender_not_token_owner: "another admin's reply (only the token owner's replies go to slack)",
    no_member_slack_ids: "nobody on the team has a slack id",
    team_left: "the team left the program",
  };
  return `not sent to slack: ${reasons[detail ?? ""] ?? detail ?? "skipped"}`;
}
