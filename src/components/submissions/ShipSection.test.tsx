import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PortalShips, ShipView } from "@/lib/prototypes/service";

vi.mock("@/app/submissions/ship-actions", () => ({ saveShipAction: vi.fn(), addMyHoursAction: vi.fn() }));
vi.mock("@/lib/screenshots/store", () => ({ screenshotUrl: (k?: string) => (k ? `https://shots.example/${k}` : null) }));
const { ShipSection } = await import("./ShipSection");

const H = 3600;
const ship = (over: Partial<ShipView>): ShipView => ({
  id: "s",
  applicationId: "a",
  number: 1,
  status: "approved",
  content: { codeUrl: "https://github.com/a/b", playableUrl: "https://b.example.com", description: "d" },
  savedAt: new Date("2026-12-01"),
  submittedAt: new Date("2026-12-01"),
  reviewedAt: new Date("2026-12-02"),
  message: null,
  contributions: [
    {
      userId: "f", name: "Ana", project: "synth", hackatimeId: "1", loggedSeconds: 30 * H, claimedSeconds: 0, availableSeconds: 30 * H, putInSeconds: 12 * H, readAt: new Date(), airtable: null,
      projects: [{ name: "synth", loggedSeconds: 30 * H, claimedSeconds: 0, availableSeconds: 30 * H, putInSeconds: 12 * H }],
    },
    {
      userId: "p", name: "Ben", project: "b", hackatimeId: "2", loggedSeconds: 10 * H, claimedSeconds: 0, availableSeconds: 10 * H, putInSeconds: 8 * H, readAt: new Date(), airtable: null,
      projects: [{ name: "b", loggedSeconds: 10 * H, claimedSeconds: 0, availableSeconds: 10 * H, putInSeconds: 8 * H }],
    },
  ],
  totalSeconds: 20 * H,
  ...over,
});
const team = (over: Partial<PortalShips>): PortalShips => ({
  applicationId: "a",
  kind: "project",
  role: "partner",
  exited: false,
  members: [
    { userId: "f", role: "founder", name: "Ana" },
    { userId: "p", role: "partner", name: "Ben" },
  ],
  founderName: "Ana",
  teamSize: 2,
  minimumSeconds: 20 * H,
  working: null,
  inReview: false,
  nextNumber: 3,
  history: [ship({ id: "s2", number: 2, status: "rejected", message: "the playable link is a placeholder" }), ship({})],
  ...over,
});

describe("ShipSection", () => {
  it("shows every ship with its status, hours per person and the rejection message", () => {
    render(<ShipSection team={team({})} viewerId="p" projects={null} />);
    const cards = within(screen.getByTestId("ship-history")).getAllByTestId("ship-card");
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent("Ship #2");
    expect(within(cards[0]).getByTestId("ship-status")).toHaveTextContent("Rejected");
    expect(within(cards[0]).getByTestId("ship-message")).toHaveTextContent("why it was rejected: the playable link is a placeholder");
    expect(cards[1]).toHaveTextContent("Ana 12h 00m, Ben 8h 00m");
    expect(screen.getByText(/at least 20h 00m of new hackatime time/)).toBeInTheDocument();
  });

  it("puts the rules in a section that starts open and can be collapsed", () => {
    render(<ShipSection team={team({})} viewerId="p" projects={null} />);
    const rules = screen.getByTestId("ship-rules");
    expect(rules.tagName).toBe("DETAILS");
    expect(rules).toHaveAttribute("open");
    expect(within(rules).getByText("How shipping works").tagName).toBe("SUMMARY");
  });

  it("is read-only for a team that left the program", () => {
    render(<ShipSection team={team({ exited: true })} viewerId="p" projects={{ status: "ok", projects: [] }} />);
    expect(screen.getByTestId("ship-exited")).toBeInTheDocument();
    expect(screen.queryByTestId("add-hours")).not.toBeInTheDocument();
    expect(screen.getByTestId("ship-history")).toBeInTheDocument();
  });

  it("gives a partner 'Add my hours' but no ship form", () => {
    render(<ShipSection team={team({})} viewerId="p" projects={{ status: "ok", projects: [{ name: "b", totalSeconds: 12 * H }] }} />);
    expect(screen.getByRole("button", { name: "Add my hours" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Code URL")).not.toBeInTheDocument();
  });
});
