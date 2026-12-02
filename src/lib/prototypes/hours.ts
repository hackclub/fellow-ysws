// Pure hours accounting for ships. See openspec/changes/weekly-ships/design.md §3.

export const SECONDS_PER_TEAMMATE = 10 * 60 * 60;

/** Each ship needs at least 10 hours per person on the accepted application, founder included. */
export function minimumSeconds(teamSize: number): number {
  return Math.max(1, Math.floor(teamSize)) * SECONDS_PER_TEAMMATE;
}

/** Hours already claimed on one Hackatime account and project, from one source. */
export type Claim = {
  hackatimeId: string | null;
  project: string;
  seconds: number;
  source: "application" | "partner_fee" | "ship";
};

const same = (a: string, b: string) => a.trim() === b.trim();

/**
 * Hours already claimed on this account and project. Claims with an unknown account (applications
 * from before account ids were saved) match on the project name alone, which errs on the side of
 * not counting hours twice. Callers pass only approved ships as "ship" claims.
 */
export function claimedBefore(claims: Claim[], hackatimeId: string, project: string): number {
  return claims
    .filter((c) => (c.hackatimeId === null || c.hackatimeId === hackatimeId) && same(c.project, project))
    .reduce((sum, c) => sum + Math.max(0, c.seconds), 0);
}

/** Logged minus claimed, never below 0. */
export function availableSeconds(loggedSeconds: number, claimed: number): number {
  return Math.max(0, Math.floor(loggedSeconds) - Math.max(0, claimed));
}
