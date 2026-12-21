import "server-only";
import { hackatimeProjectNames, screenshotConfirmError, validatePartnerProject, withPicks, type PartnerProjectErrors, type PartnerProjectInput } from "@/lib/applications/shared";
import { fetchHackatimeId, fetchProjects, HackatimeUnavailableError } from "@/lib/hackatime";
import { readPicks } from "@/lib/hackatime-shared";
import { cleanupScreenshot, prepareScreenshot } from "@/lib/screenshots/resolve";
import { SCREENSHOT_REQUIRED } from "@/lib/screenshots/upload";
import { repoTakenError } from "@/lib/unified/lookup";
import { savePartnerProject } from "./service";

export type PartnerProjectResult = { ok: true } | { ok: false; errors: PartnerProjectErrors };

const REFUSED: Record<"not_partner" | "locked" | "founder_pays", string> = {
  not_partner: "you're not a partner on a team right now",
  locked: "your team's application is already submitted, so your project can't change until it's reviewed",
  founder_pays: "your founder is covering your hours, so you don't need to add a project",
};

/**
 * Saves a partner's own project for "each pays" mode. Runs in the partner's own request, because
 * only their Hackatime token can confirm the project's hours and their Hackatime account.
 */
export async function savePartnerProjectFromForm(
  user: { id: string },
  input: PartnerProjectInput,
  hackatimeToken: string | null,
  screenshot: File | null = null,
): Promise<PartnerProjectResult> {
  const checked = validatePartnerProject(input);
  if (!checked.ok) return checked;
  let content = checked.value;
  const unconfirmed = screenshotConfirmError(input.ackScreenshot);
  if (unconfirmed) return { ok: false, errors: { ackScreenshot: unconfirmed } };
  // A repository that's already in the unified database can't be used. If it can't be asked, the save goes on.
  const taken = await repoTakenError(content.codeUrl);
  if (taken) return { ok: false, errors: { codeUrl: taken } };
  if (!hackatimeToken) {
    return { ok: false, errors: { hackatimeProject: "reconnect hackatime so we can confirm your hours, then save again" } };
  }
  let seconds: number;
  let hackatimeId: string | null;
  try {
    const [projects, id] = await Promise.all([fetchProjects(hackatimeToken), fetchHackatimeId(hackatimeToken)]);
    const read = readPicks(projects, hackatimeProjectNames(content));
    if (!read.ok) return { ok: false, errors: { hackatimeProject: read.error } };
    content = withPicks(content, read.picks);
    seconds = read.totalSeconds;
    hackatimeId = id;
  } catch (e) {
    if (e instanceof HackatimeUnavailableError) return { ok: false, errors: { hackatimeProject: e.message.toLowerCase() } };
    throw e;
  }
  // The account id is what keeps each person paying from their own Hackatime, so it's required.
  if (!hackatimeId) {
    return { ok: false, errors: { hackatimeProject: "we couldn't read your hackatime account. reconnect hackatime, then save again" } };
  }
  const prepared = await prepareScreenshot(screenshot);
  if (!prepared.ok) return { ok: false, errors: { screenshot: prepared.error } };
  const { uploaded } = prepared;
  const r = await cleanupScreenshot(uploaded, () => savePartnerProject(user, content, { seconds, hackatimeId }, uploaded));
  if (r.ok) return r;
  if (r.reason === "screenshot_required") return { ok: false, errors: { screenshot: SCREENSHOT_REQUIRED } };
  return { ok: false, errors: { form: REFUSED[r.reason] } };
}
