import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checklist } from "@/lib/lite/checklist";
import { Checklist } from "./Checklist";
import { FrameContext } from "./city/frame";
import { Coin } from "./Coin";
import { PlaceLinks } from "./Tour";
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

// The guided tour has its own tests: tour.test.tsx, and src/lib/lite/tour.test.ts for its rules.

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
      ["Create a project", "/hq?at=table&start=1"],
      ["Log a 30-minute day", "/hq?at=bench"],
      ["Ship it", "/hq?at=table"],
      ["Spend your alt coins", "/shop"],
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
  it("shows the portrait on both faces, with no text, and is hidden from assistive technology", () => {
    render(<Coin />);
    const coin = screen.getByTestId("coin");
    expect(coin).toHaveAttribute("aria-hidden", "true");
    expect(coin.textContent).toBe("");
    expect(coin.querySelectorAll(".coin-face")).toHaveLength(2);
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
