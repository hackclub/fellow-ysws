import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, gte, inArray, isNull, lt, or, sum } from "drizzle-orm";
import { db, type Db } from "@/db";
import { liteDays, liteLapseEntries, liteLapseTime, liteShips, shipSubmissions } from "@/db/schema";
import { screenshotConfirmError, validateShip, type ShipContent, type ShipInput, type ShipStatus } from "@/lib/applications/shared";
import { loadUser } from "@/lib/auth/session";
import { decrypt, encrypt } from "@/lib/crypto";
import type { Tx } from "@/lib/locks";
import { cleanupScreenshot, prepareScreenshot } from "@/lib/screenshots/resolve";
import { screenshotUrl } from "@/lib/screenshots/store";
import { SCREENSHOT_REQUIRED } from "@/lib/screenshots/upload";
import { repoTakenError } from "@/lib/unified/lookup";
import { lockParticipant, shipBinding } from "./keys";
import { syncHackatime } from "./log";
import { getParticipant } from "./participants";
import { ownedProject } from "./projects";
import { loadState, type DayPrice, type LiteState } from "./state";
import { addDays, dayOf, type Day } from "./time";

type Conn = Db | Tx;
type ShipRow = typeof liteShips.$inferSelect;

export type LiteShipErrors = Partial<Record<"codeUrl" | "playableUrl" | "description" | "screenshot" | "ackScreenshot" | "form", string>>;
export type SaveShipResult = { ok: true; status: ShipStatus; number: number | null } | { ok: false; errors: LiteShipErrors };

export const NOTHING_TO_PAY = "there are no complete days to pay yet. today's work goes into your next ship";
/** Ari, which reviews ships, needs the maker's Slack id and email (docs/ari.md). */
export const NO_SLACK_ID =
  "your hack club account didn't share a slack id with us, and reviewers need one. sign out, sign in again and include your slack id when hack club auth asks what to share. your draft is saved";
export const NO_EMAIL = "your hack club account didn't share an email with us, and reviewers need one. sign out and sign in again, sharing your email. your draft is saved";
export const SHIP_IN_REVIEW = "a ship of this project is still under review. you can submit again once it's decided";

const contentOf = (row: ShipRow) => decrypt<ShipContent>(row.contentEnc, shipBinding("content_enc", row.id));
const byNumberDesc = (a: ShipRow, b: ShipRow) => (b.number ?? 0) - (a.number ?? 0);

/** The days a new submission would cover: unpaid, not already in a ship, and before today. */
export const coverable = (state: LiteState, projectId: string): DayPrice[] =>
  state.unpaidOf(projectId).filter((d) => d.day < state.today && d.shipId === null);

const seconds = (days: DayPrice[]) => days.reduce((sum, d) => sum + d.seconds, 0);

/**
 * Saves the owner's ship, or submits it when `submit` is set. Submitting re-reads Hackatime with
 * the owner's own token, then covers every unpaid complete day (never today) and locks those days
 * and their Lapse entries until the ship is decided. A submitted ship is left due for sending to
 * Ari: the caller runs `deliverDue` once this has returned.
 */
export async function saveLiteShip(
  user: { id: string },
  projectId: string,
  input: ShipInput,
  screenshot: File | null,
  opts: { submit: boolean; hackatimeToken: string | null },
  now: Date = new Date(),
): Promise<SaveShipResult> {
  const participant = await getParticipant(user.id);
  const project = participant ? await ownedProject(user.id, projectId) : null;
  if (!participant || !project) return { ok: false, errors: { form: "that isn't your project" } };

  const valid = validateShip(input);
  if (!valid.ok) {
    const { codeUrl, playableUrl, description, form } = valid.errors;
    return { ok: false, errors: { codeUrl, playableUrl, description, form } };
  }
  if (opts.submit) {
    const unconfirmed = screenshotConfirmError(input.ackScreenshot);
    if (unconfirmed) return { ok: false, errors: { ackScreenshot: unconfirmed } };
    // A repository that's already in the unified database can't be shipped, unless an earlier ship
    // of this project with it was approved (that record is its own). Drafts aren't asked about, and
    // if the unified database can't answer, the submit goes on.
    const approved = await db().select().from(liteShips).where(and(eq(liteShips.projectId, project.id), eq(liteShips.status, "approved")));
    const taken = await repoTakenError(valid.value.codeUrl, approved.map((r) => contentOf(r).codeUrl));
    if (taken) return { ok: false, errors: { codeUrl: taken } };
  }
  const prepared = await prepareScreenshot(screenshot);
  if (!prepared.ok) return { ok: false, errors: { screenshot: prepared.error } };

  return cleanupScreenshot(prepared.uploaded, async (): Promise<SaveShipResult> => {
    if (opts.submit) {
      const owner = await loadUser(user.id);
      if (!owner?.slackId) return { ok: false, errors: { form: NO_SLACK_ID } };
      if (!owner.email) return { ok: false, errors: { form: NO_EMAIL } };
      const sync = await syncHackatime(user, opts.hackatimeToken, now);
      if (!sync.ok) {
        return {
          ok: false,
          errors: {
            form:
              sync.reason === "not_connected"
                ? "connect hackatime, then submit. we re-read your days before every ship"
                : "hackatime can't be reached right now, so nothing was submitted. try again in a minute",
          },
        };
      }
    }
    return db().transaction(async (tx): Promise<SaveShipResult> => {
      await lockParticipant(tx, user.id);
      const rows = await tx.select().from(liteShips).where(eq(liteShips.projectId, project.id));
      const open = rows.find((r) => r.status === "needs_changes") ?? rows.find((r) => r.status === "draft") ?? null;
      const previous = rows.filter((r) => r.status === "approved").sort(byNumberDesc)[0] ?? null;
      const screenshotKey = prepared.uploaded ?? (open ? contentOf(open).screenshotKey : previous ? contentOf(previous).screenshotKey : undefined);
      if (!screenshotKey) return { ok: false, errors: { screenshot: SCREENSHOT_REQUIRED } };
      const content: ShipContent = { ...valid.value, screenshotKey };
      const id = open?.id ?? randomUUID();
      const contentEnc = encrypt(content, shipBinding("content_enc", id));

      if (!opts.submit) {
        if (open) await tx.update(liteShips).set({ contentEnc, updatedAt: now }).where(eq(liteShips.id, id));
        else await tx.insert(liteShips).values({ id, projectId: project.id, contentEnc });
        return { ok: true, status: open?.status ?? "draft", number: open?.number ?? null };
      }

      if (rows.some((r) => r.status === "submitted")) return { ok: false, errors: { form: SHIP_IN_REVIEW } };
      const state = await loadState(tx, participant, now);
      const covering = coverable(state, project.id);
      if (seconds(covering) <= 0) return { ok: false, errors: { form: NOTHING_TO_PAY } };

      const number = open?.number ?? Math.max(0, ...rows.map((r) => r.number ?? 0)) + 1;
      const submitted = {
        number,
        status: "submitted" as const,
        contentEnc,
        submittedAt: now,
        throughDay: addDays(state.today, -1),
        messageEnc: null,
        decidedAt: null,
        decidedByUserId: null,
        updatedAt: now,
        // What Ari is asked to approve, frozen here, and a fresh outbox entry: this submission hasn't been sent anywhere yet.
        claimedTechnicalSeconds: covering.reduce((sum, d) => sum + d.technicalSeconds, 0),
        approvedTechnicalSeconds: null,
        ariShipId: null,
        ariSentAt: null,
        ariAttempts: 0,
        ariNextAttemptAt: now,
        ariError: null,
        ariFlag: null,
        ariFlagAt: null,
      };
      if (open) await tx.update(liteShips).set(submitted).where(eq(liteShips.id, id));
      else await tx.insert(liteShips).values({ id, projectId: project.id, ...submitted });
      // What Hackatime logged on the covered days, for metrics. Lapse time is already in it.
      const [logged] = await tx
        .select({ seconds: sum(liteDays.hackatimeSeconds) })
        .from(liteDays)
        .where(and(eq(liteDays.projectId, project.id), isNull(liteDays.shipId), lt(liteDays.day, state.today)));
      await tx.insert(shipSubmissions).values({ liteShipId: id, seconds: Number(logged?.seconds ?? 0), submittedAt: now });
      // Lock the covered days and their entries: nothing changes them while the ship is under review.
      await tx
        .update(liteDays)
        .set({ shipId: id })
        .where(and(eq(liteDays.projectId, project.id), isNull(liteDays.shipId), lt(liteDays.day, state.today)));
      // Entries written before today, and any entry whose recording carries time on a covered day,
      // whenever it was written: the reviewer can act on everything that affects the days being paid.
      const onCoveredDays = tx.select({ id: liteLapseTime.entryId }).from(liteLapseTime).where(lt(liteLapseTime.day, state.today));
      await tx
        .update(liteLapseEntries)
        .set({ shipId: id })
        .where(
          and(
            eq(liteLapseEntries.projectId, project.id),
            isNull(liteLapseEntries.shipId),
            or(lt(liteLapseEntries.day, state.today), inArray(liteLapseEntries.id, onCoveredDays)),
          ),
        );
      // A business review done before the ship was sent back still stands, unless this submit covers business work written
      // since. Entries are dated the day they are written, so anything dated on or after the day of the review counts as since.
      if (open?.businessReviewedAt) {
        const [newer] = await tx
          .select({ id: liteLapseEntries.id })
          .from(liteLapseEntries)
          .where(and(eq(liteLapseEntries.shipId, id), eq(liteLapseEntries.kind, "business"), gte(liteLapseEntries.day, dayOf(open.businessReviewedAt, participant.timezone))))
          .limit(1);
        if (newer) await tx.update(liteShips).set({ businessReviewedAt: null, businessReviewedByUserId: null }).where(eq(liteShips.id, id));
      }
      return { ok: true, status: "submitted", number };
    });
  });
}

export type LiteShipView = {
  id: string;
  number: number;
  status: Exclude<ShipStatus, "draft">;
  content: ShipContent;
  screenshotUrl: string | null;
  submittedAt: Date | null;
  throughDay: Day | null;
  /** The reviewer's note: what to change, why it was rejected, or what came with an approval. Never the internal justification. */
  message: string | null;
  days: number;
  seconds: number;
  /** What the ship's days are worth: paid coins for an approved ship, what it would pay while under review. Hundredths. */
  coins: number;
  /** The technical time the ship asked for, and what Ari approved when that was less. Null on ships from before Ari reviewed them. */
  claimedTechnicalSeconds: number | null;
  approvedTechnicalSeconds: number | null;
  /** Coins of an approved ship that aren't paid yet: its business time, still being reviewed. */
  businessPending: number;
};

export type ShipFormView = {
  number: number;
  status: "new" | "draft" | "needs_changes";
  content: ShipContent;
  screenshotUrl: string | null;
  /** The reviewer's note when the ship needs changes. */
  message: string | null;
  /** Another ship of this project is waiting for review. */
  inReview: boolean;
  covers: { days: number; seconds: number; coins: number; from: Day | null; to: Day | null };
};

const EMPTY: ShipContent = { codeUrl: "", playableUrl: "", description: "" };

/** What the owner sees for one project: the form for the next ship and every ship so far. */
export async function projectShips(conn: Conn, state: LiteState, projectId: string): Promise<{ form: ShipFormView; history: LiteShipView[] }> {
  const rows = await conn.select().from(liteShips).where(eq(liteShips.projectId, projectId));
  const open = rows.find((r) => r.status === "needs_changes") ?? rows.find((r) => r.status === "draft") ?? null;
  const numbered = rows.filter((r) => r.number !== null).sort(byNumberDesc);
  const previous = numbered.find((r) => r.status === "approved") ?? null;
  const content = open ? contentOf(open) : previous ? contentOf(previous) : EMPTY;
  const cover = coverable(state, projectId);
  const days = state.daysOf(projectId);

  const history = numbered.map((r): LiteShipView => {
      const mine = days.filter((d) => d.shipId === r.id);
      return {
        id: r.id,
        number: r.number!,
        status: r.status as LiteShipView["status"],
        content: contentOf(r),
        screenshotUrl: screenshotUrl(contentOf(r).screenshotKey),
        submittedAt: r.submittedAt,
        throughDay: r.throughDay,
        message: r.messageEnc ? decrypt<string>(r.messageEnc, shipBinding("message_enc", r.id)) : null,
        days: mine.length,
        seconds: seconds(mine),
        coins: mine.reduce((sum, d) => sum + d.coins, 0),
        claimedTechnicalSeconds: r.claimedTechnicalSeconds,
        approvedTechnicalSeconds: r.approvedTechnicalSeconds,
        businessPending: r.status === "approved" ? mine.reduce((sum, d) => sum + d.pendingCoins, 0) : 0,
      };
  });

  return {
    form: {
      number: open?.number ?? (numbered[0]?.number ?? 0) + 1,
      status: open ? (open.status as "draft" | "needs_changes") : "new",
      content,
      screenshotUrl: screenshotUrl(content.screenshotKey),
      message: open?.status === "needs_changes" && open.messageEnc ? decrypt<string>(open.messageEnc, shipBinding("message_enc", open.id)) : null,
      inReview: rows.some((r) => r.status === "submitted"),
      covers: {
        days: cover.length,
        seconds: seconds(cover),
        coins: cover.reduce((sum, d) => sum + d.coins, 0),
        from: cover[0]?.day ?? null,
        to: cover.at(-1)?.day ?? null,
      },
    },
    history,
  };
}

export type Payout = { shipId: string; projectId: string; number: number; paidAt: Date; days: number; coins: number; part: "technical" | "business" | "all" };

/**
 * The participant's payouts, newest first: one per approved ship, and a second one for a ship whose
 * business time was paid later than its technical time.
 */
export async function payoutHistory(conn: Conn, state: LiteState): Promise<Payout[]> {
  const byPayout = new Map<string, Omit<Payout, "number">>();
  for (const l of state.ledger) {
    const key = `${l.shipId}|${l.part}`;
    const p = byPayout.get(key) ?? { shipId: l.shipId, projectId: l.projectId, days: 0, coins: 0, paidAt: l.createdAt, part: l.part };
    p.days += 1;
    p.coins += l.coins;
    byPayout.set(key, p);
  }
  if (!byPayout.size) return [];
  const rows = await conn
    .select({ id: liteShips.id, number: liteShips.number })
    .from(liteShips)
    .where(inArray(liteShips.id, [...new Set([...byPayout.values()].map((p) => p.shipId))]));
  const numbers = new Map(rows.map((r) => [r.id, r.number ?? 0]));
  return [...byPayout.values()].map((p) => ({ ...p, number: numbers.get(p.shipId) ?? 0 })).sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime());
}

export type ShelvedShip = LiteShipView & { projectId: string };

/** Every numbered ship of every project the participant owns, most recently submitted first. Drafts are left out. */
export async function participantShips(conn: Conn, state: LiteState): Promise<ShelvedShip[]> {
  const all: ShelvedShip[] = [];
  // One after another: `conn` may be a transaction, which runs on a single connection.
  for (const p of state.projects) {
    const { history } = await projectShips(conn, state, p.id);
    all.push(...history.map((s) => ({ ...s, projectId: p.id })));
  }
  return all.sort((a, b) => (b.submittedAt?.getTime() ?? 0) - (a.submittedAt?.getTime() ?? 0));
}
