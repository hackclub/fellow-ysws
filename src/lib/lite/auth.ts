import "server-only";
import { CodeChallengeMethod, generateCodeVerifier, generateState, OAuth2Client } from "arctic";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { safeNext, saveFlow, takeFlow } from "@/lib/auth/flow-cookie";
import { fetchHackClubProfile, hackatime, hackclub } from "@/lib/auth/providers";
import { createSession, destroySession, getCurrentUser, upsertUser } from "@/lib/auth/session";
import { encrypt, randomToken, safeEqual } from "@/lib/crypto";
import { env } from "@/lib/env";
import { currentAnonId, linkAnonToUser, recordFunnelEvent } from "@/lib/funnel";
import { clearHackatimeToken, fetchHackatimeId, saveHackatimeToken, userHackatimeIdBinding } from "@/lib/hackatime";
import { saveGrant } from "@/lib/metrics/grants";
import { shippable } from "./address";
import { saveCheckout } from "./checkout";
import { requireLite } from "./config";

// Fellows Lite's own sign-in. It reuses the shared session, cookie and profile helpers, but talks to
// the providers with redirect addresses on the Lite host, returns to Lite pages, and never queues
// Fund's welcome message. What it records in the funnel is marked as Lite's.
// Paths are as the Lite host serves them: the flow cookie's /auth path covers /auth/start and /auth/callback.

const HOME = "/dashboard";
const next = (raw: string | null | undefined) => safeNext(raw, HOME);

function liteHackclub() {
  const e = env();
  return { ...hackclub(), client: new OAuth2Client(e.HACKCLUB_AUTH_CLIENT_ID, e.HACKCLUB_AUTH_CLIENT_SECRET, `${requireLite()}/auth/callback`) };
}

function liteHackatime() {
  const e = env();
  return { ...hackatime(), client: new OAuth2Client(e.HACKATIME_CLIENT_ID, e.HACKATIME_CLIENT_SECRET, `${requireLite()}/auth/hackatime/callback`) };
}

/** Returns the provider URL to redirect to. */
export async function startLiteSignIn(requestedNext: string | null): Promise<string> {
  const p = liteHackclub();
  const state = generateState();
  const verifier = generateCodeVerifier();
  await saveFlow("lite_hackclub", { state, verifier, next: next(requestedNext) });
  return p.client.createAuthorizationURLWithPKCE(p.authorize, state, CodeChallengeMethod.S256, verifier, p.scopes).toString();
}

/** Returns the Lite path to redirect to. */
export async function finishLiteSignIn(params: URLSearchParams): Promise<string> {
  const flow = await takeFlow("lite_hackclub");
  const code = params.get("code");
  const state = params.get("state") ?? "";
  if (!flow || !code || !safeEqual(state, flow.state)) return "/?signin=failed";

  const p = liteHackclub();
  const tokens = await p.client.validateAuthorizationCode(p.token, code, flow.verifier);
  const profile = await fetchHackClubProfile(tokens.accessToken());
  const { id } = await upsertUser(profile);
  await createSession(id);
  const anonId = await currentAnonId();
  if (anonId) await linkAnonToUser(anonId, id);
  await recordFunnelEvent("signed_in", { program: "lite", userId: id, anonId, dedupeKey: `signed_in:${id}` });
  return flow.next;
}

/** Where a checkout that can't go ahead lands: back in the shop, with a reason to show. */
const shopNotice = (reason: "denied" | "failed" | "mismatch" | "no-address") => `/shop?checkout=${reason}`;

/**
 * Starts a shop checkout for one item: a round trip through Hack Club Auth that asks for the
 * `address` scope, so the buyer confirms against the address Hack Club holds right now. The item id
 * rides in the flow cookie's `next`. Returns the URL to redirect to.
 */
export async function startLiteCheckout(itemId: string): Promise<string> {
  const user = await getCurrentUser();
  if (!user) return `/auth/start?next=${encodeURIComponent(`/shop/${itemId}/buy`)}`;
  const p = liteHackclub();
  const state = generateState();
  const verifier = generateCodeVerifier();
  await saveFlow("lite_shop", { state, verifier, next: itemId });
  const scopes = [...new Set([...p.scopes, "address"])];
  return p.client.createAuthorizationURLWithPKCE(p.authorize, state, CodeChallengeMethod.S256, verifier, scopes).toString();
}

/**
 * Handles Hack Club Auth's redirect to the one Lite callback address. A checkout and a sign-in both
 * come back here; the saved flow whose state matches says which it is.
 */
export async function finishLiteCallback(params: URLSearchParams): Promise<string> {
  const checkout = await takeFlow("lite_shop");
  if (checkout && safeEqual(params.get("state") ?? "", checkout.state)) return finishLiteCheckout(checkout, params);
  return finishLiteSignIn(params);
}

async function finishLiteCheckout(flow: { verifier: string; next: string }, params: URLSearchParams): Promise<string> {
  const itemId = flow.next;
  const user = await getCurrentUser();
  if (!user) return `/auth/start?next=${encodeURIComponent("/shop")}`;
  if (params.get("error")) return shopNotice("denied");
  const code = params.get("code");
  if (!code) return shopNotice("failed");

  const p = liteHackclub();
  let profile;
  try {
    const tokens = await p.client.validateAuthorizationCode(p.token, code, flow.verifier);
    profile = await fetchHackClubProfile(tokens.accessToken());
  } catch {
    return shopNotice("failed");
  }
  // The address must belong to the person buying, not to whoever else is signed in at Hack Club Auth.
  if (profile.sub !== user.hcId) return shopNotice("mismatch");
  if (!shippable(profile.address)) return shopNotice("no-address");
  await saveCheckout({ userId: user.id, itemId, address: profile.address, token: randomToken(16) });
  return `/shop/${itemId}/confirm`;
}

export async function startLiteHackatime(requestedNext: string | null): Promise<string> {
  const back = next(requestedNext);
  const user = await getCurrentUser();
  if (!user) return `/auth/start?next=${encodeURIComponent(back)}`;
  const p = liteHackatime();
  const state = generateState();
  const verifier = generateCodeVerifier();
  await saveFlow("lite_hackatime", { state, verifier, next: back });
  return p.client.createAuthorizationURLWithPKCE(p.authorize, state, CodeChallengeMethod.S256, verifier, p.scopes).toString();
}

const withFlag = (path: string, flag: string) => `${path}${path.includes("?") ? "&" : "?"}hackatime=${flag}`;

export async function finishLiteHackatime(params: URLSearchParams): Promise<string> {
  const user = await getCurrentUser();
  const flow = await takeFlow("lite_hackatime");
  const back = next(flow?.next);
  if (!user) return `/auth/start?next=${encodeURIComponent(back)}`;
  if (params.get("error")) {
    await clearHackatimeToken();
    return withFlag(back, "denied");
  }
  const code = params.get("code");
  const state = params.get("state") ?? "";
  if (!flow || !code || !safeEqual(state, flow.state)) return withFlag(back, "failed");

  const p = liteHackatime();
  let accessToken: string;
  try {
    accessToken = (await p.client.validateAuthorizationCode(p.token, code, flow.verifier)).accessToken();
  } catch {
    return withFlag(back, "failed");
  }
  await saveHackatimeToken(user.id, accessToken);
  await saveGrant(user.id, accessToken);
  const hackatimeId = await fetchHackatimeId(accessToken);
  await db()
    .update(users)
    .set({
      hackatimeConnectedAt: new Date(),
      ...(hackatimeId ? { hackatimeIdEnc: encrypt(hackatimeId, userHackatimeIdBinding(user.id)) } : {}),
    })
    .where(eq(users.id, user.id));
  await recordFunnelEvent("hackatime_connected", { program: "lite", userId: user.id, dedupeKey: `hackatime_connected:${user.id}` });
  return back;
}

export async function liteSignOut() {
  requireLite();
  await destroySession();
  await clearHackatimeToken();
}
