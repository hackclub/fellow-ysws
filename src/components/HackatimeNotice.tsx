"use client";

import { createContext, useContext, type ReactNode } from "react";

const Keeps = createContext(false);

/** Set once by the root layout: whether we keep people's Hackatime access (HACKATIME_SYNC). */
export function HackatimeAccessProvider({ keeps, children }: { keeps: boolean; children: ReactNode }) {
  return <Keeps.Provider value={keeps}>{children}</Keeps.Provider>;
}

/** Goes beside every button or link that connects Hackatime. Shows nothing while no access is kept. */
export function HackatimeNotice({ className = "small muted" }: { className?: string }) {
  if (!useContext(Keeps)) return null;
  return (
    <span className={className} style={{ display: "block" }} data-testid="hackatime-notice">
      we keep your hackatime access, encrypted, to read your time on the projects you link here, even while you&apos;re away. signing out doesn&apos;t stop
      it. you can disconnect whenever you like.
    </span>
  );
}
