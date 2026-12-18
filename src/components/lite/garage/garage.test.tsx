import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiteShipState } from "@/app/lite/actions";
import type { Condition } from "@/lib/lite/garage/condition";
import { earned } from "@/lib/lite/garage/items";
import { OBJECTS, PANELS, roomView, type PanelId, type RoomView } from "@/lib/lite/garage/room";
import type { ShelvedShip, ShipFormView } from "@/lib/lite/ships";
import type { Day } from "@/lib/lite/time";
import { Garage } from "./Garage";
import type { GarageSceneProps } from "./GarageScene";
import { GarageFigures, GarageToday } from "./GarageStrip";
import { PackingTable } from "./PackingTable";
import { BoardPanel, BoxesPanel, CalendarPanel, FusePanel, JarPanel, ShelfPanel, StartProject, TablePanel } from "./panels";

const scene = vi.hoisted(() => ({ render: (() => null) as (props: GarageSceneProps) => React.ReactNode }));
const actions = vi.hoisted(() => ({ save: vi.fn<(prev: LiteShipState, form: FormData) => Promise<LiteShipState>>() }));
const address = vi.hoisted(() => ({ listeners: new Set<() => void>() }));

// The real room needs WebGL; what is tested here is everything around it.
vi.mock("next/dynamic", () => ({ default: () => (props: GarageSceneProps) => scene.render(props) }));
vi.mock("@/app/lite/actions", () => ({
  saveLiteShipAction: actions.save,
  setActiveProjectAction: vi.fn(),
  setHiddenAction: vi.fn(),
  deleteLapseAction: vi.fn(),
  addLapseAction: vi.fn(),
  createProjectAction: vi.fn(),
  updateProjectAction: vi.fn(),
}));
// As in the app: the address is the one place that says which panel is open.
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (fn: () => void) => {
    address.listeners.add(fn);
    return () => void address.listeners.delete(fn);
  };
  return {
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search, () => "")),
    usePathname: () => "/hq",
    useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  };
});

function browser({ width = 1440, reducedMotion = false, webgl = true } = {}) {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reducedMotion && query.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => (webgl ? {} : null)) as never);
}

const realPush = window.history.pushState.bind(window.history);
const realReplace = window.history.replaceState.bind(window.history);
beforeEach(() => {
  realReplace(null, "", "/hq");
  const told = (real: typeof realPush) => (...args: Parameters<typeof realPush>) => {
    real(...args);
    address.listeners.forEach((fn) => fn());
  };
  window.history.pushState = told(realPush);
  window.history.replaceState = told(realReplace);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  scene.render = () => null;
  actions.save.mockReset();
  window.history.pushState = realPush;
  window.history.replaceState = realReplace;
});

const VIEW: RoomView = { level: 3, power: true, glow: 3, items: [], trophies: 0, box: "none", table: "pack ship #1" };
const TITLES: Record<PanelId, string> = { bench: "Workbench", table: "Packing table", board: "Whiteboard", boxes: "Past ships", shelf: "Trophy shelf", jar: "Alt coin jar", calendar: "Calendar", fuse: "Fuse box" };
const panels = Object.fromEntries(PANELS.map((id) => [id, id === "table" ? <input aria-label="Draft" /> : <p>inside {id}</p>])) as Record<PanelId, React.ReactNode>;
type Numbers = React.ComponentProps<typeof GarageFigures> & React.ComponentProps<typeof GarageToday>;
/** Today's numbers as HQ shows them: the masthead's figures and the band. */
const strip = (n: Numbers) => (
  <>
    <GarageFigures streak={n.streak} todayMultiplier={n.todayMultiplier} balance={n.balance} />
    <GarageToday todayProductive={n.todayProductive} totals={n.totals} lastRead={n.lastRead} />
  </>
);
const NUMBERS: Numbers = { streak: 3, todayProductive: false, todayMultiplier: 103, totals: { technicalSeconds: 12 * 60, businessSeconds: 0 }, balance: 12345, lastRead: "Dec 17, 2026, 5:36 PM" };
const slots = { figures: <GarageFigures streak={NUMBERS.streak} todayMultiplier={NUMBERS.todayMultiplier} balance={NUMBERS.balance} />, today: <GarageToday todayProductive={NUMBERS.todayProductive} totals={NUMBERS.totals} lastRead={NUMBERS.lastRead} /> };
const garage = (props: Partial<React.ComponentProps<typeof Garage>> = {}) => <Garage view={VIEW} {...slots} panels={panels} titles={TITLES} {...props} />;
const control = (name: RegExp) => within(screen.getByTestId("garage-controls")).getByRole("button", { name });

describe("GarageFigures and GarageToday", () => {
  it("shows each source against 30 minutes, never added together, with the streak, multiplier, balance and last read", () => {
    render(strip({ streak: 1, todayProductive: false, todayMultiplier: 101, totals: { technicalSeconds: 20 * 60, businessSeconds: 25 * 60 }, balance: 250, lastRead: "Dec 17, 2026, 5:36 PM" }));
    expect(screen.getByRole("progressbar", { name: "Technical" })).toHaveAttribute("aria-valuenow", "67");
    expect(screen.getByRole("progressbar", { name: "Business" })).toHaveAttribute("aria-valuenow", "83");
    expect(screen.getByText("20 / 30 min")).toBeInTheDocument();
    expect(screen.getByText("25 / 30 min")).toBeInTheDocument();
    // 45 minutes between them, and still not a productive day.
    expect(screen.getByTestId("lite-today")).toHaveTextContent("today needs 30 minutes from one of them.");
    expect(screen.getByTestId("lite-streak")).toHaveTextContent("1 day");
    expect(screen.getByTestId("lite-multiplier")).toHaveTextContent("1.01x");
    expect(screen.getByTestId("lite-balance").parentElement).toHaveTextContent("2.50 alt coins");
    expect(screen.getByTestId("lite-read")).toHaveTextContent("hackatime read Dec 17, 2026, 5:36 PM");
  });

  it("shows a 5-day streak with 10 minutes in today as not yet counting", () => {
    render(strip({ streak: 5, todayProductive: false, todayMultiplier: 105, totals: { technicalSeconds: 10 * 60, businessSeconds: 0 }, balance: 0, lastRead: null }));
    expect(screen.getByText("10 / 30 min")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Technical" })).toHaveAttribute("aria-valuenow", "33");
    expect(screen.getByTestId("lite-streak")).toHaveTextContent("5 days");
    expect(screen.getByTestId("lite-multiplier")).toHaveTextContent("1.05x");
    expect(screen.getByTestId("lite-today")).toHaveTextContent("today needs 30 minutes from one of them.");
  });

  it("says today counts once one source is past the mark, and that Hackatime was never read", () => {
    render(strip({ streak: 4, todayProductive: true, todayMultiplier: 104, totals: { technicalSeconds: 3600, businessSeconds: 0 }, balance: 0, lastRead: null }));
    expect(screen.getByRole("progressbar", { name: "Technical" })).toHaveAttribute("aria-valuenow", "100");
    expect(screen.getByTestId("lite-today")).toHaveTextContent("today counts.");
    expect(screen.getByTestId("lite-streak")).toHaveTextContent("4 days");
    expect(screen.getByTestId("lite-read")).toHaveTextContent("hackatime not read yet");
  });
});

describe("Garage", () => {
  it("has a control for every object, named and saying what it opens, with the door a link to the city", () => {
    browser();
    render(garage());
    const controls = within(screen.getByTestId("garage-controls"));
    for (const o of OBJECTS.filter((x) => !x.href)) expect(controls.getByRole("button", { name: new RegExp(o.label, "i") })).toBeInTheDocument();
    expect(controls.getByRole("link", { name: /garage door.*back to the city/i })).toHaveAttribute("href", "/dashboard");
    expect(control(/packing table/i)).toHaveTextContent("pack ship #1");
    expect(screen.getByRole("heading", { level: 1, name: "Hack Club Fellows Lite™" })).toBeInTheDocument();
    expect(screen.getByTestId("garage")).not.toHaveTextContent(/fellows fund/i);
    // The strip is there with nothing open.
    expect(screen.getByTestId("lite-streak")).toHaveTextContent("3 days");
    expect(screen.getByTestId("garage-panel")).not.toBeVisible();
  });

  it("opens a panel from its control, moves focus into it and puts it in the address", async () => {
    browser();
    render(garage());
    await userEvent.click(control(/boxes/i));
    const panel = screen.getByRole("dialog", { name: "Past ships" });
    expect(panel).toBeVisible();
    expect(panel).toHaveFocus();
    expect(screen.getByText("inside boxes")).toBeVisible();
    expect(window.location.search).toBe("?at=boxes");
    expect(control(/boxes/i)).toHaveAttribute("aria-expanded", "true");
    // Its control, and only its control, is the current one.
    expect(control(/boxes/i)).toHaveAttribute("aria-current", "true");
    expect(document.querySelectorAll('.garage-control[aria-current]')).toHaveLength(1);
    // The strip stays.
    expect(screen.getByTestId("lite-stats")).toBeVisible();
  });

  it("shows one panel at a time, and keeps what was typed in one while another is open", async () => {
    browser();
    render(garage());
    await userEvent.click(control(/packing table/i));
    await userEvent.type(screen.getByLabelText("Draft"), "half a thought");
    await userEvent.click(control(/calendar/i));
    expect(screen.getByRole("dialog", { name: "Calendar" })).toBeVisible();
    expect(screen.getByText("inside calendar")).toBeVisible();
    expect(screen.getByTestId("panel-table")).not.toBeVisible();
    await userEvent.click(control(/packing table/i));
    expect(screen.getByLabelText("Draft")).toHaveValue("half a thought");
  });

  it("closes on Escape and on Close, giving focus back to the control that opened it", async () => {
    browser();
    render(garage());
    await userEvent.click(control(/alt coin jar/i));
    await userEvent.keyboard("{Escape}");
    expect(screen.getByTestId("garage-panel")).not.toBeVisible();
    expect(control(/alt coin jar/i)).toHaveFocus();
    expect(window.location.search).toBe("");
    await userEvent.click(control(/fuse box/i));
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByTestId("garage-panel")).not.toBeVisible();
    expect(control(/fuse box/i)).toHaveFocus();
  });

  it("opens the panel named in the address, and ignores a name it doesn't know", () => {
    browser();
    realReplace(null, "", "/hq?at=shelf&project=p1");
    const { unmount } = render(garage());
    expect(screen.getByRole("dialog", { name: "Trophy shelf" })).toBeVisible();
    unmount();
    realReplace(null, "", "/hq?at=basement");
    render(garage());
    expect(screen.getByTestId("garage-panel")).not.toBeVisible();
  });

  it("follows the browser's back button", async () => {
    browser();
    render(garage());
    await userEvent.click(control(/whiteboard/i));
    expect(screen.getByRole("dialog", { name: "Whiteboard" })).toBeVisible();
    act(() => {
      realReplace(null, "", "/hq");
      address.listeners.forEach((fn) => fn());
    });
    expect(screen.getByTestId("garage-panel")).not.toBeVisible();
  });

  it("shows what happened once, and takes it out of the address without losing the open panel", () => {
    browser();
    realReplace(null, "", "/hq?at=table&project=p1&ship=saved");
    render(garage({ notices: [{ text: "ship #1 saved as a draft." }, { text: "hackatime could not be reached.", tone: "alert" }] }));
    expect(screen.getByRole("status")).toHaveTextContent("ship #1 saved as a draft.");
    expect(screen.getByRole("alert")).toHaveTextContent("hackatime could not be reached.");
    expect(window.location.search).toBe("?at=table&project=p1");
    expect(screen.getByRole("dialog", { name: "Packing table" })).toBeVisible();
  });

  it("warns at the fuse box when there is no power", () => {
    browser();
    render(garage({ view: { ...VIEW, power: false, glow: 0 } }));
    expect(control(/fuse box/i)).toHaveTextContent("no power: connect hackatime");
    expect(control(/fuse box/i)).toHaveClass("warn");
  });

  it("gives a narrow window the desktop-only message and nothing of the garage", () => {
    browser({ width: 390 });
    realReplace(null, "", "/hq?at=table");
    const mounted = vi.fn(() => null);
    scene.render = mounted;
    render(garage());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("HQ is built for a desktop.");
    expect(screen.getByRole("link", { name: "Back to the city" })).toHaveAttribute("href", "/dashboard");
    expect(screen.queryByTestId("garage-controls")).toBeNull();
    expect(screen.queryByTestId("garage-panel")).toBeNull();
    expect(screen.queryByTestId("lite-stats")).toBeNull();
    expect(mounted).not.toHaveBeenCalled();
  });

  it("renders both on the server, so the stylesheet can pick by width before the browser is checked", () => {
    const html = renderToString(garage());
    expect(html).toContain('data-mode="pending"');
    expect(html).toContain("garage-desktop-only");
    expect(html).toContain("garage-controls");
    expect(html).toContain('data-room="off"');
  });

  it("draws the room on a wide window with WebGL, told what to show, and holds it still under reduced motion", () => {
    browser();
    const mounted = vi.fn<(props: GarageSceneProps) => React.ReactNode>(() => <canvas />);
    scene.render = mounted;
    const { unmount } = render(garage({ leaving: true }));
    expect(screen.getByTestId("garage")).toHaveAttribute("data-room", "on");
    expect(document.querySelector(".garage-room")).toHaveAttribute("aria-hidden", "true");
    expect(mounted).toHaveBeenLastCalledWith(expect.objectContaining({ view: VIEW, still: false, leaving: true, marked: null, focus: null }));
    unmount();
    browser({ reducedMotion: true });
    render(garage());
    expect(mounted).toHaveBeenLastCalledWith(expect.objectContaining({ still: true }));
    expect(screen.getByTestId("garage")).toHaveAttribute("data-room", "on");
  });

  it("marks in the room the object whose control has focus, and opens what the room says was clicked", () => {
    browser();
    let room: GarageSceneProps | null = null;
    scene.render = (props) => {
      room = props;
      return <canvas />;
    };
    render(garage());
    act(() => control(/trophy shelf/i).focus());
    expect(room!.marked).toBe("shelf");
    act(() => control(/trophy shelf/i).blur());
    expect(room!.marked).toBeNull();
    act(() => room!.onMark("jar"));
    expect(control(/alt coin jar/i)).toHaveClass("marked");
    act(() => room!.onOpen("calendar"));
    expect(screen.getByRole("dialog", { name: "Calendar" })).toBeVisible();
    // The room is told which object to move in on.
    expect(room!.focus).toBe("calendar");
    // An open panel keeps its object marked.
    act(() => room!.onMark(null));
    expect(room!.marked).toBe("calendar");
  });

  it("works from the controls alone without WebGL", async () => {
    browser({ webgl: false });
    const mounted = vi.fn(() => null);
    scene.render = mounted;
    // Whether the browser has WebGL is checked once and remembered, so this needs the garage loaded afresh.
    vi.resetModules();
    const { Garage: Fresh } = await import("./Garage");
    render(<Fresh view={VIEW} {...slots} panels={panels} titles={TITLES} />);
    expect(mounted).not.toHaveBeenCalled();
    expect(screen.getByTestId("garage")).toHaveAttribute("data-room", "off");
    await userEvent.click(control(/workbench/i));
    expect(screen.getByRole("dialog", { name: "Workbench" })).toBeVisible();
  });

  it("keeps the controls and panels when the room crashes", async () => {
    browser();
    vi.spyOn(console, "error").mockImplementation(() => {});
    scene.render = () => {
      throw new Error("context lost");
    };
    render(garage());
    expect(screen.getByTestId("garage")).toHaveAttribute("data-room", "off");
    expect(document.querySelector(".garage-room")).toBeNull();
    expect(screen.getByTestId("lite-stats")).toBeVisible();
    await userEvent.click(control(/boxes/i));
    expect(screen.getByRole("dialog", { name: "Past ships" })).toBeVisible();
  });
});

const FORM: ShipFormView = {
  number: 1,
  status: "new",
  content: { codeUrl: "", playableUrl: "", description: "" },
  screenshotUrl: null,
  message: null,
  inReview: false,
  covers: { days: 2, seconds: 3 * 3600, coins: 3000, from: "2026-12-15" as Day, to: "2026-12-16" as Day },
};
const PACKED: ShipFormView = { ...FORM, status: "draft", content: { codeUrl: "https://github.com/me/synth", playableUrl: "https://synth.example", description: "a synth", screenshotKey: "shots/1.png" } as ShipFormView["content"], screenshotUrl: "/shots/1.png" };
const stage = () => screen.getByTestId("pack-stage").textContent;
const next = () => userEvent.click(screen.getByRole("button", { name: "Next" }));

describe("PackingTable", () => {
  it("shows one stage at a time and says which", async () => {
    render(<PackingTable projectId="p1" form={PACKED} hackatimeConnected />);
    expect(stage()).toBe("1 of 4 · ship #1");
    expect(screen.getByLabelText("Code URL")).toBeVisible();
    expect(screen.getByLabelText("Description")).not.toBeVisible();
    expect(screen.queryByRole("button", { name: /Send ship/ })).toBeNull();
    await next();
    expect(stage()).toBe("2 of 4 · ship #1");
    expect(screen.getByLabelText("Code URL")).not.toBeVisible();
    await next();
    expect(screen.getByLabelText("Description")).toBeVisible();
    await next();
    expect(stage()).toBe("4 of 4 · ship #1");
    expect(screen.getByRole("button", { name: "Send ship #1" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Keep as a draft" })).toBeEnabled();
  });

  it("opens a second ship at the first stage with the last ship's links, saying they carry over", () => {
    render(<PackingTable projectId="p1" form={{ ...PACKED, number: 2, status: "new" }} hackatimeConnected />);
    expect(stage()).toBe("1 of 4 · ship #2");
    expect(screen.getByLabelText("Code URL")).toHaveValue("https://github.com/me/synth");
    expect(screen.getByText("the same as your last ship unless you change them.")).toBeVisible();
    expect(screen.queryByTestId("lite-ship-note")).toBeNull();
  });

  it("doesn't leave a stage with an empty field, and says which", async () => {
    render(<PackingTable projectId="p1" form={FORM} hackatimeConnected />);
    await userEvent.type(screen.getByLabelText("Code URL"), "https://github.com/me/synth");
    // Nothing is said before trying to move on.
    expect(screen.queryByText("add a link where we can try it")).toBeNull();
    await next();
    expect(stage()).toBe("1 of 4 · ship #1");
    expect(screen.getByText("add a link where we can try it")).toBeVisible();
    await userEvent.type(screen.getByLabelText("Playable URL"), "https://synth.example");
    await next();
    expect(stage()).toBe("2 of 4 · ship #1");
    // No screenshot yet: the photo stage holds too.
    await next();
    expect(stage()).toBe("2 of 4 · ship #1");
    expect(screen.getByText("add a screenshot of your project")).toBeVisible();
  });

  it("keeps everything when going back", async () => {
    render(<PackingTable projectId="p1" form={PACKED} hackatimeConnected />);
    await userEvent.clear(screen.getByLabelText("Code URL"));
    await userEvent.type(screen.getByLabelText("Code URL"), "https://github.com/me/other");
    await next();
    await next();
    await userEvent.type(screen.getByLabelText("Description"), " with reverb");
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Code URL")).toHaveValue("https://github.com/me/other");
    expect(screen.getByLabelText("Description")).toHaveValue("a synth with reverb");
  });

  it("shows on the seal what is in the box and what the ship covers", async () => {
    render(<PackingTable projectId="p1" form={PACKED} hackatimeConnected />);
    await next();
    await next();
    await next();
    const contents = document.querySelector(".pack-contents")!;
    expect(contents).toHaveTextContent("https://github.com/me/synth");
    expect(contents).toHaveTextContent("https://synth.example");
    expect(contents).toHaveTextContent("the one from last time");
    expect(contents).toHaveTextContent("a synth");
    expect(screen.getByTestId("lite-ship-covers")).toHaveTextContent("this ship covers 2 days (2026-12-15 to 2026-12-16): 3h 00m, 30.00 alt coins if approved. today isn't included.");
    expect(screen.getByText(/a ship is permanent/)).toBeVisible();
  });

  it("sends the same fields as before, with the intent of the button pressed", async () => {
    actions.save.mockResolvedValue(null);
    render(<PackingTable projectId="p1" form={PACKED} hackatimeConnected />);
    await next();
    await next();
    await next();
    await userEvent.click(screen.getByRole("button", { name: "Send ship #1" }));
    const sent = actions.save.mock.calls[0][1];
    expect(Object.fromEntries([...sent.entries()].filter(([, v]) => typeof v === "string"))).toEqual({ projectId: "p1", codeUrl: "https://github.com/me/synth", playableUrl: "https://synth.example", description: "a synth", intent: "submit" });
    await userEvent.click(screen.getByRole("button", { name: "Keep as a draft" }));
    expect(actions.save.mock.calls[1][1].get("intent")).toBe("save");
  });

  it("offers only a draft when there is nothing to pay, another ship is in review, or Hackatime is off", async () => {
    const seal = async (form: ShipFormView, connected = true) => {
      const { unmount } = render(<PackingTable projectId="p1" form={form} hackatimeConnected={connected} />);
      await next();
      await next();
      await next();
      expect(screen.queryByRole("button", { name: /Send ship/ })).toBeNull();
      expect(screen.getByRole("button", { name: "Keep as a draft" })).toBeEnabled();
      return unmount;
    };
    let unmount = await seal({ ...PACKED, covers: { days: 0, seconds: 0, coins: 0, from: null, to: null } });
    expect(screen.getByTestId("lite-ship-covers")).toHaveTextContent("there are no complete days to pay yet. today's work goes into your next ship.");
    unmount();
    unmount = await seal({ ...PACKED, number: 2, inReview: true });
    expect(screen.getByText(/another ship of this project is still with the reviewer/)).toBeVisible();
    unmount();
    await seal(PACKED, false);
    expect(screen.getByText(/connect hackatime at the fuse box/)).toBeVisible();
  });

  it("goes back to the stage the server refused, with everything else kept", async () => {
    actions.save.mockResolvedValue({ errors: { codeUrl: "use a GitHub, GitLab or Codeberg link" } });
    render(<PackingTable projectId="p1" form={PACKED} hackatimeConnected />);
    await next();
    await next();
    await userEvent.type(screen.getByLabelText("Description"), ", now louder");
    await next();
    await userEvent.click(screen.getByRole("button", { name: "Send ship #1" }));
    expect(await screen.findByText("use a GitHub, GitLab or Codeberg link")).toBeVisible();
    expect(stage()).toBe("1 of 4 · ship #1");
    expect(screen.getByLabelText("Code URL")).toHaveValue("https://github.com/me/synth");
    expect(screen.getByLabelText("Description")).toHaveValue("a synth, now louder");
  });

  it("shows a refusal that belongs to no field on the seal", async () => {
    actions.save.mockResolvedValue({ errors: { form: "there are no complete days to pay yet" } });
    render(<PackingTable projectId="p1" form={PACKED} hackatimeConnected />);
    await next();
    await next();
    await next();
    await userEvent.click(screen.getByRole("button", { name: "Send ship #1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("there are no complete days to pay yet");
    expect(stage()).toBe("4 of 4 · ship #1");
  });

  it("shows the reviewer's note on every stage of a ship that needs changes", async () => {
    render(<PackingTable projectId="p1" form={{ ...PACKED, number: 2, status: "needs_changes", message: "the demo link is dead" }} hackatimeConnected />);
    expect(screen.getByTestId("lite-ship-note")).toHaveTextContent("ship #2 needs changes.the demo link is dead");
    await next();
    await next();
    await next();
    expect(screen.getByTestId("lite-ship-note")).toBeVisible();
    expect(screen.getByRole("button", { name: "Send ship #2" })).toBeInTheDocument();
  });
});

const ship = (over: Partial<ShelvedShip>): ShelvedShip => ({ id: "s1", projectId: "p1", number: 1, status: "approved", content: PACKED.content, screenshotUrl: null, submittedAt: new Date("2026-12-10T12:00:00Z"), throughDay: "2026-12-09" as Day, message: null, days: 3, seconds: 11 * 3600, coins: 11000, claimedTechnicalSeconds: null, approvedTechnicalSeconds: null, businessPending: 0, ...over });
const NAMES = new Map([["p1", "Synth"], ["p2", "Tracker"]]);

describe("the garage's panels", () => {
  it("lists every sent ship in the boxes with its status and the reviewer's words", () => {
    render(<BoxesPanel ships={[ship({ id: "s2", number: 2, status: "needs_changes", message: "the demo link is dead", coins: 0 }), ship({ id: "s3", projectId: "p2", status: "submitted", coins: 500 }), ship({})]} names={NAMES} timezone="UTC" />);
    const rows = within(screen.getByTestId("lite-ship-history")).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("Synth #2");
    expect(rows[0]).toHaveTextContent("the demo link is dead");
    expect(rows[1]).toHaveTextContent("Tracker #1");
    expect(rows[1]).toHaveTextContent("5.00 if approved");
    expect(rows[2]).toHaveTextContent("110.00 paid");
    expect(rows[2]).toHaveTextContent("Dec 10, 2026");
  });

  it("says the boxes are empty before anything is sent", () => {
    render(<BoxesPanel ships={[]} names={NAMES} timezone="UTC" />);
    expect(screen.getByText(/nothing has been sent yet/)).toBeInTheDocument();
    expect(screen.queryByTestId("lite-ship-history")).toBeNull();
  });

  it("shows approved ships, shipped hours and what the room has earned on the shelf", () => {
    const got = earned([{ shipId: "s1", hackatimeSeconds: 10 * 3600, lapseSeconds: 3600 }]);
    render(<ShelfPanel ships={[ship({}), ship({ id: "s2", number: 2, status: "submitted" })]} names={NAMES} earned={got} timezone="UTC" />);
    expect(screen.getByTestId("shelf-hours")).toHaveTextContent("11h 00m shipped in 1 approved ship. 14h 00m more brings");
    const items = within(screen.getByTestId("shelf-items")).getAllByRole("listitem");
    expect(items[0]).toHaveAttribute("data-earned");
    expect(items[0]).toHaveTextContent("at 10 hours · yours");
    expect(items[1]).not.toHaveAttribute("data-earned");
    expect(within(screen.getByTestId("shelf-trophies")).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByTestId("shelf-trophies")).toHaveTextContent("Synth #1");
  });

  it("has an empty shelf before the first approval", () => {
    render(<ShelfPanel ships={[]} names={NAMES} earned={earned([])} timezone="UTC" />);
    expect(screen.getByTestId("shelf-hours")).toHaveTextContent("0h 00m shipped in 0 approved ships. 10h 00m more brings a proper workbench.");
    expect(screen.getByText(/no trophies yet/)).toBeInTheDocument();
  });

  it("shows what Ari approved: fewer hours with the reviewer's note, the coins paid, and business time still being reviewed", () => {
    render(<BoxesPanel ships={[ship({ claimedTechnicalSeconds: 9 * 3600, approvedTechnicalSeconds: 6 * 3600, message: "two days look like tutorial work", coins: 8000, businessPending: 2000 })]} names={NAMES} timezone="UTC" />);
    expect(screen.getByTestId("lite-ship-approved-hours")).toHaveTextContent("6h 00m of 9h 00m");
    expect(screen.getByTestId("lite-ship-coins")).toHaveTextContent("60.00 paid · 20.00 for business time still being reviewed");
    expect(screen.getByTestId("lite-ship-history")).toHaveTextContent("two days look like tutorial work");
  });

  it("says nothing about approved hours or business time on a ship approved in full", () => {
    render(<BoxesPanel ships={[ship({ claimedTechnicalSeconds: 9 * 3600, approvedTechnicalSeconds: null })]} names={NAMES} timezone="UTC" />);
    expect(screen.queryByTestId("lite-ship-approved-hours")).toBeNull();
    expect(screen.getByTestId("lite-ship-coins")).toHaveTextContent(/^110\.00 paid$/);
  });

  it("lists a ship's business payout on its own line in the jar", () => {
    const payout = { shipId: "s1", projectId: "p1", number: 1, days: 3 };
    render(<JarPanel balance={11000} pending={0} payouts={[{ ...payout, part: "business", paidAt: new Date("2026-12-12T09:30:00Z"), coins: 2000 }, { ...payout, part: "technical", paidAt: new Date("2026-12-11T09:30:00Z"), coins: 9000 }]} names={NAMES} timezone="UTC" />);
    const lines = screen.getByTestId("lite-payouts").querySelectorAll("tbody tr");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toHaveTextContent("Synth #1 (business time)");
    expect(lines[0]).toHaveTextContent("Dec 12, 2026");
    expect(lines[1]).not.toHaveTextContent("business time");
  });

  it("shows the balance, pending alt coins, payouts and the way to the shop in the alt coin jar", () => {
    render(<JarPanel balance={11000} pending={450} payouts={[{ shipId: "s1", projectId: "p1", number: 1, paidAt: new Date("2026-12-11T09:30:00Z"), days: 3, coins: 11000 } as never]} names={NAMES} timezone="UTC" />);
    expect(screen.getByTestId("jar-balance")).toHaveTextContent("110.00");
    expect(screen.getByTestId("jar-pending")).toHaveTextContent("4.50");
    expect(screen.getByText(/pending alt coins aren't paid yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Spend in the shop" })).toHaveAttribute("href", "/shop");
    expect(screen.getByTestId("lite-payouts")).toHaveTextContent("Synth #1");
    expect(screen.getByTestId("lite-payouts")).toHaveTextContent("Dec 11, 2026, 9:30 AM");
  });

  it("explains the room's condition and what tomorrow brings on the calendar", () => {
    const streak = { byDay: new Map(), current: 2, todayProductive: false, todayMultiplier: 102 };
    const at = (c: Condition) => render(<CalendarPanel condition={c} streak={streak} totals={{ technicalSeconds: 600, businessSeconds: 0 }} timezone="America/New_York" />);
    let { unmount } = at({ level: 2, todayProductive: false, ifProductive: 3, ifMissed: 1 });
    expect(screen.getByTestId("garage-condition")).toHaveTextContent("the room is at 2 of 7: the monitor is awake.");
    expect(screen.getByTestId("garage-tomorrow")).toHaveTextContent("a productive day today brings it to 3. a missed day brings it to 1.");
    expect(screen.getByRole("heading", { name: "2-day streak" })).toBeInTheDocument();
    expect(screen.getByText(/days are counted in America\/New_York/)).toBeInTheDocument();
    unmount();
    ({ unmount } = at({ level: 7, todayProductive: true, ifProductive: 7, ifMissed: 7 }));
    expect(screen.getByTestId("garage-tomorrow")).toHaveTextContent("today counted. the room can't get any better than this.");
    unmount();
    at({ level: 4, todayProductive: true, ifProductive: 4, ifMissed: 4 });
    expect(screen.getByTestId("garage-tomorrow")).toHaveTextContent("today counted, and the room is a step better for it.");
  });

  it("offers to connect Hackatime at the fuse box, coming back to it, and to sign out", () => {
    const { unmount } = render(<FusePanel connected={false} sync={{ ok: false, reason: "not_connected", message: "connect hackatime" }} lastRead={null} />);
    expect(screen.getByTestId("fuse-status")).toHaveTextContent("hackatime isn't connected, so the garage has no power");
    expect(screen.getByRole("link", { name: "Connect Hackatime" })).toHaveAttribute("href", "/auth/hackatime/start?next=%2Fhq%3Fat%3Dfuse");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByText("nothing has been read yet.")).toBeInTheDocument();
    unmount();
    render(<FusePanel connected sync={{ ok: false, reason: "unavailable", message: "hackatime could not be reached" }} lastRead="Dec 17, 2026, 5:36 PM" />);
    expect(screen.getByTestId("fuse-status")).toHaveTextContent("hackatime is connected.");
    expect(screen.queryByRole("link", { name: "Connect Hackatime" })).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("hackatime could not be reached.");
    expect(screen.getByText("last read Dec 17, 2026, 5:36 PM.")).toBeInTheDocument();
  });

  it("lists projects on the whiteboard, marks the one on the bench and offers to switch", () => {
    const project = (id: string, name: string) => ({ id, name, slug: id, description: "d", hackatimeProject: "hp", hackatimeProjects: ["hp"], hidden: false, pending: 250, hasApproved: false }) as never;
    render(<BoardPanel projects={[project("p1", "Synth"), project("p2", "Tracker")]} activeId="p1" />);
    const rows = within(screen.getByTestId("lite-projects")).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Synth · on the bench");
    expect(rows[0]).toHaveTextContent("2.50 alt coins pending (not paid yet)");
    expect(within(rows[0]).queryByRole("button")).toBeNull();
    expect(within(rows[1]).getByRole("button", { name: "Work on Tracker" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New project" })).toHaveAttribute("href", "/hq?at=table&start=1");
    expect(screen.getByTestId("lite-visibility")).toHaveTextContent("public once your first ship is approved.");
    expect(screen.getByRole("button", { name: "Hide this project" })).toBeInTheDocument();
  });

  it("lists every project on the packing table, then offers a new one", () => {
    const project = (id: string, name: string, ship: string) => ({ id, name, slug: id, description: "d", hackatimeProject: "hp", hackatimeProjects: ["hp"], hidden: false, pending: 250, ship }) as never;
    const { rerender } = render(<TablePanel projects={[project("p1", "Synth", "2 days ready to ship"), project("p2", "Tracker", "ship #1 is with the reviewer")]} activeId="p1" canStart />);
    const rows = within(screen.getByTestId("table-projects")).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Synth · hp · on the bench");
    expect(rows[0]).toHaveTextContent("2 days ready to ship · 2.50 alt coins pending");
    expect(within(rows[0]).getByRole("link", { name: "Ship Synth" })).toHaveAttribute("href", "/hq?at=table&project=p1&pack=1");
    expect(rows[1]).toHaveTextContent("ship #1 is with the reviewer");
    expect(within(rows[1]).getByRole("link", { name: "Ship Tracker" })).toHaveAttribute("href", "/hq?at=table&project=p2&pack=1");
    expect(screen.getByRole("link", { name: "Start a new project" })).toHaveAttribute("href", "/hq?at=table&start=1");
    // At the limit there is nothing to start.
    rerender(<TablePanel projects={[project("p1", "Synth", "nothing to ship yet")]} activeId="p1" canStart={false} />);
    expect(screen.queryByRole("link", { name: "Start a new project" })).toBeNull();
  });

  it("offers to start a project when there is none", () => {
    render(<StartProject what="there is nothing on the bench yet." />);
    expect(screen.getByTestId("garage-no-project")).toHaveTextContent("there is nothing on the bench yet.");
    expect(screen.getByRole("link", { name: "Start a project" })).toHaveAttribute("href", "/hq?at=table&start=1");
  });
});

describe("what the room is told", () => {
  it("has no glow without power whatever the condition", () => {
    const view = roomView({ condition: { level: 7, todayProductive: true, ifProductive: 7, ifMissed: 7 }, hackatimeConnected: false, earned: earned([]), ship: { number: 1, status: "new", inReview: null } });
    expect(view).toMatchObject({ level: 7, power: false, glow: 0 });
  });
});
