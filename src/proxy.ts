import { NextResponse, type NextRequest } from "next/server";

const ANON_COOKIE = "ff_anon";
// Mirrors SESSION_COOKIE in lib/auth/session.ts (not imported: that module pulls in the db).
const SESSION_COOKIE = "ff_session";
export const ANON_HEADER = "x-ff-anon";
/** Set on requests to the Fellows Lite host so the root layout renders the Lite shell. */
export const PROGRAM_HEADER = "x-ff-program";

/** Fellows Lite's host (with port), or null while Lite is switched off. */
function liteHost(): string | null {
  try {
    return process.env.LITE_APP_URL ? new URL(process.env.LITE_APP_URL).host.toLowerCase() : null;
  } catch {
    return null;
  }
}

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/**
 * The Lite host serves only the pages under /lite: every path is rewritten there, so a Fund path
 * (/apply, /auth/hackclub/start) finds nothing. Its admin backstop sends to Lite's own sign-in.
 */
function liteProxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (under(pathname, "/admin") && !req.cookies.get(SESSION_COOKIE)?.value) {
    const url = req.nextUrl.clone();
    url.pathname = "/auth/start";
    url.search = `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }
  const url = req.nextUrl.clone();
  url.pathname = `/lite${pathname === "/" ? "" : pathname}`;
  const headers = new Headers(req.headers);
  headers.set(PROGRAM_HEADER, "lite");
  // Sign-in and Ari's webhook aren't pages: nothing there counts a visit, so they get no id.
  if (under(pathname, "/auth") || under(pathname, "/api") || req.cookies.get(ANON_COOKIE)?.value) return NextResponse.rewrite(url, { request: { headers } });
  const id = crypto.randomUUID();
  headers.set(ANON_HEADER, id);
  return withAnonId(NextResponse.rewrite(url, { request: { headers } }), req, id);
}

/** Keeps the anonymous id in a cookie of this host only: Fund and Lite each have their own. */
function withAnonId(res: NextResponse, req: NextRequest, id: string) {
  res.cookies.set(ANON_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 365 * 86_400,
  });
  return res;
}

/** Gives every browser a first-party anonymous id for funnel counting. No IP or UA is stored. */
export function proxy(req: NextRequest) {
  // Backstop for /admin: no session cookie means no admin, so never let the request reach a page.
  // Pages still call requireAdmin() themselves; this only catches a page that forgets to.
  const { pathname } = req.nextUrl;
  const lite = liteHost();
  if (lite && req.headers.get("host")?.toLowerCase() === lite) return liteProxy(req);
  // Everywhere else Lite doesn't exist: its pages are not found and its header can't be forged.
  if (under(pathname, "/lite") || req.headers.has(PROGRAM_HEADER)) {
    const url = req.nextUrl.clone();
    url.pathname = "/_lite-not-found";
    const headers = new Headers(req.headers);
    headers.delete(PROGRAM_HEADER);
    return NextResponse.rewrite(url, { request: { headers } });
  }
  // Auth callbacks and the test-only mock provider pass straight through, as before Lite.
  if (pathname.startsWith("/auth/") || pathname.startsWith("/test-oauth/")) return NextResponse.next();
  if ((pathname === "/admin" || pathname.startsWith("/admin/")) && !req.cookies.get(SESSION_COOKIE)?.value) {
    const url = req.nextUrl.clone();
    url.pathname = "/auth/hackclub/start";
    url.search = `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }
  const existing = req.cookies.get(ANON_COOKIE)?.value;
  if (existing) return NextResponse.next();
  const id = crypto.randomUUID();
  // Expose the new id to this same request; the cookie is only readable from the next one.
  const headers = new Headers(req.headers);
  headers.set(ANON_HEADER, id);
  return withAnonId(NextResponse.next({ request: { headers } }), req, id);
}

export const config = {
  // Pages only: skip assets and Next internals. Auth callbacks and the test-only mock provider are
  // matched so the Lite host can refuse them, and pass straight through on every other host.
  matcher: ["/((?!_next/|favicon.ico|.*\\.[a-z0-9]+$).*)"],
};
