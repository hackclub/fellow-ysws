import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/admin/program/actions", () => ({ saveMilestoneAction: vi.fn(async () => null), markPaidAction: vi.fn(async () => null) }));
const { MilestoneForm } = await import("./MilestoneForm");
const { PaidForm } = await import("./PaidForm");

describe("MilestoneForm", () => {
  it("asks for a title and goal, with the amount optional", () => {
    render(<MilestoneForm applicationId="a1" />);
    expect(screen.getByLabelText("Title")).toBeRequired();
    expect(screen.getByLabelText("Goal")).toBeRequired();
    expect(screen.getByLabelText("Funding (USD, optional)")).not.toBeRequired();
    expect(screen.getByText("leave blank for an unpaid milestone.")).toBeInTheDocument();
  });

  it("edits behind a link, prefilled with the milestone", async () => {
    render(<MilestoneForm applicationId="a1" milestone={{ id: "m1", title: "Ship v1", goal: "playable", amountCents: 25050 }} />);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Title")).toHaveValue("Ship v1");
    expect(screen.getByLabelText("Funding (USD, optional)")).toHaveValue("250.50");
  });
});

describe("PaidForm", () => {
  it("defaults the amount paid to the milestone amount and says nothing moves", async () => {
    render(<PaidForm applicationId="a1" milestoneId="m1" amountCents={20000} />);
    await userEvent.click(screen.getByRole("button", { name: "Record payout" }));
    expect(screen.getByLabelText("Amount paid (USD)")).toHaveValue("200");
    expect(screen.getByText(/no money moves from here/)).toBeInTheDocument();
  });
});
