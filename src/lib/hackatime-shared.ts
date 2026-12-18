// Pure helpers shared by server code and client components.
export type HackatimeProject = { name: string; totalSeconds: number };

/** The application fee is 2 hours for each person on the team, founder included. */
export const SECONDS_PER_APPLICANT = 2 * 60 * 60;

/** The smallest fee: a solo founder. Projects under this aren't listed at all. */
const MIN_SECONDS = SECONDS_PER_APPLICANT;

/** The fee, in seconds, for a team of `teamSize` people (founder + partners). */
export function feeSeconds(teamSize: number): number {
  return Math.max(1, Math.floor(teamSize)) * SECONDS_PER_APPLICANT;
}

/** Whether a project has enough logged time to pay a team of `teamSize`'s fee. */
export function coversFee(project: HackatimeProject, teamSize: number): boolean {
  return project.totalSeconds >= feeSeconds(teamSize);
}

/** Projects with at least 2 hours logged, most time first. */
export function eligibleProjects(projects: HackatimeProject[]): HackatimeProject[] {
  return projects
    .filter((p) => p.totalSeconds >= MIN_SECONDS && p.name.trim() !== "")
    .sort((a, b) => b.totalSeconds - a.totalSeconds || a.name.localeCompare(b.name));
}

/** The most Hackatime projects one person can pick and add together. */
export const MAX_PICKED_PROJECTS = 10;

/** The picked project names as a form sent them: trimmed, no blanks, no repeats, in the order picked. */
export function pickedNames(values: readonly unknown[]): string[] {
  const out: string[] = [];
  for (const v of values) {
    const name = typeof v === "string" ? v.trim() : "";
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

/** The time logged on the picked projects, added together. Names that aren't listed count for nothing. */
export function pickedSeconds(projects: HackatimeProject[], names: readonly string[]): number {
  return projects.filter((p) => names.includes(p.name)).reduce((sum, p) => sum + p.totalSeconds, 0);
}

export type ReadPicks = { ok: true; picks: { name: string; seconds: number }[]; totalSeconds: number } | { ok: false; error: string };

/**
 * The picked projects as Hackatime has them now, to pay 2 hours per person with. Each one has to
 * be listed (the person's own, with 2 hours or more); their time is added together.
 */
export function readPicks(projects: HackatimeProject[], names: readonly string[]): ReadPicks {
  const listed = eligibleProjects(projects);
  const picks: { name: string; seconds: number }[] = [];
  for (const name of names) {
    const match = listed.find((p) => p.name === name);
    if (!match) {
      return { ok: false, error: names.length === 1 ? "that project isn't one of your hackatime projects with 2+ hours" : `${name} isn't one of your hackatime projects with 2+ hours` };
    }
    picks.push({ name, seconds: match.totalSeconds });
  }
  return { ok: true, picks, totalSeconds: picks.reduce((sum, p) => sum + p.seconds, 0) };
}

/** "a", "a and b", "a, b and c". */
export function listProjectNames(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function formatHours(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  return `${h}h ${String(m).padStart(2, "0")}m`;
}
