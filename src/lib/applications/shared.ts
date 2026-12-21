// Pure application rules shared by the form (client) and the server.
import { z } from "zod";
import { MAX_PICKED_PROJECTS, pickedNames } from "@/lib/hackatime-shared";
import { SCREENSHOT_CONFIRM_ERROR, SCREENSHOT_CONFIRM_MISSING } from "@/lib/screenshots/upload";

export type ApplicationKind = "project" | "aid";
export type ApplicationStatus = "submitted" | "interview" | "approved" | "rejected_cut" | "rejected_malformed" | "rejected_fraud";

/** The one place internal statuses become applicant-facing words. */
export const APPLICANT_LABEL: Record<ApplicationStatus, string> = {
  submitted: "Under review",
  interview: "Interview",
  approved: "Accepted",
  rejected_cut: "Not accepted",
  rejected_malformed: "Needs changes",
  rejected_fraud: "Not accepted",
};

export const ADMIN_LABEL: Record<ApplicationStatus, string> = {
  submitted: "Pending",
  interview: "Interview",
  approved: "Approved",
  rejected_cut: "Rejected — cut",
  rejected_malformed: "Rejected — malformed",
  rejected_fraud: "Rejected — fraud",
};

/** One Hackatime project picked to pay with, and the time logged on it when it was read. */
export type HackatimePick = { name: string; seconds: number };

export type ProjectContent = {
  /** The Hackatime project picked. When several were, the first of them. */
  hackatimeProject: string;
  /** Every Hackatime project picked, when there was more than one. Their time is added together. */
  hackatimeProjects?: HackatimePick[];
  codeUrl: string;
  playableUrl: string;
  description: string;
  heardFrom: string;
  screenshotKey?: string;
  /** Absent on project applications submitted before the video was required. */
  videoUrl?: string;
};

/** A partner's own project in "each pays" mode: the project fields, without a video. */
export type PartnerProjectContent = {
  hackatimeProject: string;
  hackatimeProjects?: HackatimePick[];
  codeUrl: string;
  playableUrl: string;
  description: string;
  heardFrom: string;
  screenshotKey?: string;
};

/**
 * The Hackatime projects an application (or a partner's project) was paid with. With one project
 * its time is `totalSeconds`, the snapshot stored beside the content.
 */
export function hackatimePicks(content: Pick<ProjectContent, "hackatimeProject" | "hackatimeProjects">, totalSeconds: number): HackatimePick[] {
  return content.hackatimeProjects?.length ? content.hackatimeProjects : [{ name: content.hackatimeProject, seconds: totalSeconds }];
}

/** The names of the Hackatime projects picked, in the order they were picked. */
export function hackatimeProjectNames(content: Pick<ProjectContent, "hackatimeProject" | "hackatimeProjects">): string[] {
  return hackatimePicks(content, 0).map((p) => p.name);
}

/**
 * Puts the picked projects on validated content, each with the time read from Hackatime. With one
 * project the content is exactly as it always was.
 */
export function withPicks<T extends Pick<ProjectContent, "hackatimeProject" | "hackatimeProjects">>(content: T, picks: HackatimePick[]): T {
  const rest = { ...content, hackatimeProject: picks[0]?.name ?? content.hackatimeProject };
  delete rest.hackatimeProjects;
  return picks.length > 1 ? { ...rest, hackatimeProjects: picks } : rest;
}

/** Raw partner-project form input. `hackatimeProjects` is every project ticked; `hackatimeProject` alone still works for one. */
export type PartnerProjectInput = Partial<Record<Exclude<keyof PartnerProjectContent, "screenshotKey" | "hackatimeProjects">, string>> & {
  hackatimeProjects?: string[];
  /** Ticked under the screenshot field. Required on every save, and never stored. */
  ackScreenshot?: boolean;
};

export type PartnerProjectErrors = Partial<Record<Exclude<keyof PartnerProjectInput, "hackatimeProjects"> | "form" | "screenshot", string>>;

/**
 * The error for a project submitted without the screenshot confirmation, or undefined when it was
 * ticked. Every path that submits a project asks this, whether or not a new screenshot came with it.
 */
export function screenshotConfirmError(ackScreenshot: unknown): string | undefined {
  return ackScreenshot === true ? undefined : SCREENSHOT_CONFIRM_ERROR;
}

/**
 * Automatic aid (a team with someone new to Hack Club) asks for no reason and only the video
 * acknowledgement; self-reported aid has all of it. `applications.aid_basis` says which it was.
 */
export type AidContent = {
  videoUrl: string;
  aidReason?: string;
  heardFrom: string;
  acknowledgements: { newToHackClub?: true; onceOnly?: true; videoContents: true };
};

export type ApplicationContent = ProjectContent | AidContent;

/** Raw form input. Everything is a string or boolean so the client and server share it. */
export type ApplicationInput = {
  kind: ApplicationKind;
  hackatimeProject?: string;
  /** Every Hackatime project ticked. `hackatimeProject` alone still works for one. */
  hackatimeProjects?: string[];
  codeUrl?: string;
  playableUrl?: string;
  description?: string;
  heardFrom?: string;
  videoUrl?: string;
  aidReason?: string;
  ackNewToHackClub?: boolean;
  ackOnceOnly?: boolean;
  ackVideoContents?: boolean;
  /** Project applications: ticked under the screenshot field. Required on every submit, and never stored. */
  ackScreenshot?: boolean;
};

/** `team` is set when the team changed after the form loaded, so the founder can review it. */
export type FieldErrors = Partial<Record<Exclude<keyof ApplicationInput, "hackatimeProjects"> | "form" | "team" | "screenshot", string>>;

const GITHUB_REPO = /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]+?)(?:\.git)?\/?(?:[/?#].*)?$/;

/** Canonical https://github.com/owner/repo, or null if not a GitHub repository URL. */
export function normalizeGithubRepo(raw: string): string | null {
  const m = GITHUB_REPO.exec(raw.trim());
  if (!m || m[2] === "." || m[2] === "..") return null;
  return `https://github.com/${m[1]}/${m[2]}`;
}

/** One owner, group or repository name on GitLab and Codeberg. */
const REPO_SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;

/**
 * Canonical repository URL on an approved git host (GitHub, GitLab.com or Codeberg), or null.
 * GitLab projects can sit in nested groups, so its path runs up to the "/-/" that starts a sub-page.
 */
export function normalizeCodeUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "github.com") return normalizeGithubRepo(raw);
  if (host !== "gitlab.com" && host !== "codeberg.org") return null;

  let segments = u.pathname.split("/").filter(Boolean);
  if (host === "gitlab.com") {
    const subPage = segments.indexOf("-");
    if (subPage !== -1) segments = segments.slice(0, subPage);
  } else {
    segments = segments.slice(0, 2);
  }
  if (segments.length < 2) return null;
  segments[segments.length - 1] = segments[segments.length - 1].replace(/\.git$/, "");
  if (!segments.every((s) => REPO_SEGMENT.test(s))) return null;
  return `https://${host}/${segments.join("/")}`;
}

export function isHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return (u.protocol === "http:" || u.protocol === "https:") && u.hostname.includes(".");
  } catch {
    return false;
  }
}

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** Canonical https://www.youtube.com/watch?v=ID for watch, youtu.be, shorts and live URLs; else null. */
export function normalizeYouTubeUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com") {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else {
      const m = /^\/(?:shorts|live|embed)\/([^/]+)/.exec(u.pathname);
      id = m?.[1] ?? null;
    }
  }
  return id && YT_ID.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
}

const LIMITS = { description: 2000, aidReason: 3000, heardFrom: 300 } as const;

const text = (label: string, max: number) =>
  z
    .string({ error: `add ${label}` })
    .trim()
    .min(1, `add ${label}`)
    .max(max, `keep ${label} under ${max} characters`);

const videoUrl = z
  .string({ error: "add your video link" })
  .trim()
  .min(1, "add your video link")
  .transform((v, ctx) => {
    const yt = normalizeYouTubeUrl(v);
    if (!yt) ctx.addIssue({ code: "custom", message: "use a youtube link, with the video set to unlisted" });
    return yt ?? v;
  });

const projectFields = {
  hackatimeProject: z.string({ error: "pick a hackatime project" }).trim().min(1, "pick a hackatime project"),
  codeUrl: z
    .string({ error: "add a code url" })
    .trim()
    .min(1, "add a code url")
    .transform((v, ctx) => {
      const repo = normalizeCodeUrl(v);
      if (!repo)
        ctx.addIssue({
          code: "custom",
          message: "the code url must be a github, gitlab or codeberg repository, like https://github.com/you/project",
        });
      return repo ?? v;
    }),
  playableUrl: z
    .string({ error: "add a playable url" })
    .trim()
    .min(1, "add a playable url")
    .refine(isHttpUrl, "the playable url must be a link starting with http:// or https://"),
  description: text("a description", LIMITS.description),
  heardFrom: text("how you heard about us", LIMITS.heardFrom),
};

const TOO_MANY_PROJECTS = `pick up to ${MAX_PICKED_PROJECTS} hackatime projects`;

/** The projects a form picked: the ticked list, or the single name older callers send. */
function namesFrom(input: { hackatimeProject?: string; hackatimeProjects?: string[] }): string[] {
  return pickedNames(input.hackatimeProjects?.length ? input.hackatimeProjects : [input.hackatimeProject]);
}

const projectSchema = z.object({ kind: z.literal("project"), ...projectFields, videoUrl });

const partnerProjectSchema = z.object(projectFields);

const mustAck = (msg: string) => z.literal(true, { error: msg });

const aidSchema = z.object({
  kind: z.literal("aid"),
  videoUrl,
  aidReason: text("why you're asking for aid", LIMITS.aidReason),
  heardFrom: text("how you heard about us", LIMITS.heardFrom),
  ackNewToHackClub: mustAck("confirm that aid is for people new to hack club"),
  ackOnceOnly: mustAck("confirm that you understand aid is once only"),
  ackVideoContents: mustAck("confirm what your video covers"),
});

/** The aid path for a team that gets aid automatically: no reason to give, nothing to promise about being new. */
const autoAidSchema = z.object({
  kind: z.literal("aid"),
  videoUrl,
  heardFrom: text("how you heard about us", LIMITS.heardFrom),
  ackVideoContents: mustAck("confirm what your video covers"),
});

export type ValidApplication =
  | { kind: "project"; content: ProjectContent }
  | { kind: "aid"; content: AidContent };

export function validateApplication(
  input: ApplicationInput,
  /** `autoAid`: the team gets aid automatically, so the aid path asks for less. No effect on the project path. */
  { autoAid = false }: { autoAid?: boolean } = {},
): { ok: true; value: ValidApplication } | { ok: false; errors: FieldErrors } {
  const schema = input.kind === "aid" ? (autoAid ? autoAidSchema : aidSchema) : projectSchema;
  const names = namesFrom(input);
  const parsed = schema.safeParse({ ...input, hackatimeProject: names[0] });
  if (!parsed.success || (input.kind === "project" && names.length > MAX_PICKED_PROJECTS)) {
    const errors: FieldErrors = {};
    for (const issue of parsed.error?.issues ?? []) {
      const key = (issue.path[0] as keyof FieldErrors | undefined) ?? "form";
      errors[key] ??= issue.message;
    }
    if (input.kind === "project" && names.length > MAX_PICKED_PROJECTS) errors.hackatimeProject ??= TOO_MANY_PROJECTS;
    return { ok: false, errors };
  }
  const d = parsed.data;
  if (d.kind === "project") {
    const { kind, ...content } = d;
    // The time on each is read from Hackatime by the caller, which is what fills it in.
    return { ok: true, value: { kind, content: withPicks(content, names.map((name) => ({ name, seconds: 0 }))) } };
  }
  if (autoAid) {
    return {
      ok: true,
      value: { kind: "aid", content: { videoUrl: d.videoUrl, heardFrom: d.heardFrom, acknowledgements: { videoContents: true } } },
    };
  }
  return {
    ok: true,
    value: {
      kind: "aid",
      content: {
        videoUrl: d.videoUrl,
        aidReason: (d as z.infer<typeof aidSchema>).aidReason,
        heardFrom: d.heardFrom,
        acknowledgements: { newToHackClub: true, onceOnly: true, videoContents: true },
      },
    },
  };
}

/** Validates a partner's own project (same rules as the founder's project fields, no video). */
export function validatePartnerProject(
  input: PartnerProjectInput,
): { ok: true; value: PartnerProjectContent } | { ok: false; errors: PartnerProjectErrors } {
  const names = namesFrom(input);
  const parsed = partnerProjectSchema.safeParse({ ...input, hackatimeProject: names[0] });
  if (parsed.success && names.length <= MAX_PICKED_PROJECTS) {
    return { ok: true, value: withPicks(parsed.data, names.map((name) => ({ name, seconds: 0 }))) };
  }
  const errors: PartnerProjectErrors = {};
  for (const issue of parsed.error?.issues ?? []) {
    const key = (issue.path[0] as keyof PartnerProjectErrors | undefined) ?? "form";
    errors[key] ??= issue.message;
  }
  if (names.length > MAX_PICKED_PROJECTS) errors.hackatimeProject ??= TOO_MANY_PROJECTS;
  return { ok: false, errors };
}

/** Plain-word list of what's still missing, for the disabled submit button. */
export function missingItems(input: ApplicationInput, { autoAid = false }: { autoAid?: boolean } = {}): string[] {
  const blank = (v?: string) => !v || v.trim() === "";
  const out: string[] = [];
  if (input.kind === "project") {
    if (!namesFrom(input).length) out.push("a hackatime project");
    if (blank(input.codeUrl)) out.push("a code url");
    if (blank(input.playableUrl)) out.push("a playable url");
    if (blank(input.description)) out.push("a description");
    if (!input.ackScreenshot) out.push(SCREENSHOT_CONFIRM_MISSING);
  }
  if (blank(input.videoUrl)) out.push("your video link");
  if (input.kind === "aid" && !autoAid) {
    if (blank(input.aidReason)) out.push("why you're asking for aid");
  }
  if (blank(input.heardFrom)) out.push("how you heard about us");
  if (input.kind === "aid") {
    const asked = autoAid ? [input.ackVideoContents] : [input.ackNewToHackClub, input.ackOnceOnly, input.ackVideoContents];
    const acks = asked.filter((a) => !a).length;
    if (acks) out.push(acks === 1 ? "one acknowledgement" : `${acks} acknowledgements`);
  }
  return out;
}

// --- Ships: an accepted team's prototype, shipped again and again ---

export type ShipStatus = "draft" | "submitted" | "needs_changes" | "approved" | "rejected";

export const SHIP_APPLICANT_LABEL: Record<ShipStatus, string> = {
  draft: "Draft",
  submitted: "Under review",
  needs_changes: "Needs changes",
  approved: "Shipped",
  rejected: "Rejected",
};

export const SHIP_ADMIN_LABEL: Record<ShipStatus, string> = {
  draft: "Draft",
  submitted: "Pending",
  needs_changes: "Needs changes",
  approved: "Approved",
  rejected: "Rejected",
};

/** What the founder writes for a ship. Hackatime projects are picked per member, not here. */
export type ShipContent = {
  codeUrl: string;
  playableUrl: string;
  description: string;
  screenshotKey?: string;
};

export type ShipInput = Partial<Record<Exclude<keyof ShipContent, "screenshotKey">, string>> & {
  /** Ticked under the screenshot field. Required to submit, not to save a draft, and never stored. */
  ackScreenshot?: boolean;
};

/** `split` errors are keyed by member user id in `splitFor`. */
export type ShipErrors = Partial<Record<keyof ShipInput | "form" | "screenshot" | "split" | "hackatimeProject", string>> & {
  splitFor?: Record<string, string>;
};

const shipSchema = z.object({
  codeUrl: projectFields.codeUrl,
  playableUrl: projectFields.playableUrl,
  description: projectFields.description,
});

/** Validates a ship's content (same rules as the application's project fields). */
export function validateShip(input: ShipInput): { ok: true; value: ShipContent } | { ok: false; errors: ShipErrors } {
  const parsed = shipSchema.safeParse(input);
  if (parsed.success) return { ok: true, value: parsed.data };
  const errors: ShipErrors = {};
  for (const issue of parsed.error.issues) {
    const key = (issue.path[0] as keyof ShipInput | undefined) ?? "form";
    errors[key] ??= issue.message;
  }
  return { ok: false, errors };
}
