import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import { db, type Db } from "@/db";
import { liteDays, liteLapseEntries, liteShips } from "@/db/schema";
import { validateShip, type ShipContent, type ShipInput, type ShipStatus } from "@/lib/applications/shared";
import { decrypt, encrypt } from "@/lib/crypto";
import type { Tx } from "@/lib/locks";
import { cleanupScreenshot, prepareScreenshot } from "@/lib/screenshots/resolve";
import { screenshotUrl } from "@/lib/screenshots/store";
import { SCREENSHOT_REQUIRED } from "@/lib/screenshots/upload";
import { lockParticipant, shipBinding } from "./keys";
import { syncHackatime } from "./log";
import { getParticipant } from "./participants";
import { ownedProject } from "./projects";
import { loadState, type DayPrice, type LiteState } from "./state";
import { addDays, type Day } from "./time";

type Conn = Db | Tx;
type ShipRow = typeof liteShips.$inferSelect;

export type LiteShipErrors = Partial<Record<"codeUrl" | "playableUrl" | "description" | "screenshot" | "form", string>>;
export type SaveShipResult = { ok: true; status: ShipStatus; number: number | null } | { ok: false; errors: LiteShipErrors };

export const NOTHING_TO_PAY = "there are no complete days to pay yet. today's work goes into your next ship";
export const SHIP_IN_REVIEW = "a ship of this project is still under review. you can submit again once it's decided";

const contentOf = (row: ShipRow) => decrypt<ShipContent>(row.contentEnc, shipBinding("content_enc", row.id));
const byNumberDesc = (a: ShipRow, b: ShipRow) => (b.number ?? 0) - (a.number ?? 0);

/** The days a new submission would cover: unpaid, not already in a ship, and before today. */
export const coverable = (state: LiteState, projectId: string): DayPrice[] =>
  state.unpaidOf(projectId).filter((d) => d.day < state.today && d.shipId === null);

const seconds = (days: DayPrice[]) => days.reduce((sum, d) => sum + d.hackatimeSeconds + d.lapseSeconds, 0);

/**
 * Saves the owner's ship, or submits it when `submit` is set. Submitting re-reads Hackatime with
 * the owner's own token, then covers every unpaid complete day (never today) and locks those days
 * and their Lapse entries until the ship is decided.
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
  const prepared = await prepareScreenshot(screenshot);
  if (!prepared.ok) return { ok: false, errors: { screenshot: prepared.error } };

  return cleanupScreenshot(prepared.uploaded, async (): Promise<SaveShipResult> => {
    if (opts.submit) {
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
      if (seconds(coverable(state, project.id)) <= 0) return { ok: false, errors: { form: NOTHING_TO_PAY } };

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
      };
      if (open) await tx.update(liteShips).set(submitted).where(eq(liteShips.id, id));
      else await tx.insert(liteShips).values({ id, projectId: project.id, ...submitted });
      // Lock the covered days and their entries: nothing changes them while the ship is under review.
      await tx
        .update(liteDays)
        .set({ shipId: id })
        .where(and(eq(liteDays.projectId, project.id), isNull(liteDays.shipId), lt(liteDays.day, state.today)));
      await tx
        .update(liteLapseEntries)
        .set({ shipId: id })
        .where(and(eq(liteLapseEntries.projectId, project.id), isNull(liteLapseEntries.shipId), lt(liteLapseEntries.day, state.today)));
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
  /** The reviewer's note or rejection message. Never the internal justification. */
  message: string | null;
  days: number;
  seconds: number;
  /** Paid coins for an approved ship; what it would pay while under review. Hundredths. */
  coins: number;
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

export type Payout = { shipId: string; projectId: string; number: number; paidAt: Date; days: number; coins: number };

/** The participant's payouts, one per approved ship, newest first. */
export async function payoutHistory(conn: Conn, state: LiteState): Promise<Payout[]> {
  const byShip = new Map<string, { projectId: string; days: number; coins: number; paidAt: Date }>();
  for (const l of state.ledger) {
    const p = byShip.get(l.shipId) ?? { projectId: l.projectId, days: 0, coins: 0, paidAt: l.createdAt };
    p.days += 1;
    p.coins += l.coins;
    byShip.set(l.shipId, p);
  }
  if (!byShip.size) return [];
  const rows = await conn
    .select({ id: liteShips.id, number: liteShips.number })
    .from(liteShips)
    .where(inArray(liteShips.id, [...byShip.keys()]));
  return rows
    .map((r) => ({ shipId: r.id, number: r.number ?? 0, ...byShip.get(r.id)! }))
    .sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime());
}
