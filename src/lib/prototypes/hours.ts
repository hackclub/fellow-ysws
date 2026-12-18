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

/**
 * One Hackatime project in a member's part of a ship. A member can put several in, and their time
 * is added together; each keeps its own numbers so hours are never claimed twice on any of them.
 */
export type ProjectHours = {
  name: string;
  loggedSeconds: number;
  /** Already claimed on this account and project when the hours were read. */
  claimedSeconds: number;
  putInSeconds: number;
};

/**
 * Shares a member's hours in a ship out over their projects, filling each in the order given up to
 * what it has available. Whatever doesn't fit is left out, so the total is never above what's available.
 */
export function shareOut(projects: Omit<ProjectHours, "putInSeconds">[], putInSeconds: number): ProjectHours[] {
  let left = Math.max(0, Math.floor(putInSeconds));
  return projects.map((p) => {
    const putIn = Math.min(left, availableSeconds(p.loggedSeconds, p.claimedSeconds));
    left -= putIn;
    return { ...p, putInSeconds: putIn };
  });
}

/** The totals a contribution row stores for its projects. */
export function totalsOf(projects: ProjectHours[]): { loggedSeconds: number; claimedSeconds: number; availableSeconds: number; putInSeconds: number } {
  const sum = (f: (p: ProjectHours) => number) => projects.reduce((s, p) => s + f(p), 0);
  return {
    loggedSeconds: sum((p) => p.loggedSeconds),
    // Never more than was logged on each, so logged minus claimed is exactly what's available.
    claimedSeconds: sum((p) => Math.min(Math.max(0, p.claimedSeconds), p.loggedSeconds)),
    availableSeconds: sum((p) => availableSeconds(p.loggedSeconds, p.claimedSeconds)),
    putInSeconds: sum((p) => p.putInSeconds),
  };
}
