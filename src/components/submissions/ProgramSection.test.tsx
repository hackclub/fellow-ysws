import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { PortalProgram } from "@/lib/program/team";

vi.mock("@/app/submissions/program-actions", () => ({ openRequestAction: vi.fn() }));
const { ProgramSection } = await import("./ProgramSection");

const base: PortalProgram = {
  applicationId: "a1",
  role: "founder",
  left: null,
  milestones: [
    { id: "m1", title: "Ship v1", goal: "people can play it", amountCents: 20000, state: "hit" },
    { id: "m2", title: "Launch on itch", goal: "it's on itch", amountCents: null, state: "open" },
  ],
  threads: [
    {
      id: "t1",
      kind: "meeting",
      state: "open",
      openedBy: "Ada",
      createdAt: new Date("2026-12-01"),
      lastActivityAt: new Date("2026-12-01"),
      adminUnread: false,
      teamUnread: true,
    },
  ],
};

describe("ProgramSection", () => {
  it("shows milestones read-only with amount or unpaid, and their state", () => {
    render(<ProgramSection program={base} />);
    const items = screen.getAllByTestId("team-milestone");
    expect(items[0]).toHaveTextContent(/Ship v1.*\$200.*Hit/);
    expect(items[1]).toHaveTextContent(/Launch on itch.*unpaid.*Open/);
    expect(screen.queryByRole("button", { name: /mark hit/i })).toBeNull();
  });

  it("marks threads with new replies and links to them", () => {
    render(<ProgramSection program={base} />);
    expect(screen.getByLabelText("new reply")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Meeting request" })).toHaveAttribute("href", "/submissions/requests/t1");
  });

  it("offers requests to everyone and the leave link only to the founder", () => {
    const { rerender } = render(<ProgramSection program={base} />);
    expect(screen.getByRole("button", { name: "Request a meeting" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Leave the program" })).toBeInTheDocument();
    rerender(<ProgramSection program={{ ...base, role: "partner" }} />);
    expect(screen.getByRole("button", { name: "Request a resource or connection" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Leave the program" })).toBeNull();
  });

  it("opens the request form for the picked kind", async () => {
    render(<ProgramSection program={base} />);
    await userEvent.click(screen.getByRole("button", { name: "Request a meeting" }));
    expect(screen.getByLabelText("What do you want to meet about?")).toBeInTheDocument();
  });

  it("goes read-only after the team left", () => {
    render(<ProgramSection program={{ ...base, left: { at: new Date("2026-12-02") } }} />);
    expect(screen.getByTestId("program-left")).toHaveTextContent("your team left the program");
    expect(screen.queryByRole("button", { name: /request/i })).toBeNull();
    expect(screen.queryByRole("link", { name: "Leave the program" })).toBeNull();
    expect(screen.getAllByTestId("team-milestone")).toHaveLength(2);
  });
});
