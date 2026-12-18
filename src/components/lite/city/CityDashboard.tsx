"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { CITY_COOKIE } from "@/lib/lite/city/places";
import { useTourPlace } from "../Tour";
import { FrameContext, SpotContext, type CityFrame, type Spot } from "./frame";
import { useCityGate } from "./gate";

// Loaded only once the gate passes, so a phone never requests the 3D code.
const CityScene = dynamic(() => import("./CityScene"), { ssr: false, loading: () => null });



/** Puts the plain dashboard back if the city fails to load or crashes while drawing. */
export class CityBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const never = () => () => {};
/** False while rendering on the server and while hydrating; true from then on. */
const useHydrated = () => useSyncExternalStore(never, () => true, () => false);

/**
 * The dashboard's frame. Its children are the plain dashboard, rendered on the server and always
 * present: the balance and the links. When the city can be shown it is drawn behind them and the
 * frame's `data-city` restyles the same balance and links as an overlay.
 *
 * `hint` is whether this browser showed the city last time. Until the browser has been checked the
 * frame trusts it, so a returning desktop visitor never sees the plain layout flash by.
 *
 * Until the city's first frame is drawn the frame shows a still picture of it, laid out to the
 * pixel where the live city will be, and fades from one to the other.
 *
 * On the tour the frame knows where the current building is on screen: the dimmer leaves a ring of
 * light there and the tour's words sit beside it.
 */
export function CityDashboard({ hint = false, children }: { hint?: boolean; children: ReactNode }) {
  const allowed = useCityGate();
  const hydrated = useHydrated();
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const highlight = useTourPlace();
  const [spot, setSpot] = useState<Spot | null>(null);
  const mount = allowed && !failed;
  const frame: CityFrame = mount && ready ? "on" : !failed && (hydrated ? allowed : hint) ? "loading" : "off";

  useEffect(() => {
    document.cookie = mount ? `${CITY_COOKIE}=1; path=/dashboard; max-age=31536000; samesite=lax` : `${CITY_COOKIE}=; path=/dashboard; max-age=0; samesite=lax`;
  }, [mount]);

  // The tour's ring and words follow the building; with no position yet (the city is still loading) they sit in the middle.
  const lit = frame === "on" && highlight !== null ? spot : null;
  const style = lit ? ({ "--spot-x": `${lit.x}px`, "--spot-y": `${lit.y}px`, "--spot-r": `${lit.r}px` } as CSSProperties) : undefined;

  return (
    <FrameContext.Provider value={frame}>
      <div className="dash" data-city={frame} data-tour-side={lit ? (lit.x < lit.width * 0.55 ? "right" : "left") : undefined} style={style} data-testid="lite-dash">
        {frame !== "off" && (
          <div className="dash-loading" data-state={frame} data-testid="city-loading" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element -- a fixed-size still, positioned by CSS to match the canvas */}
            <img className="dash-poster" src="/lite/city-poster.webp" alt="" decoding="async" />
          </div>
        )}
        {mount && (
          <CityBoundary onError={() => setFailed(true)}>
            <div className="dash-city" aria-hidden="true">
              <CityScene onReady={() => setReady(true)} highlight={highlight} onSpot={setSpot} />
            </div>
          </CityBoundary>
        )}
        <SpotContext.Provider value={lit}>{children}</SpotContext.Provider>
      </div>
    </FrameContext.Provider>
  );
}
