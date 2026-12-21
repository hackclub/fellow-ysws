"use client";

import { HackatimeNotice } from "@/components/HackatimeNotice";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { tourSeenAction } from "@/app/lite/actions";
import { OPENING_SOON, PLACES, type PlaceId } from "@/lib/lite/city/places";
import type { ObjectId } from "@/lib/lite/garage/room";
import { BENCH_PARTS, TOUR_STEPS, tourStep, type BenchPart, type TourAt, type TourFacts, type TourStepId, type TourWhere } from "@/lib/lite/tour";
import { SpotContext, useCityFrame } from "./city/frame";
import { CITY_MIN_WIDTH } from "./city/gate";
import { useEnterPlace } from "./TransitionCover";

// The guided first run: five steps across the city and the garage, each finished by doing what it
// asks. Which step it is on is worked out from what the participant has done (src/lib/lite/tour.ts);
// the only thing stored is that the tour was finished or skipped. While it runs, everything but the
// tour, the thing the step is about and the panel that thing opens is dimmed and can't be used.
// See openspec/changes/lite-journal-and-guided-tour/design.md decisions 7 and 8.

/** Set while a replay is running: the number of the last step moved past. Per tab, and gone when the replay ends. */
export const REPLAY_KEY = "ff_lite_tour_replay";

const listeners = new Set<() => void>();
const replayStore = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  get(): string | null {
    try {
      return window.sessionStorage.getItem(REPLAY_KEY);
    } catch {
      return null;
    }
  },
  set(value: string | null) {
    try {
      if (value === null) window.sessionStorage.removeItem(REPLAY_KEY);
      else window.sessionStorage.setItem(REPLAY_KEY, value);
    } catch {
      // No session storage: a replay then lasts only as long as the page.
    }
    listeners.forEach((fn) => fn());
  },
};

const onResize = (fn: () => void) => {
  window.addEventListener("resize", fn);
  return () => window.removeEventListener("resize", fn);
};
/** The tour is for a desktop: HQ is. False on the server, so it never starts before the window has been measured. */
const useWide = () => useSyncExternalStore(onResize, () => window.innerWidth >= CITY_MIN_WIDTH, () => false);

type TourState = {
  where: TourWhere;
  /** The step being shown, or null when no tour is. */
  at: TourAt | null;
  /** On the workbench step: which part is being explained. */
  part: number;
  /** Moves past the step, or on to the workbench's next part. */
  next: () => void;
  /** Ends the tour for good, finished or skipped. */
  end: () => void;
  replay: () => void;
  /** The tour was finished on this page: the door is the way to the city. */
  finished: boolean;
};
const TourContext = createContext<TourState>({ where: "dashboard", at: null, part: 0, next() {}, end() {}, replay() {}, finished: false });

/** The place the tour is pointing at over the city, or null. */
export const useTourPlace = (): PlaceId | null => {
  const { at } = useContext(TourContext);
  return at && "place" in at.step.target ? at.step.target.place : null;
};

/** What the garage needs to host the tour: the object the step is about, the part of the workbench being explained, and whether to mark the door. */
export function useGarageTour(): { object: ObjectId | null; step: TourStepId | null; mark: BenchPart["mark"] | null; door: boolean } {
  const { at, part, finished } = useContext(TourContext);
  const object = at && "object" in at.step.target ? at.step.target.object : null;
  return { object, step: at?.step.id ?? null, mark: at?.step.id === "bench" ? BENCH_PARTS[part].mark : null, door: finished };
}

export function TourProvider({ where, facts, seen, children }: { where: TourWhere; facts: TourFacts; /** The participant finished or skipped the tour before. */ seen: boolean; children: ReactNode }) {
  const wide = useWide();
  const stored = useSyncExternalStore(replayStore.subscribe, replayStore.get, () => null);
  const replaying = stored !== null;
  // A first run keeps how far the workbench was read on the page; a replay keeps it for the tab, so it survives going from the city into HQ.
  const [read, setRead] = useState(0);
  const [part, setPart] = useState(0);
  const [ended, setEnded] = useState(false);
  const [finished, setFinished] = useState(false);
  const [, start] = useTransition();
  const passed = replaying ? Number(stored) || 0 : read;
  const showing = wide && (replaying || (!seen && !ended));
  const at = showing ? tourStep({ where, facts, replay: replaying, passed }) : null;

  const end = useCallback(() => {
    setEnded(true);
    setPart(0);
    setRead(0);
    replayStore.set(null);
    // Seen, whichever way it ended. The tour has already closed on screen, so this isn't waited for.
    start(() => tourSeenAction());
  }, []);
  const next = useCallback(() => {
    if (!at?.canNext) return;
    if (at.step.id === "bench" && part < BENCH_PARTS.length - 1) return setPart(part + 1);
    setPart(0);
    if (at.index === TOUR_STEPS.length - 1) {
      setFinished(true);
      return end();
    }
    if (replaying) replayStore.set(String(at.index));
    else setRead(at.index);
  }, [at, part, replaying, end]);
  const replay = useCallback(() => {
    setEnded(false);
    setFinished(false);
    setPart(0);
    replayStore.set("0");
  }, []);

  const value = useMemo(() => ({ where, at, part, next, end, replay, finished }), [where, at, part, next, end, replay, finished]);
  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
}

const FOCUSABLE = 'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])';
const usable = (el: HTMLElement) => !el.closest("[hidden]") && !(el as HTMLButtonElement).disabled && el.getAttribute("aria-disabled") !== "true";

/** Everything Tab may reach during the tour, in page order: the tour, the thing the step is about, and the panel it opens. */
function stops(within: HTMLElement | null): HTMLElement[] {
  const roots = within ? [within] : [...document.querySelectorAll<HTMLElement>("[data-tour-stop]")];
  const found = new Set<HTMLElement>();
  for (const root of roots) {
    if (root.matches(FOCUSABLE)) found.add(root);
    root.querySelectorAll<HTMLElement>(FOCUSABLE).forEach((el) => found.add(el));
  }
  return [...found].filter(usable).sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}

const CONNECT = `/auth/hackatime/start?next=${encodeURIComponent("/hq?at=fuse")}`;

export function Tour() {
  const { where, at, part, next, end } = useContext(TourContext);
  const enter = useEnterPlace();
  const spot = useContext(SpotContext);
  const panel = useRef<HTMLElement>(null);
  const confirm = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const [asking, setAsking] = useState(false);
  const open = at !== null;

  // Opening moves focus into the tour; closing hands it back to the page.
  useEffect(() => {
    if (open && !wasOpen.current) panel.current?.focus();
    if (!open && wasOpen.current) document.querySelector<HTMLElement>("[data-tour-return]")?.focus();
    wasOpen.current = open;
  }, [open]);

  // The confirmation takes focus while it is up, and gives it back to the tour when it is turned down.
  useEffect(() => {
    if (!open) return;
    if (asking) confirm.current?.querySelector<HTMLElement>("[data-keep]")?.focus();
  }, [asking, open]);

  // Escape asks before skipping. Tab stays within the tour, the thing the step is about and its panel.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Before the garage hears it: Escape must not also close the panel underneath.
        e.preventDefault();
        e.stopPropagation();
        if (asking) panel.current?.focus();
        return setAsking(!asking);
      }
      if (e.key !== "Tab") return;
      const all = stops(asking ? confirm.current : null);
      if (!all.length) return;
      const here = all.indexOf(document.activeElement as HTMLElement);
      const to = e.shiftKey ? (here <= 0 ? all.length - 1 : here - 1) : here === all.length - 1 ? 0 : here + 1;
      e.preventDefault();
      all[to]?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, asking]);

  if (!at) return null;
  const { step, index } = at;
  const bench = step.id === "bench";
  const last = index === TOUR_STEPS.length - 1;
  return (
    <>
      {/* Over the city the dimmer covers everything and leaves a ring of light on HQ: a click inside the ring goes in, a click anywhere else does nothing. In the garage the room does its own dimming. */}
      {where === "dashboard" && (
        <div
          className="tour-dim"
          data-testid="tour-dim"
          aria-hidden="true"
          onClick={(e) => {
            if (!spot || !enter || asking) return;
            const box = e.currentTarget.getBoundingClientRect();
            if (Math.hypot(e.clientX - box.left - spot.x, e.clientY - box.top - spot.y) <= spot.r) enter("hq");
          }}
        />
      )}
      <section ref={panel} className="tour" role="dialog" aria-label="Getting started" tabIndex={-1} data-tour-stop data-step={step.id} data-testid="lite-tour">
        <p className="tour-count" data-testid="tour-count">
          {index + 1} of {TOUR_STEPS.length}
        </p>
        <div aria-live="polite">
          <h2 className="tour-place">{step.title}</h2>
          <p className="tour-text" data-testid="tour-text">
            {bench ? BENCH_PARTS[part].text : step.text}
          </p>
          {bench && (
            <p className="tour-part" data-testid="tour-part">
              {step.text} part {part + 1} of {BENCH_PARTS.length}
            </p>
          )}
        </div>
        <div className="tour-actions" inert={asking}>
          {step.id === "fuse" && !at.canNext && (
            <>
              <a href={CONNECT} className="tour-button">
                Connect Hackatime
              </a>
              <HackatimeNotice className="tour-count" />
            </>
          )}
          {at.canNext && (
            <button type="button" className="tour-button" onClick={next}>
              {bench && part < BENCH_PARTS.length - 1 ? "Next" : step.next}
            </button>
          )}
          {!last && (
            <button type="button" className="tour-button quiet" onClick={() => setAsking(true)}>
              Skip the tour
            </button>
          )}
        </div>
        {asking && (
          <div ref={confirm} className="tour-confirm" role="alertdialog" aria-modal="true" aria-labelledby="tour-confirm-title" aria-describedby="tour-confirm-text" data-testid="tour-confirm">
            <h3 id="tour-confirm-title">Skip the tour?</h3>
            <p id="tour-confirm-text">are you sure? you can take it again later from the city.</p>
            <div className="tour-actions">
              <button
                type="button"
                className="tour-button"
                data-keep
                onClick={() => {
                  setAsking(false);
                  panel.current?.focus();
                }}
              >
                Keep going
              </button>
              <button
                type="button"
                className="tour-button quiet"
                onClick={() => {
                  setAsking(false);
                  end();
                }}
              >
                Yes, skip it
              </button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

/** Starts the tour again. Also where focus goes back to when the tour closes. */
export function TourReplay() {
  const { at, replay } = useContext(TourContext);
  return (
    <button type="button" className="text-link" onClick={replay} disabled={at !== null} data-tour-return>
      Take the tour again
    </button>
  );
}

/** A link to every place. On the tour the one it points at is marked and the others don't respond; over the city a click goes in through the cover. */
export function PlaceLinks() {
  const touring = useTourPlace();
  const enter = useEnterPlace();
  const city = useCityFrame();
  return (
    <nav className="dash-links" aria-label="Places" data-testid="lite-places">
      {PLACES.map((place) => {
        const className = `dash-link${place.href ? "" : " locked"}${touring === place.id ? " touring" : ""}`;
        // On the tour only the place it points at can be entered.
        const held = touring !== null && touring !== place.id;
        const body = (
          <>
            <span className="dash-link-sign">{place.sign}</span>
            <span className="dash-link-label">{place.href ? place.label : OPENING_SOON}</span>
            <span className="dash-link-blurb">{place.blurb}</span>
          </>
        );
        return place.href ? (
          <Link
            key={place.id}
            href={place.href}
            className={className}
            data-place={place.id}
            aria-disabled={held || undefined}
            tabIndex={held ? -1 : undefined}
            data-tour-stop={touring === place.id ? "" : undefined}
            onClick={(e) => {
              if (held) return e.preventDefault();
              // Over the city the cover bridges the page change. Plain view, or a click meant for a new tab: an ordinary link.
              if (city !== "on" || !enter || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              enter(place.id);
            }}
          >
            {body}
          </Link>
        ) : (
          <span key={place.id} className={className} role="link" aria-disabled="true" data-place={place.id}>
            {body}
          </span>
        );
      })}
    </nav>
  );
}
