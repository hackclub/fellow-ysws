"use client";

import { useSyncExternalStore } from "react";

// Decides whether the 3D city may be shown. Phones, browsers without WebGL and people who ask for
// reduced motion get the plain dashboard instead, and never download the city's code.
// See openspec/changes/lite-city-shop/design.md decision 3.

export const CITY_MIN_WIDTH = 900;

export type CityEnv = { width: number; reducedMotion: boolean; webgl: boolean };

export function canShowCity(env: CityEnv): boolean {
  return env.width >= CITY_MIN_WIDTH && !env.reducedMotion && env.webgl;
}

let webgl: boolean | null = null;
/** Whether this browser can make a WebGL context. Checked once. */
export function hasWebGL(): boolean {
  if (webgl === null) {
    try {
      const canvas = document.createElement("canvas");
      webgl = !!(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
    } catch {
      webgl = false;
    }
  }
  return webgl;
}

const REDUCED = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const motion = window.matchMedia(REDUCED);
  window.addEventListener("resize", onChange);
  motion.addEventListener("change", onChange);
  return () => {
    window.removeEventListener("resize", onChange);
    motion.removeEventListener("change", onChange);
  };
}

const snapshot = () => canShowCity({ width: window.innerWidth, reducedMotion: window.matchMedia(REDUCED).matches, webgl: hasWebGL() });

/** False on the server and until the browser has been checked, so the plain dashboard is what renders first. */
export function useCityGate(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
