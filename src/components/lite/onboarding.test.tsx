import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checklist } from "@/lib/lite/checklist";
import { PLACES, TOUR_ORDER } from "@/lib/lite/city/places";
import { Checklist } from "./Checklist";
import { FrameContext } from "./city/frame";
import { Coin } from "./Coin";
import { PlaceLinks, Tour, TourProvider, TourReplay } from "./Tour";
import { COVER_FADE_MS, COVER_MAX_MS, TransitionCover, useEnterPlace } from "./TransitionCover";

const nav = vi.hoisted(() => ({ pathname: "/dashboard", push: vi.fn(), prefetch: vi.fn() }));
const actions = vi.hoisted(() => ({ tourSeenAction: vi.fn(async () => {}), dismissChecklistAction: vi.fn(async () => {}) }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: nav.push, prefetch: nav.prefetch }) }));
vi.mock("@/app/lite/actions", () => actions);

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  nav.pathname = "/dashboard";
});

describe("the tour's words", () => {
  it("visits HQ, facebook, amazon and YC in that order, with something to say about each", () => {
    expect(TOUR_ORDER).toEqual(["hq", "facebook", "amazon", "yc"]);
    for (const place of PLACES) expect(place.tour.length).toBeGreaterThan(40);
    expect(PLACES.find((p) => p.id === "hq")!.tour).toMatch(/start a project/i);
    expect(PLACES.find((p) => p.id === "yc")!.tour).toMatch(/isn't open yet/);
  });
});

function dashboard(initialOpen = true) {
  return render(
    <TourProvider initialOpen={initialOpen}>
      <Tour />
      <PlaceLinks />
      <TourReplay />
    </TourProvider>,
  );
}
const count = () => screen.getByTestId("tour-count").textContent;
const marked = () => [...document.querySelectorAll(".dash-link.touring")].map((el) => el.getAttribute("data-place"));

describe("Tour", () => {
  it("opens on HQ for a first visit, takes focus, and marks the HQ link", () => {
    dashboard();
    const tour = screen.getByRole("dialog", { name: "Tour of the city" });
    expect(tour).toHaveFocus();
    expect(tour).toHaveAttribute("aria-modal", "true");
    // Everything else is dimmed while it runs.
    expect(screen.getByTestId("tour-dim")).toHaveAttribute("aria-hidden", "true");
    expect(count()).toBe("1 of 4");
    expect(screen.getByTestId("tour-text")).toHaveTextContent(/Start a project here/);
    expect(marked()).toEqual(["hq"]);
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
  });

  it("keeps Tab inside the tour, so the dimmed page can't be reached", () => {
    dashboard();
    const next = screen.getByRole("button", { name: "Next" });
    const skip = screen.getByRole("button", { name: "Skip the tour" });
    skip.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(next).toHaveFocus();
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(skip).toHaveFocus();
  });

  it("doesn't open for someone who has seen it", () => {
    dashboard(false);
    expect(screen.queryByTestId("lite-tour")).toBeNull();
    expect(screen.queryByTestId("tour-dim")).toBeNull();
    expect(marked()).toEqual([]);
  });

  it("goes forward and back, marking each place in turn", () => {
    dashboard();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(count()).toBe("2 of 4");
    expect(marked()).toEqual(["facebook"]);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(count()).toBe("3 of 4");
    expect(marked()).toEqual(["amazon"]);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(count()).toBe("2 of 4");
    expect(actions.tourSeenAction).not.toHaveBeenCalled();
  });

  it("announces each step's words politely", () => {
    dashboard();
    expect(screen.getByTestId("tour-text").closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
  });

  it("can be skipped on any step: it closes at once, is recorded as seen, and focus goes back to the page", () => {
    dashboard();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip the tour" }));
    expect(screen.queryByTestId("lite-tour")).toBeNull();
    expect(actions.tourSeenAction).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Take the tour again" })).toHaveFocus();
    expect(marked()).toEqual([]);
  });

  it("is skipped by Escape", () => {
    dashboard();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("lite-tour")).toBeNull();
    expect(actions.tourSeenAction).toHaveBeenCalledOnce();
  });

  it("ends on YC, offering to start a project or just finish, and either counts as seen", () => {
    dashboard();
    for (let n = 0; n < 3; n++) fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(count()).toBe("4 of 4");
    expect(screen.getByTestId("lite-tour")).toHaveTextContent("opening soon");
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    const start = screen.getByRole("link", { name: "Start a project" });
    expect(start).toHaveAttribute("href", "/projects/new");
    fireEvent.click(start);
    expect(actions.tourSeenAction).toHaveBeenCalledOnce();

    dashboard();
    for (let n = 0; n < 3; n++) fireEvent.click(screen.getAllByRole("button", { name: "Next" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(actions.tourSeenAction).toHaveBeenCalledTimes(2);
  });

  it("can be replayed from the start", () => {
    dashboard(false);
    fireEvent.click(screen.getByRole("button", { name: "Take the tour again" }));
    expect(count()).toBe("1 of 4");
    expect(screen.getByRole("button", { name: "Take the tour again" })).toBeDisabled();
  });
});

describe("PlaceLinks", () => {
  it("are ordinary links on the plain view, with YC announced as unavailable", () => {
    render(<PlaceLinks />);
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/projects", "/shop", "/hq", null]);
    const yc = document.querySelector("[data-place=yc]")!;
    expect(yc).toHaveAttribute("aria-disabled", "true");
    expect(fireEvent.click(document.querySelector("[data-place=amazon]")!)).toBe(true);
    expect(screen.queryByTestId("lite-cover")).toBeNull();
  });

  it("go in through the cover when the city is on, but leave a click meant for a new tab alone", () => {
    vi.useFakeTimers();
    render(
      <TransitionCover>
        <FrameContext.Provider value="on">
          <PlaceLinks />
        </FrameContext.Provider>
      </TransitionCover>,
    );
    const amazon = document.querySelector("[data-place=amazon]")!;
    expect(fireEvent.click(amazon, { metaKey: true })).toBe(true);
    expect(screen.queryByTestId("lite-cover")).toBeNull();
    expect(fireEvent.click(amazon)).toBe(false);
    act(() => void vi.advanceTimersByTime(1));
    expect(screen.getByTestId("lite-cover")).toHaveAttribute("data-phase", "in");
    act(() => void vi.advanceTimersByTime(COVER_FADE_MS));
    expect(nav.push).toHaveBeenCalledWith("/shop");
  });
});

describe("Checklist", () => {
  const none = { hackatimeConnected: false, hasProject: false, hasProductiveDay: false, hasShip: false, hasOrder: false };

  it("shows 0 of 5 with a link to each step for someone who has only joined", () => {
    render(<Checklist list={checklist(none)} />);
    expect(screen.getByTestId("checklist-count")).toHaveTextContent("0 of 5");
    expect(screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Connect Hackatime", "/auth/hackatime/start?next=/dashboard"],
      ["Create a project", "/projects/new"],
      ["Log a 30-minute day", "/hq"],
      ["Ship it", "/hq"],
      ["Spend your coins", "/shop"],
    ]);
  });

  it("ticks what is done, says so to screen readers, and offers no way to tick by hand", () => {
    render(<Checklist list={checklist({ ...none, hackatimeConnected: true, hasProject: true })} />);
    expect(screen.getByTestId("checklist-count")).toHaveTextContent("2 of 5");
    expect([...document.querySelectorAll("[data-done=true]")].map((li) => li.getAttribute("data-step"))).toEqual(["hackatime", "project"]);
    expect(document.querySelector("[data-step=project]")).toHaveTextContent("Create a project (done)");
    expect(document.querySelector("[data-step=ship]")).toHaveTextContent("(not done yet)");
    expect(screen.queryByRole("link", { name: "Create a project" })).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toEqual([]);
    expect(screen.getByRole("button", { name: "Hide this list" })).toBeInTheDocument();
  });
});

describe("Coin", () => {
  it("carries a dollar sign and is hidden from assistive technology", () => {
    render(<Coin />);
    const coin = screen.getByTestId("coin");
    expect(coin).toHaveAttribute("aria-hidden", "true");
    expect(coin).toHaveTextContent("$");
    expect(coin).toHaveClass("coin-small");
  });

  it("comes in a large size for the loading mark", () => {
    render(<Coin size="large" />);
    expect(screen.getByTestId("coin")).toHaveClass("coin-large");
  });
});

describe("TransitionCover", () => {
  let enter: ReturnType<typeof useEnterPlace> = null;
  function Probe() {
    enter = useEnterPlace();
    return null;
  }
  const mount = () =>
    render(
      <TransitionCover>
        <Probe />
      </TransitionCover>,
    );
  beforeEach(() => void vi.useFakeTimers());

  it("covers the screen in the place's colour after the delay, then opens its page", () => {
    mount();
    expect(screen.queryByTestId("lite-cover")).toBeNull();
    act(() => enter!("amazon", { delay: 400 }));
    expect(nav.prefetch).toHaveBeenCalledWith("/shop");
    expect(screen.getByTestId("lite-cover")).toHaveAttribute("data-phase", "waiting");
    act(() => void vi.advanceTimersByTime(400));
    const cover = screen.getByTestId("lite-cover");
    expect(cover).toHaveAttribute("data-phase", "in");
    expect(cover.style.getPropertyValue("--cover")).toBe("#1b232d");
    // The place's name stands on the cover while its page opens.
    expect(cover).toHaveTextContent("amazonshop");
    expect(nav.push).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(COVER_FADE_MS));
    expect(nav.push).toHaveBeenCalledExactlyOnceWith("/shop");
  });

  it("lifts once the page has changed", () => {
    const { rerender } = mount();
    act(() => enter!("hq"));
    act(() => void vi.advanceTimersByTime(COVER_FADE_MS + 1));
    nav.pathname = "/hq";
    rerender(
      <TransitionCover>
        <Probe />
      </TransitionCover>,
    );
    expect(screen.getByTestId("lite-cover")).toHaveAttribute("data-phase", "out");
    act(() => void vi.advanceTimersByTime(COVER_FADE_MS));
    expect(screen.queryByTestId("lite-cover")).toBeNull();
  });

  it("lifts by itself if the page never changes", () => {
    mount();
    act(() => enter!("facebook"));
    act(() => void vi.advanceTimersByTime(COVER_MAX_MS - 1));
    expect(screen.getByTestId("lite-cover")).toHaveAttribute("data-phase", "in");
    act(() => void vi.advanceTimersByTime(1 + COVER_FADE_MS));
    expect(screen.queryByTestId("lite-cover")).toBeNull();
  });

  it("does nothing for the locked place, and ignores a second click while going in", () => {
    mount();
    act(() => enter!("yc"));
    expect(screen.queryByTestId("lite-cover")).toBeNull();
    act(() => enter!("amazon"));
    act(() => enter!("hq"));
    act(() => void vi.advanceTimersByTime(COVER_FADE_MS + 1));
    expect(nav.push).toHaveBeenCalledExactlyOnceWith("/shop");
  });
});
