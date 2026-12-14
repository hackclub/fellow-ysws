import "server-only";
import { notFound, redirect } from "next/navigation";
import { assertAdmin, ForbiddenError, requireUserForAction } from "@/lib/auth/guards";
import { getCurrentUser, type CurrentUser } from "@/lib/auth/session";
import { requireLite } from "./config";
import { getParticipant, type Participant } from "./participants";

// Lite's own guards: the shared ones send people to Fund's sign-in, which doesn't exist on the Lite host.
// Call the page guard in EVERY Lite page, not just a layout: layouts and pages render in parallel.

const signIn = (returnTo: string) => `/auth/start?next=${encodeURIComponent(returnTo)}`;

/** For Lite pages: sends signed-out visitors to Lite sign-in, returning to `returnTo` afterwards. */
export async function requireLiteUser(returnTo: string): Promise<CurrentUser> {
  requireLite();
  const user = await getCurrentUser();
  if (!user) redirect(signIn(returnTo));
  return user;
}

/** For pages that need a joined participant: anyone who hasn't joined goes to the join step first. */
export async function requireLiteParticipant(returnTo: string): Promise<{ user: CurrentUser; participant: Participant }> {
  const user = await requireLiteUser(returnTo);
  const participant = await getParticipant(user.id);
  if (!participant) redirect(`/join?next=${encodeURIComponent(returnTo)}`);
  return { user, participant };
}

/** For Lite admin pages: non-admins get a 404 so the area isn't advertised. */
export async function requireLiteAdmin(returnTo = "/admin"): Promise<CurrentUser> {
  requireLite();
  const user = await getCurrentUser();
  if (!user) redirect(signIn(returnTo));
  if (!user.isAdmin) notFound();
  return user;
}

/** For Lite server actions: the signed-in user, or null when the session has gone. */
export async function liteActionUser(): Promise<CurrentUser | null> {
  requireLite();
  try {
    return await requireUserForAction();
  } catch (e) {
    if (e instanceof ForbiddenError) return null;
    throw e;
  }
}

/** For the Lite admin data layer and admin actions: throws for anyone not on the allowlist. */
export async function assertLiteAdmin(): Promise<CurrentUser> {
  requireLite();
  return assertAdmin();
}
