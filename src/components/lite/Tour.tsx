"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { tourSeenAction } from "@/app/lite/actions";
import { OPENING_SOON, placeById, PLACES, TOUR_ORDER, type PlaceId } from "@/lib/lite/city/places";
import { useCityFrame } from "./city/frame";
import { useEnterPlace } from "./TransitionCover";

// The dashboard tour: one step for each place, the same words over the city and on the plain page.
// While it runs everything else is dimmed and can't be used; only the place it is on stays lit.
// The step is client state only; what is stored is that the tour was finished or skipped.
// See openspec/changes/lite-onboarding/design.md decision 3.

type TourState = {
  step: number | null;
  place: PlaceId | null;
  go: (step: number) => void;
  close: () => void;
};
const TourContext = createContext<TourState>({
  step: null,
  place: null,
  go() {},
  close() {},
});

/** The place the tour is on right now, or null when no tour is showing. */
export const useTourPlace = () => useContext(TourContext).place;

export function TourProvider({ initialOpen, children }: { initialOpen: boolean; children: ReactNode }) {
  const [step, setStep] = useState<number | null>(initialOpen ? 0 : null);
  const [, start] = useTransition();
  const close = useCallback(() => {
    setStep(null);
    // Seen, whichever way it ended. The tour has already closed on screen, so this isn't waited for.
    start(() => tourSeenAction());
  }, []);
  const value = useMemo(
    () => ({
      step,
      place: step === null ? null : TOUR_ORDER[step],
      go: setStep,
      close,
    }),
    [step, close],
  );
  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
}

export function Tour() {
  const { step, go, close } = useContext(TourContext);
  const panel = useRef<HTMLElement>(null);
  const wasOpen = useRef(false);
  const open = step !== null;

  // Opening moves focus into the tour; closing hands it back to the page.
  useEffect(() => {
    if (open && !wasOpen.current) panel.current?.focus();
    if (!open && wasOpen.current) document.querySelector<HTMLElement>("[data-tour-return]")?.focus();
    wasOpen.current = open;
  }, [open]);

  // Escape skips. Tab stays inside the tour: everything else is dimmed and out of reach until it ends.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close();
      if (e.key !== "Tab" || !panel.current) return;
      const stops = [...panel.current.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)")];
      const at = stops.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (at <= 0 ? stops.length - 1 : at - 1) : at === stops.length - 1 ? 0 : at + 1;
      e.preventDefault();
      stops[next]?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (step === null) return null;
  const place = placeById(TOUR_ORDER[step]);
  const last = step === TOUR_ORDER.length - 1;
  return (
    <>
      {/* Dims the page. Over the city it leaves a ring of light on the building this step is about. */}
      <div className="tour-dim" data-testid="tour-dim" aria-hidden="true" />
      <section ref={panel} className="tour" role="dialog" aria-modal="true" aria-label="Tour of the city" tabIndex={-1} data-testid="lite-tour">
        <p className="tour-count" data-testid="tour-count">
          {step + 1} of {TOUR_ORDER.length}
        </p>
        <div aria-live="polite">
          <h2 className="tour-place">
            {place.sign}
            <span className="tour-label">{place.href ? place.label : OPENING_SOON}</span>
          </h2>
          <p className="tour-text" data-testid="tour-text">
            {place.tour}
          </p>
        </div>
        <div className="tour-actions">
          {step > 0 && (
            <button type="button" className="tour-button quiet" onClick={() => go(step - 1)}>
              Back
            </button>
          )}
          {last ? (
            <>
              <Link href="/projects/new" className="tour-button" onClick={close}>
                Start a project
              </Link>
              <button type="button" className="tour-button quiet" onClick={close}>
                Done
              </button>
            </>
          ) : (
            <>
              <button type="button" className="tour-button" onClick={() => go(step + 1)}>
                Next
              </button>
              <button type="button" className="tour-button quiet" onClick={close}>
                Skip the tour
              </button>
            </>
          )}
        </div>
      </section>
    </>
  );
}

/** Starts the tour again. Also where focus goes back to when the tour closes. */
export function TourReplay() {
  const { step, go } = useContext(TourContext);
  return (
    <button type="button" className="text-link" onClick={() => go(0)} disabled={step !== null} data-tour-return>
      Take the tour again
    </button>
  );
}

/** A link to every place. On the tour the current one is marked; over the city a click goes in through the cover. */
export function PlaceLinks() {
  const touring = useTourPlace();
  const enter = useEnterPlace();
  const city = useCityFrame();
  return (
    <nav className="dash-links" aria-label="Places" data-testid="lite-places">
      {PLACES.map((place) => {
        const className = `dash-link${place.href ? "" : " locked"}${touring === place.id ? " touring" : ""}`;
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
            onClick={(e) => {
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
