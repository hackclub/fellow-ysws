import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_KEY, parseDraft } from "@/lib/applications/draft";

vi.mock("@/app/apply/actions", () => ({ submitAction: vi.fn(async () => null), formStartedAction: vi.fn(async () => {}) }));
const { PreApplyForm } = await import("./PreApplyForm");
const actions = await import("@/app/apply/actions");

const stored = () => parseDraft(localStorage.getItem(DRAFT_KEY));
const assign = vi.fn();

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.stubGlobal("location", { ...window.location, assign });
});
afterEach(() => vi.unstubAllGlobals());

async function fillVideoForm() {
  await userEvent.click(screen.getByRole("button", { name: "Yes, I'm new" }));
  await userEvent.type(screen.getByLabelText("YouTube link"), "https://youtu.be/dQw4w9WgXcQ");
  await userEvent.type(screen.getByLabelText("How'd you hear about us?"), "a friend");
  await userEvent.click(screen.getByRole("checkbox", { name: /team behind the idea/ }));
}

describe("PreApplyForm", () => {
  it("asks whether they're new, and sends people who aren't to sign-in", () => {
    render(<PreApplyForm />);
    expect(screen.getByRole("heading", { name: "Are you new to Hack Club?" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "No, I've been here before" })).toHaveAttribute("href", "/auth/hackclub/start?next=%2Fapply");
    expect(screen.queryByLabelText("YouTube link")).not.toBeInTheDocument();
  });

  it("shows only the video form to someone new: no project, aid reason or team", async () => {
    render(<PreApplyForm />);
    await userEvent.click(screen.getByRole("button", { name: "Yes, I'm new" }));
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "1. Record a 1 minute video.",
      "2. Tell us how you found us.",
      "3. The fine print.",
    ]);
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.queryByLabelText("Why are you asking for financial aid?")).not.toBeInTheDocument();
    expect(screen.queryByText(/Bring your team/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue to sign in" })).toBeDisabled();
    expect(screen.getByTestId("still-missing")).toHaveTextContent("still missing: your video link, how you heard about us, one acknowledgement.");
  });

  it("keeps answers in the browser as they're typed, and counts form started once", async () => {
    render(<PreApplyForm />);
    await fillVideoForm();
    expect(stored()).toEqual({ saidNew: true, videoUrl: "https://youtu.be/dQw4w9WgXcQ", heardFrom: "a friend", ackVideoContents: true });
    expect(actions.formStartedAction).toHaveBeenCalledTimes(1);
  });

  it("comes back to the filled-in video form after a reload", async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ saidNew: true, videoUrl: "https://youtu.be/dQw4w9WgXcQ", heardFrom: "", ackVideoContents: false }));
    render(<PreApplyForm />);
    expect(screen.getByLabelText("YouTube link")).toHaveValue("https://youtu.be/dQw4w9WgXcQ");
  });

  it("goes back to the question without losing what was typed", async () => {
    render(<PreApplyForm />);
    await fillVideoForm();
    await userEvent.click(screen.getByRole("button", { name: "not new? go back" }));
    expect(screen.getByRole("heading", { name: "Are you new to Hack Club?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Yes, I'm new" }));
    expect(screen.getByLabelText("YouTube link")).toHaveValue("https://youtu.be/dQw4w9WgXcQ");
    expect(screen.getByLabelText("How'd you hear about us?")).toHaveValue("a friend");
  });

  it("drops what was typed when they answer no", async () => {
    render(<PreApplyForm />);
    await fillVideoForm();
    await userEvent.click(screen.getByRole("button", { name: "not new? go back" }));
    screen.getByRole("link", { name: "No, I've been here before" }).addEventListener("click", (e) => e.preventDefault());
    await userEvent.click(screen.getByRole("link", { name: "No, I've been here before" }));
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("continue marks the press and goes to Hack Club sign-in", async () => {
    render(<PreApplyForm />);
    await fillVideoForm();
    const before = Date.now();
    await userEvent.click(screen.getByRole("button", { name: "Continue to sign in" }));
    expect(assign).toHaveBeenCalledWith("/auth/hackclub/start?next=%2Fapply");
    expect(stored()!.continuedAt).toBeGreaterThanOrEqual(before);
  });

  it("refuses a link that isn't a youtube video before leaving", async () => {
    render(<PreApplyForm />);
    await userEvent.click(screen.getByRole("button", { name: "Yes, I'm new" }));
    await userEvent.type(screen.getByLabelText("YouTube link"), "https://vimeo.com/123");
    await userEvent.type(screen.getByLabelText("How'd you hear about us?"), "a friend");
    await userEvent.click(screen.getByRole("checkbox", { name: /team behind the idea/ }));
    await userEvent.click(screen.getByRole("button", { name: "Continue to sign in" }));
    expect(screen.getByRole("alert")).toHaveTextContent("use a youtube link, with the video set to unlisted");
    expect(assign).not.toHaveBeenCalled();
    expect(stored()!.continuedAt).toBeUndefined();
  });

  it("sends them to sign in first when the browser won't keep answers", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    render(<PreApplyForm />);
    await userEvent.click(screen.getByRole("button", { name: "Yes, I'm new" }));
    expect(screen.getByRole("alert")).toHaveTextContent("your browser won't let us keep your answers");
    expect(screen.getByRole("link", { name: "Sign in with Hack Club" })).toHaveAttribute("href", "/auth/hackclub/start?next=%2Fapply");
    setItem.mockRestore();
  });
});
