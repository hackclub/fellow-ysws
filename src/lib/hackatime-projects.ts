import "server-only";
import type { ProjectsState } from "@/components/apply/ProjectPicker";
import { eligibleProjects, fetchProjects, HackatimeUnavailableError, readHackatimeToken } from "@/lib/hackatime";

/**
 * The signed-in user's eligible Hackatime projects, for a project picker. `flag` is the connect result.
 * `all` lists every named project however little time it has (prototypes have no minimum).
 */
export async function projectsStateFor(userId: string, flag: string | undefined, { all = false } = {}): Promise<ProjectsState> {
  const token = await readHackatimeToken(userId);
  if (!token) return { status: "not_connected", denied: flag === "denied", failed: flag === "failed" };
  try {
    const projects = await fetchProjects(token);
    return {
      status: "ok",
      projects: all
        ? projects.filter((p) => p.name.trim() !== "" && p.totalSeconds > 0).sort((a, b) => b.totalSeconds - a.totalSeconds || a.name.localeCompare(b.name))
        : eligibleProjects(projects),
    };
  } catch (e) {
    if (!(e instanceof HackatimeUnavailableError)) throw e;
    return { status: "error", message: e.message, reconnect: /reconnect/i.test(e.message) };
  }
}
