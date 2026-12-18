import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LapseView } from "@/lib/lite/log";
import type { ProjectView } from "@/lib/lite/projects";
import type { DayPrice } from "@/lib/lite/state";
import { getDraft, setMonitorDraft } from "./garage/draft";
import { BenchPanel } from "./garage/panels";
import { Journal } from "./Journal";
import { LapseForm } from "./LapseForm";

vi.mock("@/app/lite/actions", () => ({
  addLapseAction: vi.fn(),
  deleteLapseAction: vi.fn(),
  setActiveProjectAction: vi.fn(),
  setHiddenAction: vi.fn(),
  createProjectAction: vi.fn(),
  updateProjectAction: vi.fn(),
}));

afterEach(() => setMonitorDraft(null));

describe("Journal", () => {
  it("shows a markdown list as a list, with emphasis and a heading under the page's own", () => {
    render(<Journal text={"# today\n\n- called **three** shops\n- one said yes\n- two said *later*"} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText("three").tagName).toBe("STRONG");
    expect(screen.getByRole("heading", { name: "today" }).tagName).toBe("H4");
  });

  it("shows raw HTML as text and runs none of it", () => {
    const { container } = render(<Journal text={'hello <script>window.pwned = 1</script> <img src=x onerror="window.pwned = 1"> <b>bold</b>'} />);
    expect(container.querySelector("script, img, b")).toBeNull();
    expect(container).toHaveTextContent("<script>window.pwned = 1</script>");
    expect((window as unknown as { pwned?: number }).pwned).toBeUndefined();
  });

  it("never loads an image", () => {
    const { container } = render(<Journal text={"look ![a chart](https://tracker.example/pixel.png) here"} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.innerHTML).not.toContain("tracker.example");
  });

  it("opens links in a new tab without passing the page's address, and drops script links", () => {
    render(<Journal text={"[the repo](https://github.com/me/synth) and [a trick](javascript:alert(1))"} />);
    const link = screen.getByRole("link", { name: "the repo" });
    expect(link).toHaveAttribute("href", "https://github.com/me/synth");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer nofollow");
    expect(screen.getByText("a trick")).not.toHaveAttribute("href", expect.stringContaining("javascript"));
  });
});

const long = "talked to three shop owners about the ordering page. ".repeat(7);

describe("the journal form", () => {
  it("asks for no duration, and says how time is counted, that no AI is allowed and what a business entry needs", () => {
    render(<LapseForm projectId="p1" />);
    expect(screen.queryByLabelText(/how long/i)).toBeNull();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(document.querySelector('[name="minutes"]')).toBeNull();
    expect(screen.getByTestId("journal-time")).toHaveTextContent("time is counted automatically through hackatime, including anything you record with lapse");
    expect(screen.getByTestId("journal-rules")).toHaveTextContent("write this yourself. no AI, at all.");
    expect(screen.getByLabelText("Lapse recording (optional)")).toHaveAccessibleDescription(/business time only counts when it was recorded with lapse on this project and linked here/);
    expect(screen.getByLabelText("Journal entry")).toHaveAccessibleDescription(/what you got done, what you learned, and how you thought about it/);
  });

  it("can't be added until it has a kind and 300 characters", async () => {
    const user = userEvent.setup();
    render(<LapseForm projectId="p1" />);
    const add = screen.getByRole("button", { name: "Add to today" });
    expect(add).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: /Business/ }));
    expect(add).toBeDisabled();
    const field = screen.getByLabelText("Journal entry");
    await user.click(field);
    await user.paste("x".repeat(299));
    expect(field).toHaveAccessibleDescription(/299 of 300 characters/);
    expect(add).toBeDisabled();
    await user.paste("x");
    expect(add).toBeEnabled();
  });

  it("previews the entry formatted and keeps the text when switching back", async () => {
    const user = userEvent.setup();
    render(<LapseForm projectId="p1" />);
    await user.click(screen.getByLabelText("Journal entry"));
    await user.paste("- one\n- two");
    await user.click(screen.getByRole("tab", { name: "Preview" }));
    expect(within(screen.getByTestId("journal-preview")).getAllByRole("listitem")).toHaveLength(2);
    // The field is still in the form while the preview is up, so a submit from here carries the text.
    expect(document.querySelector<HTMLTextAreaElement>('textarea[name="journal"]')!.value).toBe("- one\n- two");
    await user.click(screen.getByRole("tab", { name: "Write" }));
    expect(screen.queryByTestId("journal-preview")).toBeNull();
    expect(screen.getByLabelText("Journal entry")).toHaveValue("- one\n- two");
  });

  it("hands what is typed to the room's monitor, and takes it back when the form goes away", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<LapseForm projectId="p1" />);
    await user.click(screen.getByRole("radio", { name: /Technical/ }));
    await user.type(screen.getByLabelText("Journal entry"), "fixed the oscillator");
    expect(getDraft().monitor).toEqual({ text: "fixed the oscillator", kind: "technical" });
    unmount();
    expect(getDraft().monitor).toBeNull();
  });
});

const PROJECT: ProjectView = { id: "p1", slug: "synth", name: "Synth", description: "a synth", hackatimeProject: "synth", hackatimeProjects: ["synth"], hackatimeId: "42", hidden: false, createdAt: new Date("2026-12-01T00:00:00Z") } as ProjectView;
const day = (over: Partial<DayPrice>): DayPrice => ({ day: "2026-12-17", hackatimeSeconds: 7200, lapseSeconds: 2400, businessSeconds: 2400, technicalSeconds: 4800, struckSeconds: 0, seconds: 7200, rate: 1000, multiplier: 100, coins: 2000, technicalCoins: 1333, businessCoins: 667, pendingCoins: 2000, technicalPaid: false, businessPaid: false, productive: true, paid: false, shipId: null, ...over });
const entry = (over: Partial<LapseView>): LapseView => ({ id: "e1", day: "2026-12-17", kind: "business", kindByReviewer: false, url: "https://lapse.hackclub.com/timelapse/abc", minutes: null, seconds: 2400, journal: long, struck: false, shipId: null, ...over });

describe("the workbench", () => {
  it("shows today as technical and business time, and each day's total, technical and business", () => {
    render(<BenchPanel project={PROJECT} today="2026-12-17" days={[day({})]} entries={[]} />);
    expect(screen.getByTestId("bench-today")).toHaveTextContent("today on Synth: 1h 20m technical, 0h 40m business.");
    const cells = within(screen.getByTestId("lite-days")).getAllByRole("cell").map((c) => c.textContent);
    expect(cells.slice(0, 4)).toEqual(["2026-12-17 (today)", "2h 00m", "1h 20m", "0h 40m"]);
    expect(screen.getByRole("heading", { name: "Today's journal" })).toBeInTheDocument();
  });

  it("lists an entry with its kind, its recording's time and its journal formatted", () => {
    render(<BenchPanel project={PROJECT} today="2026-12-17" days={[day({})]} entries={[entry({ journal: "- called a shop\n- she said yes" })]} />);
    const item = screen.getByTestId("lite-entry");
    expect(within(item).getByTestId("lite-entry-kind")).toHaveTextContent("business");
    expect(within(item).getByRole("link", { name: "recording" })).toHaveAttribute("href", "https://lapse.hackclub.com/timelapse/abc");
    expect(item).toHaveTextContent("0h 40m");
    expect(within(item).getAllByRole("listitem")).toHaveLength(2);
    expect(within(item).getByRole("button", { name: "Delete entry" })).toBeInTheDocument();
  });

  it("shows no recording link on an entry without one", () => {
    render(<BenchPanel project={PROJECT} today="2026-12-17" days={[day({})]} entries={[entry({ kind: "technical", url: null, seconds: 0 })]} />);
    const item = screen.getByTestId("lite-entry");
    expect(within(item).queryByRole("link", { name: "recording" })).toBeNull();
    expect(within(item).getByTestId("lite-entry-kind")).toHaveTextContent("technical");
  });

  it("shows the kind a reviewer set, and says they set it", () => {
    render(<BenchPanel project={PROJECT} today="2026-12-17" days={[day({})]} entries={[entry({ kind: "technical", kindByReviewer: true, shipId: "s1" })]} />);
    const item = screen.getByTestId("lite-entry");
    expect(item).toHaveTextContent("technical (set by the reviewer)");
    expect(within(item).queryByRole("button", { name: "Delete entry" })).toBeNull();
  });
});
