// The application deadline. Pure, so the landing copy, the apply page and the server all read one date.
import type { ApplicationStatus } from "./shared";

/** The first instant applications are closed: 11:59 pm EST on January 15, 2027 has just ended (EST is UTC-5). */
export const APPLY_DEADLINE = new Date("2027-01-16T05:00:00Z");

/** The deadline in words, for copy. Change it together with APPLY_DEADLINE. */
export const DEADLINE_LABEL = "January 15 at 11:59 pm EST";

export function applicationsClosed(now: Date = new Date()): boolean {
  return now.getTime() >= APPLY_DEADLINE.getTime();
}

/**
 * True when the deadline stops this person from submitting. An application sent back as
 * "Needs changes" can still be fixed after the deadline: it was in on time and a reviewer asked for it.
 */
export function closedFor(liveStatus: ApplicationStatus | undefined, now: Date = new Date()): boolean {
  return applicationsClosed(now) && liveStatus !== "rejected_malformed";
}

/** The same deadline in the lowercase voice of body copy and form errors. */
export const DEADLINE_LOWER = "january 15 at 11:59 pm EST";

export const APPLICATIONS_CLOSED_ERROR = `applications closed on ${DEADLINE_LOWER}`;
