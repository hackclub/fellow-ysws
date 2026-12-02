// Copy and templating for outreach DMs. Pure functions: no database, no Slack.

export type Recipient = { name: string | null; givenName?: string | null };
export type Links = { appUrl: string };

export const TEMPLATE_MAX = 3000;
export const PLACEHOLDERS = ["first_name", "name", "dashboard_url", "apply_url"] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];

/** Fixed copy for the DMs the platform sends on its own. The review update must never hint at the outcome. */
export const AUTOMATED_COPY = {
  welcome:
    "hey {first_name}! I'm super excited to see what you end up shipping. applications are still open and we're still looking for cool ideas to fund: {apply_url}",
  review_update: "hey {first_name}, there's an update on your dashboard: {dashboard_url}",
  stop_confirm: "got it, you won't get any more messages from me here.",
} as const;

export function firstName(r: Recipient): string {
  const given = r.givenName?.trim();
  if (given) return given;
  const first = r.name?.trim().split(/\s+/)[0];
  return first || "there";
}

function values(r: Recipient, links: Links): Record<Placeholder, string> {
  const base = links.appUrl.replace(/\/+$/, "");
  return {
    first_name: firstName(r),
    name: r.name?.trim() || firstName(r),
    dashboard_url: `${base}/submissions`,
    apply_url: `${base}/apply`,
  };
}

const TOKEN = /\{([^{}\s]*)\}/g;

export type TemplateError =
  | { code: "empty" }
  | { code: "too_long"; max: number }
  | { code: "unknown_placeholder"; names: string[] };

/** Checks an admin-written template. Returns null when it's fine. */
export function validateTemplate(template: string): TemplateError | null {
  if (!template.trim()) return { code: "empty" };
  if (template.length > TEMPLATE_MAX) return { code: "too_long", max: TEMPLATE_MAX };
  const unknown = [...template.matchAll(TOKEN)]
    .map((m) => m[1])
    .filter((n) => !(PLACEHOLDERS as readonly string[]).includes(n));
  if (unknown.length) return { code: "unknown_placeholder", names: [...new Set(unknown)] };
  return null;
}

export function templateErrorMessage(e: TemplateError): string {
  switch (e.code) {
    case "empty":
      return "Write a message first.";
    case "too_long":
      return `Keep it under ${e.max} characters.`;
    case "unknown_placeholder":
      return `Unknown placeholder: ${e.names.map((n) => `{${n}}`).join(", ")}. Use ${PLACEHOLDERS.map((p) => `{${p}}`).join(", ")}.`;
  }
}

/** Fills in placeholders for one recipient. Unknown placeholders are left as written. */
export function renderTemplate(template: string, r: Recipient, links: Links): string {
  const v = values(r, links);
  return template.replace(TOKEN, (whole, name: string) =>
    (PLACEHOLDERS as readonly string[]).includes(name) ? v[name as Placeholder] : whole,
  );
}
