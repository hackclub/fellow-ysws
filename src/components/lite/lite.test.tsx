import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { navItems } from "@/components/SiteShell";
import { LiteShell, liteNavItems } from "./LiteShell";
import { TodayProgress } from "./TodayProgress";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));

describe("LiteShell", () => {
  it("carries Lite's name and navigation and nothing of Fund's", () => {
    render(
      <LiteShell signedIn isAdmin={false}>
        <main>page</main>
      </LiteShell>,
    );
    expect(screen.getByRole("link", { name: "Hack Club Fellows Lite" })).toHaveAttribute("href", "/");
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect([...nav.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["Projects", "Dashboard"]);
    expect(document.body.textContent).not.toMatch(/Fellows Fund|FELLOWS FUND/i);
    for (const a of document.querySelectorAll("a")) expect(a.getAttribute("href")).not.toMatch(/^\/(apply|submissions|docs)\b/);
  });

  it("offers sign-in to visitors and review to admins", () => {
    expect(liteNavItems(false, false).map((i) => i.href)).toEqual(["/", "/auth/start?next=/dashboard"]);
    expect(liteNavItems(true, true).map((i) => i.label)).toEqual(["Projects", "Dashboard", "Review"]);
  });

  it("leaves Fund's navigation as it was", () => {
    expect(navItems(false).map((i) => i.href)).toEqual(["/apply", "/submissions", "/docs", "/#faq"]);
    expect(navItems(true).at(-1)).toEqual({ href: "/admin", label: "Review" });
  });
});

describe("TodayProgress", () => {
  it("shows each source against 30 minutes and what today would earn", () => {
    render(<TodayProgress streak={5} todayProductive={false} todayMultiplier={105} totals={{ hackatimeSeconds: 600, lapseSeconds: 0 }} />);
    expect(screen.getByText("Hackatime: 10 of 30 minutes")).toBeInTheDocument();
    expect(screen.getByText("Lapse: 0 of 30 minutes")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Hackatime" })).toHaveAttribute("aria-valuenow", "33");
    expect(screen.getByTestId("lite-today")).toHaveTextContent(/makes today count at 1\.05x and keeps your 5-day streak/);
    expect(screen.getByTestId("lite-today")).toHaveTextContent(/aren't added together/);
  });

  it("says so once today counts, and caps the meter", () => {
    render(<TodayProgress streak={6} todayProductive todayMultiplier={105} totals={{ hackatimeSeconds: 5400, lapseSeconds: 1200 }} />);
    expect(screen.getByTestId("lite-today")).toHaveTextContent(/today counts: it earns 1\.05x\. your 6-day streak is safe/);
    expect(screen.getByRole("progressbar", { name: "Hackatime" })).toHaveAttribute("aria-valuenow", "100");
  });
});
