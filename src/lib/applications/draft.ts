// Answers given on /apply before signing in. They live in this browser only (localStorage) and reach
// the server when the signed-in application is submitted (openspec/changes/apply-before-sign-in).

export const DRAFT_KEY = "ff_apply_draft";

/** How long after pressing continue the return from sign-in may still submit on its own. */
export const AUTO_SUBMIT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Where both answers to "are you new?" sign in, and come back to. */
export const SIGN_IN_TO_APPLY = "/auth/hackclub/start?next=%2Fapply";

export type ApplyDraft = {
  /** They answered yes to "are you new to Hack Club?". Only the server's own check decides if they are. */
  saidNew: boolean;
  videoUrl: string;
  heardFrom: string;
  ackVideoContents: boolean;
  /** When they pressed continue. Removed on the first signed-in load, so it's acted on at most once. */
  continuedAt?: number;
};

export const EMPTY_DRAFT: ApplyDraft = { saidNew: false, videoUrl: "", heardFrom: "", ackVideoContents: false };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** Reads what was stored, trusting none of it: it's the visitor's own browser, editable by hand. */
export function parseDraft(raw: string | null | undefined): ApplyDraft | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as Record<string, unknown> | null;
    if (!d || typeof d !== "object" || Array.isArray(d)) return null;
    return {
      saidNew: d.saidNew === true,
      videoUrl: str(d.videoUrl, 500),
      heardFrom: str(d.heardFrom, 300),
      ackVideoContents: d.ackVideoContents === true,
      ...(typeof d.continuedAt === "number" && Number.isFinite(d.continuedAt) ? { continuedAt: d.continuedAt } : {}),
    };
  } catch {
    return null;
  }
}

/** True when this draft's continue press is recent enough to act on. */
export function wantsAutoSubmit(draft: ApplyDraft | null, now: number = Date.now()): boolean {
  if (!draft?.saidNew || draft.continuedAt === undefined) return false;
  const age = now - draft.continuedAt;
  return age >= 0 && age <= AUTO_SUBMIT_WINDOW_MS;
}

export function readDraft(): ApplyDraft | null {
  try {
    return parseDraft(window.localStorage.getItem(DRAFT_KEY));
  } catch {
    return null;
  }
}

/** False when the browser wouldn't keep it (storage blocked or full). */
export function writeDraft(draft: ApplyDraft): boolean {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    return window.localStorage.getItem(DRAFT_KEY) !== null;
  } catch {
    return false;
  }
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing was kept, so there's nothing to remove.
  }
}
