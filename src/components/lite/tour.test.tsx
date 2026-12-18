import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OBJECTS, PANELS, type ObjectId, type PanelId, type RoomView } from "@/lib/lite/garage/room";
import type { TourFacts } from "@/lib/lite/tour";
import { FrameContext, SpotContext } from "./city/frame";
import { Garage } from "./garage/Garage";
import type { GarageSceneProps } from "./garage/GarageScene";
import { PlaceLinks, REPLAY_KEY, Tour, TourProvider, TourReplay } from "./Tour";
import { COVER_FADE_MS, TransitionCover } from "./TransitionCover";

// See openspec/changes/lite-journal-and-guided-tour/specs/lite-onboarding/spec.md and specs/lite-hq-garage/spec.md.

const scene = vi.hoisted(() => ({ props: null as GarageSceneProps | null }));
const nav = vi.hoisted(() => ({ pathname: "/dashboard", push: vi.fn(), prefetch: vi.fn(), listeners: new Set<() => void>() }));
const actions = vi.hoisted(() => ({ tourSeenAction: vi.fn(async () => {}) }));

// The real room needs WebGL; what is tested here is what the tour does around it.
vi.mock("next/dynamic", () => ({
  default: () => (props: GarageSceneProps) => {
    scene.props = props;
    return null;
  },
}));
vi.mock("@/app/lite/actions", () => actions);
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (fn: () => void) => {
    nav.listeners.add(fn);
    return () => void nav.listeners.delete(fn);
  };
  return {
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search, () => "")),
    usePathname: () => nav.pathname,
    useRouter: () => ({ push: nav.push, prefetch: nav.prefetch, refresh: vi.fn() }),
  };
});

const realPush = window.history.pushState.bind(window.history);
const realReplace = window.history.replaceState.bind(window.history);
beforeEach(() => {
  realReplace(null, "", "/hq");
  vi.stubGlobal("innerWidth", 1440);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({})) as never);
  window.history.pushState = (...args: Parameters<typeof realPush>) => {
    realPush(...args);
    nav.listeners.forEach((fn) => fn());
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.useRealTimers();
  window.sessionStorage.clear();
  window.history.pushState = realPush;
  scene.props = null;
});

const NEW: TourFacts = { hackatimeConnected: false, hasProject: false };
const CONNECTED: TourFacts = { hackatimeConnected: true, hasProject: false };
const BUILDING: TourFacts = { hackatimeConnected: true, hasProject: true };

const count = () => screen.getByTestId("tour-count").textContent;
const words = () => screen.getByTestId("tour-text").textContent;
const tour = () => screen.queryByTestId("lite-tour");
const place = (id: string) => document.querySelector<HTMLElement>(`[data-place=${id}]`)!;

function dashboard(facts: TourFacts = NEW, seen = false) {
  return render(
    <TourProvider where="dashboard" facts={facts} seen={seen}>
      <Tour />
      <PlaceLinks />
      <TourReplay />
    </TourProvider>,
  );
}

describe("the tour over the city", () => {
  it("starts for a new participant on its first step, pointing at HQ, and takes focus", () => {
    dashboard();
    const t = screen.getByRole("dialog", { name: "Getting started" });
    expect(t).toHaveFocus();
    expect(count()).toBe("1 of 5");
    expect(words()).toMatch(/garage of your own, where everything you build is logged and shipped/);
    expect([...document.querySelectorAll(".dash-link.touring")].map((el) => el.getAttribute("data-place"))).toEqual(["hq"]);
    expect(screen.getByTestId("tour-dim")).toHaveAttribute("aria-hidden", "true");
    // Nothing moves it on but going in: no next, no back.
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    expect(screen.getByTestId("tour-text").closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
  });

  it("is not shown to someone who has seen it", () => {
    dashboard(NEW, true);
    expect(tour()).toBeNull();
    expect(screen.queryByTestId("tour-dim")).toBeNull();
    expect(place("amazon")).not.toHaveAttribute("aria-disabled");
  });

  it("lets only HQ's link be followed: the other places don't respond", () => {
    dashboard();
    for (const id of ["facebook", "amazon"]) {
      expect(place(id)).toHaveAttribute("aria-disabled", "true");
      expect(place(id)).toHaveAttribute("tabindex", "-1");
      // Refused: the click's default, following the link, is cancelled.
      expect(fireEvent.click(place(id))).toBe(false);
    }
    expect(fireEvent.click(place("hq"))).toBe(true);
    expect(count()).toBe("1 of 5");
  });

  it("enters HQ from a click on its building, and does nothing for a click anywhere else in the city", () => {
    vi.useFakeTimers();
    render(
      <TransitionCover>
        <FrameContext.Provider value="on">
          <SpotContext.Provider value={{ x: 500, y: 300, r: 80, width: 1200 }}>
            <TourProvider where="dashboard" facts={NEW} seen={false}>
              <Tour />
              <PlaceLinks />
            </TourProvider>
          </SpotContext.Provider>
        </FrameContext.Provider>
      </TransitionCover>,
    );
    const dim = screen.getByTestId("tour-dim");
    // Where another building stands: under the dimmer, out of reach.
    fireEvent.click(dim, { clientX: 900, clientY: 320 });
    act(() => void vi.advanceTimersByTime(COVER_FADE_MS + 10));
    expect(screen.queryByTestId("lite-cover")).toBeNull();
    expect(nav.push).not.toHaveBeenCalled();
    // Inside the ring of light around HQ.
    fireEvent.click(dim, { clientX: 540, clientY: 330 });
    act(() => void vi.advanceTimersByTime(COVER_FADE_MS + 10));
    expect(nav.push).toHaveBeenCalledExactlyOnceWith("/hq");
  });

  it("keeps Tab within the tour and HQ's link", () => {
    dashboard();
    const skip = screen.getByRole("button", { name: "Skip the tour" });
    skip.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(place("hq")).toHaveFocus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(skip).toHaveFocus();
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(place("hq")).toHaveFocus();
  });

  it("doesn't start on a phone, and starts once the window is a desktop's", () => {
    vi.stubGlobal("innerWidth", 390);
    dashboard();
    expect(tour()).toBeNull();
    expect(actions.tourSeenAction).not.toHaveBeenCalled();
    vi.stubGlobal("innerWidth", 1280);
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(count()).toBe("1 of 5");
  });
});

describe("skipping the tour", () => {
  it("asks first, and declining returns to the same step with nothing recorded", () => {
    dashboard();
    fireEvent.click(screen.getByRole("button", { name: "Skip the tour" }));
    const ask = screen.getByRole("alertdialog", { name: "Skip the tour?" });
    expect(ask).toHaveAccessibleDescription(/you can take it again later/);
    expect(count()).toBe("1 of 5");
    expect(actions.tourSeenAction).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole("button", { name: "Keep going" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(count()).toBe("1 of 5");
    expect(actions.tourSeenAction).not.toHaveBeenCalled();
    expect(tour()).toHaveFocus();
  });

  it("closes at once when confirmed, counts as seen, and gives the page back", () => {
    dashboard();
    fireEvent.click(screen.getByRole("button", { name: "Skip the tour" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, skip it" }));
    expect(tour()).toBeNull();
    expect(screen.queryByTestId("tour-dim")).toBeNull();
    expect(actions.tourSeenAction).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Take the tour again" })).toHaveFocus();
    expect(place("amazon")).not.toHaveAttribute("aria-disabled");
    expect(fireEvent.click(place("amazon"))).toBe(true);
  });

  it("is asked by Escape, not done by it, and a second Escape turns it down", () => {
    dashboard();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(actions.tourSeenAction).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(count()).toBe("1 of 5");
    expect(actions.tourSeenAction).not.toHaveBeenCalled();
  });

  it("holds focus in the confirmation while it is open", () => {
    dashboard();
    fireEvent.click(screen.getByRole("button", { name: "Skip the tour" }));
    const keep = screen.getByRole("button", { name: "Keep going" });
    const yes = screen.getByRole("button", { name: "Yes, skip it" });
    expect(keep).toHaveFocus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(yes).toHaveFocus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(keep).toHaveFocus();
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(yes).toHaveFocus();
  });
});

describe("replaying the tour", () => {
  it("starts from the first step for someone who has seen it, and changes nothing else", () => {
    dashboard(BUILDING, true);
    expect(tour()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Take the tour again" }));
    expect(count()).toBe("1 of 5");
    expect(screen.getByRole("button", { name: "Take the tour again" })).toBeDisabled();
    expect(window.sessionStorage.getItem(REPLAY_KEY)).toBe("0");
    expect(actions.tourSeenAction).not.toHaveBeenCalled();
  });
});

const VIEW: RoomView = { level: 3, power: true, glow: 3, items: [], trophies: 0, box: "none", table: "pack ship #1" };
const TITLES: Record<PanelId, string> = { bench: "Workbench", table: "Packing table", board: "Whiteboard", boxes: "Past ships", shelf: "Trophy shelf", jar: "Alt coin jar", calendar: "Calendar", fuse: "Fuse box" };
const panels = Object.fromEntries(PANELS.map((id) => [id, <input key={id} aria-label={`in ${id}`} />])) as Record<PanelId, React.ReactNode>;
const control = (id: ObjectId) => document.querySelector<HTMLElement>(`.garage-control[data-object=${id}]`)!;
const garage = () => screen.getByTestId("garage");
const openPanel = () => garage().getAttribute("data-open");

function hq(facts: TourFacts, seen = false) {
  const ui = (f: TourFacts) => (
    <TourProvider where="hq" facts={f} seen={seen}>
      <Garage view={VIEW} figures={null} today={<p>today</p>} panels={panels} titles={TITLES} />
    </TourProvider>
  );
  const r = render(ui(facts));
  return { ...r, become: (f: TourFacts) => r.rerender(ui(f)) };
}

describe("the garage hosts the tour", () => {
  it("is on the fuse box step for someone who arrives without Hackatime: the fuse box is marked and nothing else opens", () => {
    hq(NEW);
    expect(count()).toBe("2 of 5");
    expect(words()).toMatch(/Hackatime tracks the time you spend building.*lights come on/);
    expect(screen.getByRole("link", { name: "Connect Hackatime" })).toHaveAttribute("href", "/auth/hackatime/start?next=%2Fhq%3Fat%3Dfuse");
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    expect(garage()).toHaveAttribute("data-touring", "fuse");
    expect(control("fuse")).toHaveClass("touring");
    expect(scene.props!.marked).toBe("fuse");
    // The workbench doesn't respond: not its control, not the thing in the room.
    expect(control("bench")).toBeDisabled();
    act(() => scene.props!.onOpen("bench"));
    expect(openPanel()).toBeNull();
    // Nor does it light up under the pointer.
    act(() => scene.props!.onMark("bench"));
    expect(scene.props!.marked).toBe("fuse");
    for (const o of OBJECTS) if (!["fuse", "door"].includes(o.id)) expect(control(o.id), o.id).toBeDisabled();
  });

  it("keeps the door usable throughout", () => {
    hq(NEW);
    const door = control("door");
    expect(door).toHaveAttribute("href", "/dashboard");
    expect(door).not.toHaveAttribute("aria-disabled");
    // No cover in this test, so the door is an ordinary link and its click goes through.
    expect(fireEvent.click(door)).toBe(true);
  });

  it("lets the step's own panel be opened and used, while the other objects still don't respond", () => {
    hq(CONNECTED);
    expect(count()).toBe("3 of 5");
    expect(words()).toMatch(/project starts as a box on this table.*fills up as you ship and keep shipping/);
    fireEvent.click(control("table"));
    expect(openPanel()).toBe("table");
    const field = screen.getByLabelText("in table");
    expect(field).toBeVisible();
    expect(field).toBeEnabled();
    act(() => scene.props!.onOpen("jar"));
    expect(openPanel()).toBe("table");
    expect(control("jar")).toBeDisabled();
  });

  it("keeps a panel the step isn't about shut, wherever the address points", () => {
    // Back from connecting Hackatime: the address still says the fuse box.
    realReplace(null, "", "/hq?at=fuse");
    hq(CONNECTED);
    expect(count()).toBe("3 of 5");
    expect(openPanel()).toBeNull();
    expect(screen.getByTestId("garage-panel")).not.toBeVisible();
  });

  it("keeps Tab within the tour, the step's control, the door and the open panel", () => {
    hq(CONNECTED);
    fireEvent.click(control("table"));
    const seen = new Set<Element>();
    for (let n = 0; n < 12; n++) {
      fireEvent.keyDown(window, { key: "Tab" });
      seen.add(document.activeElement!);
    }
    const names = [...seen].map((el) => el.getAttribute("data-object") ?? el.getAttribute("aria-label") ?? el.textContent);
    expect(names.sort()).toEqual(["Close", "Skip the tour", "door", "in table", "table"].sort());
  });

  it("asks about skipping on Escape and leaves the open panel open", () => {
    hq(CONNECTED);
    fireEvent.click(control("table"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(openPanel()).toBe("table");
  });

  it("gives the whole room back when the tour is skipped", () => {
    hq(NEW);
    fireEvent.click(screen.getByRole("button", { name: "Skip the tour" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, skip it" }));
    expect(tour()).toBeNull();
    expect(garage()).not.toHaveAttribute("data-touring");
    for (const o of OBJECTS) if (o.id !== "door") expect(control(o.id), o.id).toBeEnabled();
    fireEvent.click(control("jar"));
    expect(openPanel()).toBe("jar");
    expect(actions.tourSeenAction).toHaveBeenCalledOnce();
  });

  it("is not shown in a garage whose owner has seen it", () => {
    hq(NEW, true);
    expect(tour()).toBeNull();
    expect(control("bench")).toBeEnabled();
  });
});

describe("a step is finished by doing it", () => {
  it("moves on by itself as Hackatime is connected and the first project is created, then walks the workbench part by part", () => {
    const page = hq(NEW);
    expect(count()).toBe("2 of 5");

    // Back from Hackatime.
    page.become(CONNECTED);
    expect(count()).toBe("3 of 5");
    expect(garage()).toHaveAttribute("data-touring", "table");
    expect(screen.queryByRole("link", { name: "Connect Hackatime" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();

    // The first project exists.
    page.become(BUILDING);
    expect(count()).toBe("4 of 5");
    expect(garage()).toHaveAttribute("data-touring", "bench");
    // The step is about what is in the workbench's panel, so the panel is open.
    expect(openPanel()).toBe("bench");

    const parts: (string | null)[] = [];
    const said: string[] = [];
    for (let n = 0; n < 5; n++) {
      parts.push(garage().getAttribute("data-tour-part"));
      said.push(words()!);
      expect(screen.getByTestId("tour-part")).toHaveTextContent(`part ${n + 1} of 5`);
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
    }
    expect(parts).toEqual(["time", "journal", "kind", "lapse", "rules"]);
    expect(said[0]).toMatch(/counted automatically through Hackatime/);
    expect(said[1]).toMatch(/what you got done, what you learned and how you thought about it/);
    expect(said[2]).toMatch(/Business or technical/);
    expect(said[3]).toMatch(/Lapse link is optional/);
    expect(said[4]).toMatch(/No AI, at all/);

    // The last step: the door, and the way out to the city.
    expect(count()).toBe("5 of 5");
    expect(words()).toMatch(/Explore it, then start building/);
    expect(garage()).toHaveAttribute("data-touring", "door");
    expect(garage()).not.toHaveAttribute("data-tour-part");
    expect(openPanel()).toBeNull();
    expect(screen.queryByRole("button", { name: "Skip the tour" })).toBeNull();
    expect(actions.tourSeenAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    expect(tour()).toBeNull();
    expect(actions.tourSeenAction).toHaveBeenCalledOnce();
    // Left in the garage, free to use all of it, with the door marked as the way to the city.
    expect(garage()).not.toHaveAttribute("data-touring");
    expect(control("door")).toHaveClass("touring");
    expect(scene.props!.marked).toBe("door");
    for (const o of OBJECTS) if (o.id !== "door") expect(control(o.id), o.id).toBeEnabled();
  });

  it("goes straight to the packing table for someone who connected Hackatime before joining", () => {
    hq(CONNECTED);
    expect(count()).toBe("3 of 5");
  });

  it("shows the workbench step again after a reload", () => {
    realReplace(null, "", "/hq?at=bench&created=1");
    hq(BUILDING);
    expect(count()).toBe("4 of 5");
    expect(openPanel()).toBe("bench");
    expect(garage()).toHaveAttribute("data-tour-part", "time");
  });
});

describe("replaying in the garage", () => {
  it("walks every step for someone with Hackatime and a project, offering to continue and never asking them to connect or create", () => {
    window.sessionStorage.setItem(REPLAY_KEY, "0");
    hq(BUILDING, true);
    expect(count()).toBe("2 of 5");
    expect(screen.queryByRole("link", { name: "Connect Hackatime" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(count()).toBe("3 of 5");
    expect(garage()).toHaveAttribute("data-touring", "table");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(count()).toBe("4 of 5");
    // Where it got to is kept for the tab, so a reload carries on from here.
    expect(window.sessionStorage.getItem(REPLAY_KEY)).toBe("2");
    for (let n = 0; n < 5; n++) fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(count()).toBe("5 of 5");
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    expect(tour()).toBeNull();
    expect(window.sessionStorage.getItem(REPLAY_KEY)).toBeNull();
  });

  it("carries on from the step it reached after a reload", () => {
    window.sessionStorage.setItem(REPLAY_KEY, "2");
    hq(BUILDING, true);
    expect(count()).toBe("4 of 5");
  });

  it("can be skipped like a first run", () => {
    window.sessionStorage.setItem(REPLAY_KEY, "0");
    hq(BUILDING, true);
    fireEvent.click(screen.getByRole("button", { name: "Skip the tour" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, skip it" }));
    expect(tour()).toBeNull();
    expect(window.sessionStorage.getItem(REPLAY_KEY)).toBeNull();
  });
});
