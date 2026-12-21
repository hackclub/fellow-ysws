import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, type Db } from "@/db";
import { aidClaims, applications, programBans, users } from "@/db/schema";
import { decrypt, encrypt, hcIdHash } from "@/lib/crypto";
import { recordFunnelEvent } from "@/lib/funnel";
import { lockUser, type Tx } from "@/lib/locks";
import { suppress, unsuppressDeleted } from "@/lib/outreach/queue";
import {
  applicantIds,
  isTiedPartner,
  lockForApplication,
  onPendingDelete,
  teamForSubmit,
  teamFormIsStale,
} from "@/lib/teams/service";
import { repoTakenError } from "@/lib/unified/lookup";
import { newcomerCheckOf, teamNewcomers, type NewcomerCheck } from "@/lib/unified/newcomers";
import {
  feeSeconds,
  fetchHackatimeId,
  SECONDS_PER_APPLICANT,
  fetchProjects,
  HackatimeUnavailableError,
  userHackatimeIdBinding,
} from "@/lib/hackatime";
import { formatHours, readPicks } from "@/lib/hackatime-shared";
import {
  hackatimeProjectNames,
  screenshotConfirmError,
  validateApplication,
  withPicks,
  type ApplicationContent,
  type ApplicationInput,
  type ApplicationKind,
  type ApplicationStatus,
  type FieldErrors,
  type ProjectContent,
} from "./shared";
import { cleanupScreenshot, prepareScreenshot } from "@/lib/screenshots/resolve";
import { SCREENSHOT_REQUIRED } from "@/lib/screenshots/upload";
import { linkedMore } from "@/lib/metrics/grants";
import { checkYouTubeVideo } from "./youtube";
import { APPLICATIONS_CLOSED_ERROR, closedFor } from "./deadline";


export const contentBinding = (id: string) => ({ table: "applications", column: "content_enc", rowId: id });
export const noteBinding = (id: string) => ({ table: "applications", column: "note_enc", rowId: id });
export const justificationBinding = (id: string) => ({ table: "applications", column: "justification_enc", rowId: id });
export const finalNoteBinding = (id: string) => ({ table: "applications", column: "final_note_enc", rowId: id });
export const finalJustificationBinding = (id: string) => ({ table: "applications", column: "final_justification_enc", rowId: id });
export const hackatimeIdBinding = (id: string) => ({ table: "applications", column: "hackatime_id_enc", rowId: id });

export type Applicant = { id: string; hcId: string };

export type ApplicationView = {
  id: string;
  kind: ApplicationKind;
  /** Who paid the fee: the founder for everyone, or each person from their own project. */
  feeMode: "founder_pays" | "each_pays";
  /** Aid applications only: automatic (someone on the team was new to Hack Club) or asked for. */
  aidBasis: "automatic" | "self_reported" | null;
  status: ApplicationStatus;
  content: ApplicationContent;
  /** The latest round's note to the applicant: round two's once it's decided, else the first pass's. */
  note: string | null;
  hackatimeSecondsSnapshot: number | null;
  /** Hackatime account id at submission; null for aid, or if Hackatime didn't return one. */
  hackatimeId: string | null;
  creditedSeconds: number | null;
  createdAt: Date;
  /** When the latest round was decided. */
  decidedAt: Date | null;
  /** Decided after a second-round interview. */
  round2: boolean;
};

type Row = typeof applications.$inferSelect;

export function toView(row: Row): ApplicationView {
  const round2 = row.finalDecidedAt !== null;
  const noteEnc = round2 ? row.finalNoteEnc : row.noteEnc;
  return {
    id: row.id,
    kind: row.kind,
    feeMode: row.feeMode,
    aidBasis: row.aidBasis,
    status: row.status,
    content: decrypt<ApplicationContent>(row.contentEnc, contentBinding(row.id)),
    note: noteEnc ? decrypt<string>(noteEnc, (round2 ? finalNoteBinding : noteBinding)(row.id)) : null,
    hackatimeSecondsSnapshot: row.hackatimeSecondsSnapshot,
    hackatimeId: row.hackatimeIdEnc ? decrypt<string>(row.hackatimeIdEnc, hackatimeIdBinding(row.id)) : null,
    creditedSeconds: row.creditedSeconds,
    createdAt: row.createdAt,
    decidedAt: round2 ? row.finalDecidedAt : row.decidedAt,
    round2,
  };
}

async function liveRow(userId: string, tx: Db | Tx = db()): Promise<Row | undefined> {
  const [row] = await tx
    .select()
    .from(applications)
    .where(and(eq(applications.userId, userId), isNull(applications.supersededById)))
    .limit(1);
  return row;
}

/**
 * A live application can be replaced by a new one after "Needs changes", "didn't make the cut", or a
 * fraud rejection that banned someone else on the team. Banned users are stopped separately.
 */
export const canReplace = (status: ApplicationStatus) =>
  status === "rejected_malformed" || status === "rejected_cut" || status === "rejected_fraud";

function aidAllowed(hasClaim: boolean, live: Pick<Row, "kind" | "status"> | undefined) {
  return !hasClaim || (live?.kind === "aid" && live.status === "rejected_malformed");
}

export type ApplicantState = {
  live: ApplicationView | null;
  /** True when the user may submit now (no live app, or the live app needs changes). */
  canSubmit: boolean;
  /** True when they may still ask for aid themselves (the one self-reported request). */
  aidAvailable: boolean;
  /**
   * True when their team as it stands (or they alone) has someone new to Hack Club, so aid is
   * automatic: no reason to write, and it doesn't touch their one request.
   */
  autoAid: boolean;
  /** True when they themselves are stored as new to Hack Club. */
  newcomer: boolean;
  /** What the newcomer lookup said about them, with the program they shipped to when it's known. */
  newcomerCheck: NewcomerCheck;
  /** Banned from the program after a fraud rejection. */
  banned: boolean;
  /** True when the deadline is what stops them: it has passed and they have no "Needs changes" to fix. */
  closed: boolean;
};

/** Fraud bans are permanent: no new applications and no joining teams. */
export async function isBanned(conn: Db | Tx, userId: string): Promise<boolean> {
  const [row] = await conn.select({ id: programBans.userId }).from(programBans).where(eq(programBans.userId, userId)).limit(1);
  return !!row;
}

export async function getApplicantState(user: Applicant): Promise<ApplicantState> {
  const [live, claim, banned, newcomers, newcomerCheck] = await Promise.all([
    liveRow(user.id),
    db().query.aidClaims.findFirst({ where: eq(aidClaims.hcIdHash, hcIdHash(user.hcId)) }),
    isBanned(db(), user.id),
    applicantIds(db(), user.id).then((ids) => teamNewcomers(db(), ids)),
    newcomerCheckOf(db(), user.id),
  ]);
  const open = !banned && (!live || canReplace(live.status));
  const closed = open && closedFor(live?.status);
  return {
    live: live ? toView(live) : null,
    canSubmit: open && !closed,
    closed,
    aidAvailable: !banned && aidAllowed(!!claim, live),
    autoAid: !banned && newcomers.length > 0,
    newcomer: newcomers.includes(user.id),
    newcomerCheck,
    banned,
  };
}

/** "Ana", "Ana and Ben", "Ana, Ben and Cai". */
function listNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const TEAM_LOST_AUTO_AID =
  "your team changed since you opened this page, and nobody on it is new to hack club now. you can still ask for financial aid: tell us why, then submit again";

export type SubmitResult = { ok: true; id: string } | { ok: false; errors: FieldErrors };

/**
 * Validates and stores an application, enforcing: one live application, the 2-hour
 * Hackatime check, the YouTube check, the one-aid-attempt rule, and supersede-on-resubmit.
 *
 * Whether aid is automatic is decided here, never by the form: a team with someone stored as new to
 * Hack Club gets it, and then no reason is asked for and the one-aid-attempt rule doesn't apply.
 */
export async function submitApplication(
  user: Applicant,
  input: ApplicationInput,
  hackatimeToken: string | null,
  /** The team version the form showed, or null if it showed no team. */
  teamVersion: number | null = null,
  screenshot: File | null = null,
): Promise<SubmitResult> {
  // Past the deadline, say so before any other check. Checked again under the lock below.
  if (closedFor((await liveRow(user.id))?.status)) return { ok: false, errors: { form: APPLICATIONS_CLOSED_ERROR } };
  // Read before the transaction only to pick what the aid path must contain. It's read again, from
  // the team as locked, before anything is written.
  const expectsAutoAid =
    input.kind === "aid" && (await teamNewcomers(db(), await applicantIds(db(), user.id))).length > 0;
  // An aid form with no reason, from a team that doesn't get aid automatically: if the team changed
  // since the form loaded, that's why. Say so, and the form comes back with the reason to fill in.
  if (
    input.kind === "aid" &&
    !expectsAutoAid &&
    !input.aidReason?.trim() &&
    (await teamFormIsStale(db(), user.id, teamVersion))
  ) {
    return { ok: false, errors: { team: TEAM_LOST_AUTO_AID } };
  }
  const checked = validateApplication(input, { autoAid: expectsAutoAid });
  if (!checked.ok) return checked;
  const { kind } = checked.value;
  let content = checked.value.content;
  if (kind === "project") {
    const unconfirmed = screenshotConfirmError(input.ackScreenshot);
    if (unconfirmed) return { ok: false, errors: { ackScreenshot: unconfirmed } };
    // A repository that's already in the unified database can't be submitted again. Asked before
    // anything is read from Hackatime or uploaded. If it can't be asked, the submit goes on.
    const taken = await repoTakenError((content as ProjectContent).codeUrl);
    if (taken) return { ok: false, errors: { codeUrl: taken } };
  }

  let snapshot: number | null = null;
  let hackatimeId: string | null = null;
  if (kind === "project") {
    if (!hackatimeToken) {
      return { ok: false, errors: { hackatimeProject: "reconnect hackatime so we can confirm your hours, then submit again" } };
    }
    try {
      const [projects, id] = await Promise.all([fetchProjects(hackatimeToken), fetchHackatimeId(hackatimeToken)]);
      hackatimeId = id;
      // One project or several: the time on them is added together and that's what pays the fee.
      const read = readPicks(projects, hackatimeProjectNames(content as ProjectContent));
      if (!read.ok) return { ok: false, errors: { hackatimeProject: read.error } };
      content = withPicks(content as ProjectContent, read.picks);
      snapshot = read.totalSeconds;
    } catch (e) {
      if (e instanceof HackatimeUnavailableError) return { ok: false, errors: { hackatimeProject: e.message.toLowerCase() } };
      throw e;
    }
  }
  // Both paths require a video. Validation guarantees it's set; the type allows legacy rows without one.
  const yt = await checkYouTubeVideo(content.videoUrl!);
  if (yt === "not_found") {
    return { ok: false, errors: { videoUrl: "we couldn't find that video. make sure it's unlisted, not private" } };
  }
  if (yt === "unreachable") {
    return { ok: false, errors: { videoUrl: "we couldn't reach youtube to check your video. try again in a minute" } };
  }

  const prepared = kind === "project" ? await prepareScreenshot(screenshot) : { ok: true as const, uploaded: null };
  if (!prepared.ok) return { ok: false, errors: { screenshot: prepared.error } };
  const { uploaded } = prepared;

  const id = randomUUID();
  const hash = hcIdHash(user.hcId);
  return cleanupScreenshot(uploaded, () => db().transaction<SubmitResult>(async (tx) => {
    await lockUser(tx, user.id);
    if (await isBanned(tx, user.id)) {
      return { ok: false, errors: { form: "you can't apply to FELLOWS FUND™" } } as SubmitResult;
    }
    if (await isTiedPartner(tx, user.id)) {
      return {
        ok: false,
        errors: { form: "you're a partner on someone else's team, so you can't apply on your own right now" },
      } as SubmitResult;
    }
    const live = await liveRow(user.id, tx);
    if (live && !canReplace(live.status)) {
      return { ok: false, errors: { form: "you've already applied. check your submission for its status" } } as SubmitResult;
    }
    if (closedFor(live?.status)) return { ok: false, errors: { form: APPLICATIONS_CLOSED_ERROR } } as SubmitResult;
    if (kind === "project") {
      const previous = live?.kind === "project" && !uploaded
        ? decrypt<ProjectContent>(live.contentEnc, contentBinding(live.id)).screenshotKey
        : undefined;
      const key = uploaded ?? previous;
      if (!key) return { ok: false, errors: { screenshot: SCREENSHOT_REQUIRED } };
      (content as ProjectContent).screenshotKey = key;
    }
    // Checked before anything is written: returning from the transaction commits.
    const team = await teamForSubmit(tx, user.id, teamVersion);
    if (team === "stale") {
      return {
        ok: false,
        errors: { team: "your team changed since you opened this page. check who's on it, then submit again" },
      } as SubmitResult;
    }
    // Who on the team, as locked just now, is new to Hack Club. One is enough for automatic aid.
    const newcomerIds = new Set(await teamNewcomers(tx, team.members.map((m) => m.userId)));
    const automaticAid = kind === "aid" && newcomerIds.size > 0;
    if (kind === "aid" && expectsAutoAid && !automaticAid) {
      // The form skipped the aid reason because someone new was on the team, and they've since left.
      return { ok: false, errors: { team: TEAM_LOST_AUTO_AID } } as SubmitResult;
    }
    if (kind === "aid" && !automaticAid) {
      const [claim] = await tx.select().from(aidClaims).where(eq(aidClaims.hcIdHash, hash)).limit(1);
      if (!aidAllowed(!!claim, live)) {
        return { ok: false, errors: { form: "financial aid can only be requested once" } } as SubmitResult;
      }
    }
    // Who pays only matters on the project path; aid applications are always recorded as founder_pays.
    const feeMode = kind === "project" ? team.feeMode : "founder_pays";
    let fee: number | null = null;
    if (kind === "project" && feeMode === "each_pays") {
      // Each person pays 2 hours from their own project, saved by each partner in their own session.
      const partners = team.members.filter((m) => m.role === "partner");
      const waiting = partners.filter((m) => !m.project?.content.screenshotKey).map((m) => m.name);
      if (waiting.length) {
        return {
          ok: false,
          errors: { team: `${listNames(waiting)} ${waiting.length === 1 ? "hasn't" : "haven't"} added their project yet` },
        } as SubmitResult;
      }
      const ids = [hackatimeId, ...partners.map((m) => m.project!.hackatimeId)];
      if (!hackatimeId || new Set(ids).size !== ids.length) {
        return {
          ok: false,
          errors: {
            hackatimeProject: "each person needs their own hackatime account. two people on your team used the same one",
          },
        } as SubmitResult;
      }
      fee = SECONDS_PER_APPLICANT;
    } else if (kind === "project") {
      // The fee is 2 hours per person on the team as locked here, paid from the founder's own projects.
      fee = feeSeconds(team.members.length);
      if (snapshot !== null && snapshot < fee) {
        const people = team.members.length;
        const several = hackatimeProjectNames(content as ProjectContent).length > 1;
        return {
          ok: false,
          errors: {
            hackatimeProject: several
              ? `those projects add up to ${formatHours(snapshot)}, and a team of ${people} needs ${fee / 3600}h. pick more, or ones with more time logged`
              : `that project needs ${fee / 3600}h for a team of ${people}. pick one with more time logged`,
          },
        } as SubmitResult;
      }
    }
    // Automatic aid isn't a request, so it leaves the founder's one request alone.
    if (kind === "aid" && !automaticAid) await tx.insert(aidClaims).values({ hcIdHash: hash }).onConflictDoNothing();
    // Submitting again lifts an earlier delete's DM opt-out (a STOP reply stays).
    await unsuppressDeleted(tx, hash);
    // The live-application index isn't deferrable: retire the old row (pointing at itself)
    // before inserting, then point it at its replacement.
    if (live) await tx.update(applications).set({ supersededById: live.id }).where(eq(applications.id, live.id));
    await tx.insert(applications).values({
      id,
      userId: user.id,
      kind,
      feeMode,
      aidBasis: kind === "aid" ? (automaticAid ? "automatic" : "self_reported") : null,
      contentEnc: encrypt(content, contentBinding(id)),
      hackatimeSecondsSnapshot: snapshot,
      hackatimeIdEnc: hackatimeId ? encrypt(hackatimeId, hackatimeIdBinding(id)) : null,
      creditedSeconds: fee,
      teamId: team.teamId,
    });
    await lockForApplication(tx, id, { ...team, feeMode }, SECONDS_PER_APPLICANT, newcomerIds);
    if (hackatimeId) {
      await tx
        .update(users)
        .set({ hackatimeIdEnc: encrypt(hackatimeId, userHackatimeIdBinding(user.id)) })
        .where(eq(users.id, user.id));
    }
    if (live) await tx.update(applications).set({ supersededById: id }).where(eq(applications.id, live.id));
    if (kind === "project") await linkedMore(user.id, tx);
    await recordFunnelEvent("submitted", { userId: user.id, meta: { kind }, dedupeKey: `submitted:${id}` }, tx);
    return { ok: true, id };
  }));
}

export type DeleteResult = { ok: true } | { ok: false; reason: "not_found" | "decided" };

/** Deletes the user's live application only while it's pending. The aid claim, if any, stays. Partners are released. */
export async function deleteApplication(user: Applicant): Promise<DeleteResult> {
  return db().transaction(async (tx) => {
    await lockUser(tx, user.id);
    const live = await liveRow(user.id, tx);
    if (!live) return { ok: false, reason: "not_found" } as const;
    if (live.status !== "submitted") return { ok: false, reason: "decided" } as const;
    // A deleted resubmission hands "live" back to the application it replaced. Point that
    // predecessor at itself (FK-safe, still not live), delete, then make it live again.
    const [prev] = await tx
      .select({ id: applications.id, status: applications.status })
      .from(applications)
      .where(eq(applications.supersededById, live.id))
      .limit(1);
    if (prev) await tx.update(applications).set({ supersededById: prev.id }).where(eq(applications.id, prev.id));
    await tx.delete(applications).where(and(eq(applications.id, live.id), eq(applications.status, "submitted")));
    if (prev) await tx.update(applications).set({ supersededById: null }).where(eq(applications.id, prev.id));
    // Back to "Needs changes": the team reopens. Otherwise (no predecessor, or a reapplication
    // after a cut, whose old team was already released) the new team is dissolved.
    await onPendingDelete(tx, live.teamId, prev?.status === "rejected_malformed");
    // Whoever deletes gets no more Slack DMs until they submit again. Their partners are unaffected.
    await suppress(tx, hcIdHash(user.hcId), "deleted");
    return { ok: true } as const;
  });
}

export async function getApplicationView(id: string): Promise<ApplicationView | null> {
  const [row] = await db().select().from(applications).where(eq(applications.id, id)).limit(1);
  return row ? toView(row) : null;
}

/** Earlier applications this one replaced (newest first), for history views. */
export async function predecessorsOf(applicationId: string): Promise<ApplicationView[]> {
  const out: ApplicationView[] = [];
  let current = applicationId;
  for (let i = 0; i < 50; i++) {
    const [prev] = await db()
      .select()
      .from(applications)
      .where(eq(applications.supersededById, current))
      .orderBy(desc(applications.createdAt))
      .limit(1);
    if (!prev || prev.id === current) break;
    out.push(toView(prev));
    current = prev.id;
  }
  return out;
}
