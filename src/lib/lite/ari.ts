import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

// Everything that knows Ari's wire format: what Lite sends it, how both directions are signed, and
// how its deliveries are read. See docs/ari.md. Nothing outside this file names an Ari field.

/** Where and how to send ships, or null while Ari isn't configured: ships are then sent nowhere. */
export function ariSending(): { url: string; secret: string } | null {
  const { LITE_ARI_INGEST_URL: url, LITE_ARI_SIGNING_SECRET: secret } = env();
  return url && secret ? { url, secret } : null;
}

/** The secret Ari signs its deliveries with, or null while the decision webhook is off. */
export const ariOutboundSecret = (): string | null => env().LITE_ARI_OUTBOUND_SECRET ?? null;

const hex = (secret: string, text: string) => createHmac("sha256", secret).update(text, "utf8").digest("hex");
const unix = (now: Date) => Math.floor(now.getTime() / 1000);
/** Ari and Lite both refuse anything signed more than this long ago. */
const WINDOW_SECONDS = 300;

/** The two headers Ari wants on a request: the time, and an HMAC of `<time>.<body>` with the signing secret. */
export function signForAri(secret: string, body: string, now: Date = new Date()): Record<"X-Ari-Timestamp" | "X-Ari-Signature", string> {
  const timestamp = String(unix(now));
  return { "X-Ari-Timestamp": timestamp, "X-Ari-Signature": hex(secret, `${timestamp}.${body}`) };
}

export type AriDeliveryHeaders = { timestamp: string | null; deliveryId: string | null; signature: string | null };

/** Whether a delivery really came from Ari, just now: an HMAC of `<time>.<delivery id>.<raw body>` with the outbound secret. */
export function verifyFromAri(secret: string, headers: AriDeliveryHeaders, rawBody: string, now: Date = new Date()): boolean {
  const { timestamp, deliveryId, signature } = headers;
  if (!timestamp || !deliveryId || !signature || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(unix(now) - Number(timestamp)) > WINDOW_SECONDS) return false;
  const expected = Buffer.from(hex(secret, `${timestamp}.${deliveryId}.${rawBody}`), "utf8");
  const given = Buffer.from(signature.trim().toLowerCase(), "utf8");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export type AriShip = {
  /** The Lite project's id: Ari knows a project by one id and counts its ships as versions. */
  projectId: string;
  projectName: string;
  projectUrl: string | null;
  number: number;
  maker: { name: string; email: string; slackId: string; hackatimeId: string | null };
  codeUrl: string;
  playableUrl: string;
  screenshotUrl: string | null;
  description: string;
  /** Technical time only. Business time is reviewed in Lite and never sent. */
  technicalSeconds: number;
  /** The Hackatime project it's built in, or all of them ("a, b"). */
  hackatimeProject: string;
  /** How many Hackatime projects that is. */
  hackatimeProjectCount?: number;
  covers: { from: string | null; to: string | null };
  fundClaimedSeconds: number;
  /** Set from a project's second submission on; `note` is what the reviewer last asked for, if anything. */
  update: { note: string | null } | null;
};

const MAX_PROGRAM_SECONDS = 3_600_000;
const hours = (seconds: number) => `${(seconds / 3600).toFixed(1)}h`;

/**
 * The body Lite sends for a ship. The time goes as `program_seconds`, time the program vouches for,
 * which a reviewer can lower and never raise. No Hackatime project and no journals are sent as
 * sources of time: Ari would count them, and business work is not Ari's to review.
 */
export function ariIngestBody(ship: AriShip): string {
  const meta: Record<string, string> = {
    "Lite ship": `#${ship.number}`,
    "Days covered": ship.covers.from && ship.covers.to ? (ship.covers.from === ship.covers.to ? ship.covers.from : `${ship.covers.from} to ${ship.covers.to}`) : "none",
    [(ship.hackatimeProjectCount ?? 1) > 1 ? "Hackatime projects" : "Hackatime project"]: ship.hackatimeProject,
    [(ship.hackatimeProjectCount ?? 1) > 1 ? "Fellows Fund claim on these Hackatime projects" : "Fellows Fund claim on this Hackatime project"]: ship.fundClaimedSeconds > 0 ? hours(ship.fundClaimedSeconds) : "none",
    "About the hours": "technical time only, vouched for by Fellows Lite. business work is reviewed in Lite and is not part of this ship.",
  };
  if (ship.projectUrl) meta["Project page"] = ship.projectUrl;
  return JSON.stringify({
    external_id: ship.projectId,
    title: ship.projectName,
    description: ship.description,
    maker: {
      email: ship.maker.email,
      name: ship.maker.name,
      slack_id: ship.maker.slackId,
      ...(ship.maker.hackatimeId ? { hackatime_id: ship.maker.hackatimeId } : {}),
      program_seconds: Math.max(0, Math.min(MAX_PROGRAM_SECONDS, Math.floor(ship.technicalSeconds))),
    },
    repo_url: ship.codeUrl,
    demo_url: ship.playableUrl,
    thumbnail_url: ship.screenshotUrl ?? "",
    track: "software",
    meta,
    ...(ship.update ? { is_update: true, ...(ship.update.note ? { update_message: `changes were asked for: ${ship.update.note}`.slice(0, 2000) } : {}) } : {}),
  });
}

/** What Ari's answer to a send means for the outbox. */
export type AriSendOutcome =
  | { kind: "accepted"; ariId: string | null }
  /** Ari will never take this body: a bad signature, an unknown program or an invalid field. */
  | { kind: "refused"; detail: string }
  | { kind: "retry"; detail: string };

/** 202, a duplicate (200) and "already queued" (409) all mean Ari holds the ship. Other 4xx are final, except 408 and 429. */
export function readAriAnswer(status: number, body: unknown): AriSendOutcome {
  const o = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 80) : null);
  if ((status >= 200 && status < 300) || (status === 409 && o.error === "already_queued")) return { kind: "accepted", ariId: text(o.id) };
  const detail = [String(status), text(o.error), text(o.field)].filter(Boolean).join(" ");
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) return { kind: "refused", detail };
  return { kind: "retry", detail };
}

export type AriDecision = "approve" | "needs_changes" | "reject";

export type AriDelivery =
  | {
      kind: "decision";
      decision: AriDecision;
      projectId: string;
      ariId: string | null;
      /** Ari's note to the maker. Can be empty. */
      note: string;
      /** The reviewer's own notes. Never shown to the participant. */
      internalNote: string;
      /** The program-vouched time Ari settled on, or null when it didn't say. */
      approvedSeconds: number | null;
      reviewer: string | null;
    }
  /** Something Ari did after deciding. Lite records it and changes nothing. */
  | { kind: "flag"; flag: string; projectId: string; ariId: string | null }
  /** A delivery Lite has no use for, such as a reviewer's edit to the ship's title. */
  | { kind: "ignored"; event: string };

const DECISIONS: Record<string, { event: string; decision: AriDecision }> = {
  approved: { event: "review.approved", decision: "approve" },
  changes: { event: "review.changes", decision: "needs_changes" },
  rejected: { event: "review.rejected", decision: "reject" },
};

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const wholeSeconds = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);

/** Reads a delivery's body. Null when it isn't a JSON object naming an event. */
export function parseFromAri(rawBody: string): AriDelivery | null {
  let body: Record<string, unknown>;
  try {
    body = obj(JSON.parse(rawBody));
  } catch {
    return null;
  }
  const event = str(body.event);
  if (!event) return null;
  const projectId = str(body.external_id);
  const ariId = str(body.id) || null;
  const review = obj(body.review);

  const decided = DECISIONS[str(body.decision)];
  if (decided && decided.event === event) {
    if (!projectId) return null;
    const justification = obj(review.justification);
    return {
      kind: "decision",
      decision: decided.decision,
      projectId,
      ariId,
      note: str(review.note_to_maker).slice(0, 4000),
      internalNote: [str(review.audit_note), str(justification.deflation_reason)].filter(Boolean).join("\n\n").slice(0, 4000),
      // The program slice is the time Lite vouched for, after the reviewer's cut. The total is the same thing when nothing else was counted.
      approvedSeconds: wholeSeconds(obj(review.seconds_breakdown).program) ?? wholeSeconds(review.approved_seconds),
      reviewer: str(obj(review.reviewer).email) || null,
    };
  }
  if (event === "review.reverted" || event === "review.requeued") return projectId ? { kind: "flag", flag: event, projectId, ariId } : null;
  if (event === "review.fraud") {
    const verdict = str(obj(body.fraud).verdict) || "unknown";
    return projectId ? { kind: "flag", flag: `review.fraud:${verdict}`.slice(0, 60), projectId, ariId } : null;
  }
  return { kind: "ignored", event: event.slice(0, 60) };
}
