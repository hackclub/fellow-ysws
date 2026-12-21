import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fundFooterLinks, navItems } from "@/components/SiteShell";
import { LiteShell, liteNavItems } from "./LiteShell";
import { TodayProgress } from "./TodayProgress";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }) }));

const shell = (signedIn: boolean, pathname: string) => {
  nav.pathname = pathname;
  return render(
    <LiteShell signedIn={signedIn} isAdmin={false} fundUrl="https://fund.test">
      <main>page</main>
    </LiteShell>,
  );
};
const mainLinks = () => [...screen.getByRole("navigation", { name: "Main" }).querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]);

describe("LiteShell", () => {
  it("keeps the header Lite's own, and links to Fund only from the footer", () => {
    shell(false, "/");
    expect(screen.getByRole("link", { name: "Hack Club Fellows Lite™" })).toHaveAttribute("href", "/");
    expect(mainLinks().map(([text]) => text)).toEqual(["How it works", "Lite or Fund?", "FAQ", "Sign in"]);
    expect(document.querySelector("header")!.textContent).not.toMatch(/Fellows Fund|FELLOWS FUND/i);
    for (const a of document.querySelectorAll("a")) expect(a.getAttribute("href")).not.toMatch(/^\/(apply|submissions|docs)\b/);

    const footer = screen.getByRole("navigation", { name: "Footer" });
    expect([...footer.querySelector("div")!.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Join FELLOWS LITE™", "/auth/start?next=/dashboard"],
      ["Projects", "/projects"],
      ["FELLOWS FUND™", "https://fund.test"],
      ["FAQ", "/#faq"],
    ]);
    expect(screen.getByRole("link", { name: "Privacy and terms" })).toBeInTheDocument();
  });

  it("has no navigation bar once signed in: every page inside has only the way back to the city", () => {
    // A participant's own project pages keep the link; the public ones have a frame of their own (below).
    for (const path of ["/projects/new", "/projects/0b0e7a52-6f0c-4c58-9d0f-3f1f0c8a2b11", "/admin"]) {
      const { unmount } = shell(true, path);
      expect(document.querySelector("header")).toBeNull();
      expect(mainLinks()).toEqual([["← Back to the city", "/dashboard"]]);
      unmount();
    }
  });

  it("has no footer once signed in, on any page", () => {
    for (const path of ["/", "/dashboard", "/projects/new", "/shop", "/projects", "/p/tiny-synth-a1b2c3"]) {
      const { unmount } = shell(true, path);
      expect(screen.queryByRole("navigation", { name: "Footer" })).toBeNull();
      expect(document.querySelector(".site-footer")).toBeNull();
      unmount();
    }
  });

  it("puts nothing above the city itself, the join step, the shop or the garage", () => {
    // The shop carries its own way back in its bar, and the garage's way back is its door.
    for (const path of ["/dashboard", "/join", "/shop", "/shop/orders", "/hq"]) {
      const { unmount } = shell(true, path);
      expect(document.querySelector("header")).toBeNull();
      expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
      unmount();
    }
  });

  it("leaves the public project pages to their own frame, signed in or not", () => {
    for (const signedIn of [true, false]) {
      for (const path of ["/projects", "/p/tiny-synth-a1b2c3"]) {
        const { unmount } = shell(signedIn, path);
        expect(document.querySelector("header")).toBeNull();
        expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
        expect(screen.queryByRole("link", { name: /Back to the city/ })).toBeNull();
        unmount();
      }
    }
  });

  it("keeps the site's navigation on the home page, and for visitors everywhere but the public project pages", () => {
    shell(true, "/").unmount();
    shell(true, "/");
    expect(mainLinks().map(([text]) => text)).toEqual(["How it works", "Lite or Fund?", "FAQ", "Dashboard", "Shop"]);
    document.body.innerHTML = "";
    shell(false, "/projects/new");
    expect(mainLinks().map(([text]) => text)).toContain("Sign in");
  });

  it("offers sign-in to visitors and review to admins", () => {
    expect(liteNavItems(false, false).map((i) => i.href)).toEqual(["/#how", "/#compare", "/#faq", "/auth/start?next=/dashboard"]);
    expect(liteNavItems(true, true).map((i) => i.label)).toEqual(["How it works", "Lite or Fund?", "FAQ", "Dashboard", "Shop", "Review"]);
  });
});

describe("Fund navigation and footer", () => {
  it("shows visitors four links, applicants their submissions, admins the review area", () => {
    expect(navItems(false, false).map((i) => i.href)).toEqual(["/apply", "/#how", "/#compare", "/#faq"]);
    expect(navItems(true, false).at(-1)).toEqual({ href: "/submissions", label: "Submissions" });
    expect(navItems(true, true).at(-1)).toEqual({ href: "/admin", label: "Review" });
  });

  it("lists Fellows Lite in the footer only while Lite has an address", () => {
    expect(fundFooterLinks("https://lite.test").map((l) => l.label)).toEqual(["Apply to FELLOWS FUND™", "FELLOWS LITE™", "Docs", "FAQ"]);
    expect(fundFooterLinks(null).map((l) => l.label)).toEqual(["Apply to FELLOWS FUND™", "Docs", "FAQ"]);
  });
});

describe("TodayProgress", () => {
  it("shows each source against 30 minutes and what today would earn", () => {
    render(<TodayProgress streak={5} todayProductive={false} todayMultiplier={105} totals={{ technicalSeconds: 600, businessSeconds: 0 }} />);
    expect(screen.getByText("Technical: 10 of 30 minutes")).toBeInTheDocument();
    expect(screen.getByText("Business: 0 of 30 minutes")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Technical" })).toHaveAttribute("aria-valuenow", "33");
    expect(screen.getByTestId("lite-today-detail")).toHaveTextContent(/makes today count at 1\.05x and keeps your 5-day streak/);
    expect(screen.getByTestId("lite-today-detail")).toHaveTextContent(/aren't added together/);
  });

  it("says so once today counts, and caps the meter", () => {
    render(<TodayProgress streak={6} todayProductive todayMultiplier={105} totals={{ technicalSeconds: 5400, businessSeconds: 1200 }} />);
    expect(screen.getByTestId("lite-today-detail")).toHaveTextContent(/today counts: it earns 1\.05x\. your 6-day streak is safe/);
    expect(screen.getByRole("progressbar", { name: "Technical" })).toHaveAttribute("aria-valuenow", "100");
  });
});
