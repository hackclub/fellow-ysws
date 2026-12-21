import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { config, proxy } from "./proxy";

const FUND = "http://localhost:3000";
const LITE = "http://lite.localhost:3000";

function request(url: string, opts: { cookie?: string; headers?: Record<string, string> } = {}) {
  const u = new URL(url);
  return new NextRequest(url, { headers: { host: u.host, ...(opts.cookie ? { cookie: opts.cookie } : {}), ...opts.headers } });
}

const rewrite = (res: Response) => res.headers.get("x-middleware-rewrite");
const programSeen = (res: Response) => res.headers.get("x-middleware-request-x-ff-program");
const ANON = "ff_anon=abc";

afterEach(() => {
  delete process.env.LITE_APP_URL;
});

describe("Lite host", () => {
  const on = () => (process.env.LITE_APP_URL = LITE);

  it("rewrites every path under /lite and marks the request", () => {
    on();
    const home = proxy(request(`${LITE}/`));
    expect(new URL(rewrite(home)!).pathname).toBe("/lite");
    expect(programSeen(home)).toBe("lite");
    expect(new URL(rewrite(proxy(request(`${LITE}/dashboard?x=1`)))!).pathname).toBe("/lite/dashboard");
    expect(new URL(rewrite(proxy(request(`${LITE}/dashboard?x=1`)))!).search).toBe("?x=1");
  });

  it("sends Fund paths somewhere that doesn't exist", () => {
    on();
    for (const path of ["/apply", "/submissions", "/auth/hackclub/start", "/test-oauth/hackclub/oauth/authorize", "/lite/dashboard"]) {
      expect(new URL(rewrite(proxy(request(`${LITE}${path}`)))!).pathname).toBe(`/lite${path}`);
    }
  });

  it("sends a signed-out admin request to Lite sign-in, not Fund's", () => {
    on();
    const res = proxy(request(`${LITE}/admin/ships/1`));
    expect(res.status).toBe(307);
    const to = new URL(res.headers.get("location")!);
    expect(to.host).toBe("lite.localhost:3000");
    expect(to.pathname).toBe("/auth/start");
    expect(to.searchParams.get("next")).toBe("/admin/ships/1");
  });

  it("lets a signed-in admin request through to the page's own guard", () => {
    on();
    const res = proxy(request(`${LITE}/admin`, { cookie: "ff_session=tok" }));
    expect(new URL(rewrite(res)!).pathname).toBe("/lite/admin");
  });
});

describe("Lite host: the anonymous id", () => {
  const on = () => (process.env.LITE_APP_URL = LITE);

  it("is made on a first page visit, passed to that same request, and kept after", () => {
    on();
    const first = proxy(request(`${LITE}/`));
    const id = /^ff_anon=([^;]+)/.exec(first.headers.get("set-cookie") ?? "")?.[1];
    expect(id).toBeTruthy();
    expect(first.headers.get("x-middleware-request-x-ff-anon")).toBe(id);
    expect(first.headers.get("set-cookie")).not.toMatch(/domain=/i);
    expect(new URL(rewrite(first)!).pathname).toBe("/lite");
    const again = proxy(request(`${LITE}/projects`, { cookie: ANON }));
    expect(again.headers.get("set-cookie")).toBeNull();
    expect(new URL(rewrite(again)!).pathname).toBe("/lite/projects");
  });

  it("is not made for sign-in, webhooks or the admin redirect", () => {
    on();
    for (const path of ["/auth/callback?code=x", "/api/webhooks/ari", "/admin"]) {
      expect(proxy(request(`${LITE}${path}`)).headers.get("set-cookie")).toBeNull();
    }
  });
});

describe("Fund host", () => {
  it("answers not found for Lite paths, with Lite on or off", () => {
    for (const lite of [LITE, undefined]) {
      if (lite) process.env.LITE_APP_URL = lite;
      else delete process.env.LITE_APP_URL;
      for (const path of ["/lite", "/lite/dashboard", "/lite/admin"]) {
        const res = proxy(request(`${FUND}${path}`, { cookie: ANON }));
        expect(new URL(rewrite(res)!).pathname).toBe("/_lite-not-found");
        expect(programSeen(res)).toBeNull();
      }
    }
  });

  it("refuses a forged program header", () => {
    process.env.LITE_APP_URL = LITE;
    const res = proxy(request(`${FUND}/apply`, { cookie: ANON, headers: { "x-ff-program": "lite" } }));
    expect(new URL(rewrite(res)!).pathname).toBe("/_lite-not-found");
  });

  it("passes auth callbacks and the mock provider straight through", () => {
    process.env.LITE_APP_URL = LITE;
    for (const path of ["/auth/hackclub/callback?code=x", "/test-oauth/hackclub/oauth/authorize"]) {
      const res = proxy(request(`${FUND}${path}`));
      expect(rewrite(res)).toBeNull();
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(res.headers.get("x-middleware-next")).toBe("1");
    }
  });

  it("keeps the admin backstop and the anonymous id as they were", () => {
    process.env.LITE_APP_URL = LITE;
    const admin = proxy(request(`${FUND}/admin/funnel`));
    expect(new URL(admin.headers.get("location")!).pathname).toBe("/auth/hackclub/start");
    const first = proxy(request(`${FUND}/apply`));
    expect(first.headers.get("set-cookie")).toMatch(/^ff_anon=/);
    expect(rewrite(first)).toBeNull();
    const again = proxy(request(`${FUND}/apply`, { cookie: ANON }));
    expect(again.headers.get("set-cookie")).toBeNull();
  });

  it("doesn't treat a path that merely starts with /lite as Lite", () => {
    const res = proxy(request(`${FUND}/literature`, { cookie: ANON }));
    expect(rewrite(res)).toBeNull();
  });
});

describe("matcher", () => {
  const re = new RegExp(`^${config.matcher[0]}$`);
  it("covers pages and auth paths but not assets", () => {
    expect(re.test("/apply")).toBe(true);
    expect(re.test("/auth/hackclub/start")).toBe(true);
    expect(re.test("/_next/static/x.js")).toBe(false);
    expect(re.test("/fellows/fellow-1.webp")).toBe(false);
  });
});
