import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/admin/actions", () => ({ decideShipAction: vi.fn() }));
const { ShipDecisionForm } = await import("./ShipDecisionForm");

describe("ShipDecisionForm", () => {
  it("offers approve, needs changes and reject", () => {
    render(<ShipDecisionForm id="s1" />);
    expect(screen.getAllByRole("radio").map((r) => (r as HTMLInputElement).value)).toEqual(["approve", "needs_changes", "reject"]);
  });

  it("asks for a message to the team when rejecting, and needs it before recording", async () => {
    render(<ShipDecisionForm id="s1" />);
    await userEvent.click(screen.getByRole("radio", { name: /^Reject/ }));
    const record = screen.getByRole("button", { name: "Record review" });
    expect(record).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Why it's rejected (required)"), "the playable link is a placeholder");
    expect(record).toBeEnabled();
    expect(screen.queryByLabelText(/Justification/)).not.toBeInTheDocument();
  });

  it("asks for an internal justification when approving", async () => {
    render(<ShipDecisionForm id="s1" />);
    await userEvent.click(screen.getByRole("radio", { name: /^Approve/ }));
    expect(screen.getByLabelText("Justification (required)")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /Note to the team|Why it.s rejected/ })).not.toBeInTheDocument();
  });
});
