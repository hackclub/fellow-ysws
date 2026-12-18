"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CSSProperties } from "react";
import { OPENING_SOON, placeById, type PlaceId } from "@/lib/lite/city/places";

// The cover that bridges a page change when someone goes into a building: the building's colour
// closes in from the edges of the screen like an iris, its name stands on it while the page changes
// underneath, and the cover fades away. It lives in the Lite shell
// because the city itself is gone the moment the page changes.
// See openspec/changes/lite-onboarding/design.md decision 6.

/** How long the cover takes to close over the screen, and to lift again. */
export const COVER_FADE_MS = 320;
/** However the navigation goes, the cover never stays longer than this. */
export const COVER_MAX_MS = 6000;
/** Where the city reads which building was entered, so it can pull back out of it on return. */
export const ENTERED_KEY = "ff_lite_entered";

/** `href` opens another page under the place's cover: the garage door uses HQ's cover to go back out to the city. */
type Enter = (place: PlaceId, opts?: { delay?: number; href?: string }) => void;
const CoverContext = createContext<Enter | null>(null);

/** Goes into a place: covers the screen after `delay` ms, then opens its page. Null outside the Lite shell. */
export const useEnterPlace = () => useContext(CoverContext);

type Cover = { place: PlaceId; phase: "waiting" | "in" | "out" };

export function TransitionCover({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [cover, setCover] = useState<Cover | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const from = useRef<string | null>(null);

  const clear = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);
  const lift = useCallback(() => {
    clear();
    from.current = null;
    setCover((c) => (c ? { ...c, phase: "out" } : null));
    timers.current.push(setTimeout(() => setCover(null), COVER_FADE_MS));
  }, [clear]);

  const enter = useCallback<Enter>(
    (place, { delay = 0, href: to } = {}) => {
      const href = to ?? placeById(place).href;
      if (!href || from.current !== null) return;
      clear();
      from.current = pathname;
      router.prefetch(href);
      setCover({ place, phase: "waiting" });
      timers.current.push(
        setTimeout(() => setCover({ place, phase: "in" }), delay),
        setTimeout(() => router.push(href), delay + COVER_FADE_MS),
        setTimeout(lift, delay + COVER_MAX_MS),
      );
    },
    [clear, lift, pathname, router],
  );

  // The page changed underneath: lift the cover.
  useEffect(() => {
    if (from.current !== null && pathname !== from.current) lift();
  }, [pathname, lift]);
  useEffect(() => clear, [clear]);

  const value = useMemo(() => enter, [enter]);
  return (
    <CoverContext.Provider value={value}>
      {children}
      {cover && <CoverView cover={cover} />}
    </CoverContext.Provider>
  );
}

function CoverView({ cover }: { cover: Cover }) {
  const place = placeById(cover.place);
  return (
    <div className={`cover cover-${cover.phase}`} style={{ "--cover": place.cover } as CSSProperties} data-testid="lite-cover" data-phase={cover.phase} aria-hidden="true">
      <p className="cover-name">
        <span className="cover-sign">{place.sign}</span>
        <span className="cover-label">{place.href ? place.label : OPENING_SOON}</span>
      </p>
      {/* Shows only when the page is slow to arrive. */}
      <span className="cover-bar" />
    </div>
  );
}
