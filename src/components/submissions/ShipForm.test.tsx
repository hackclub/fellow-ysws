import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/submissions/ship-actions", () => ({ saveShipAction: vi.fn(async () => null), addMyHoursAction: vi.fn(async () => null) }));
const { ShipForm } = await import("./ShipForm");
const { saveShipAction } = await import("@/app/submissions/ship-actions");

const H = 3600;
const content = {
  codeUrl: "https://github.com/ana/synth",
  playableUrl: "https://synth.example.com",
  description: "the prototype",
  screenshotKey: "screenshots/saved.webp",
};
const rows = [
  { userId: "f", name: "Ana", project: "synth", availableSeconds: 18 * H, putInSeconds: 18 * H },
  { userId: "p", name: "Ben", project: "synth-b", availableSeconds: 25 * H, putInSeconds: 0 },
  { userId: "q", name: "Cy", project: null, availableSeconds: 0, putInSeconds: 0 },
];
const props = { number: 2, content, rows, minimumSeconds: 30 * H, teamSize: 3, inReview: false, message: null };

describe("ShipForm", () => {
  it("shows the running total against 10h per person and blocks submit under it", async () => {
    render(<ShipForm {...props} />);
    expect(screen.getByTestId("ship-total")).toHaveTextContent("18h 00m of 30h 00m needed (10h for each of the 3 people on your team)");
    expect(screen.getByRole("button", { name: "Submit ship #2" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
    await userEvent.clear(screen.getByLabelText("Hours from Ben"));
    await userEvent.type(screen.getByLabelText("Hours from Ben"), "12");
    expect(screen.getByTestId("ship-total")).toHaveTextContent("30h 00m of 30h 00m");
    expect(screen.getByRole("button", { name: "Submit ship #2" })).toBeEnabled();
    expect(screen.getByText(/Cy/)).toHaveTextContent("hasn't added hours yet");
  });

  it("flags more than a member has available", async () => {
    render(<ShipForm {...props} />);
    await userEvent.clear(screen.getByLabelText("Hours from Ben"));
    await userEvent.type(screen.getByLabelText("Hours from Ben"), "26");
    expect(screen.getByTestId("split-error")).toHaveTextContent("more than Ben's available hours");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
  });

  it("can't be submitted while another ship is under review", () => {
    render(<ShipForm {...props} rows={rows.map((r) => ({ ...r, putInSeconds: r.availableSeconds }))} inReview />);
    expect(screen.getByTestId("ship-in-review")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit ship #2" })).toBeDisabled();
  });

  it("shows the reviewer's note when it needs changes", () => {
    render(<ShipForm {...props} message="the playable link is down" />);
    expect(screen.getByTestId("ship-changes-note")).toHaveTextContent("ship #2 needs changes.");
    expect(screen.getByTestId("ship-changes-note")).toHaveTextContent("the playable link is down");
  });

  it("sends which button was pressed and the split in hours", async () => {
    render(<ShipForm {...props} rows={rows.map((r) => ({ ...r, putInSeconds: r.availableSeconds }))} />);
    await userEvent.click(screen.getByRole("button", { name: "Submit ship #2" }));
    const data = vi.mocked(saveShipAction).mock.calls.at(-1)![1] as FormData;
    expect(data.get("intent")).toBe("submit");
    expect(data.get("split:p")).toBe("25");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect((vi.mocked(saveShipAction).mock.calls.at(-1)![1] as FormData).get("intent")).toBe("save");
  });
});
