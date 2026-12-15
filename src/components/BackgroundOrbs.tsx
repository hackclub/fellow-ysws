"use client";

import { useEffect, useRef, type CSSProperties } from "react";

/** Where each orb rests (share of the viewport), how big it is and its colour. */
const ORBS = [
  { x: 0.1, y: 0.16, size: "clamp(260px, 38vw, 560px)", tint: "rgba(242, 163, 95, 0.34)" },
  { x: 0.86, y: 0.1, size: "clamp(220px, 30vw, 440px)", tint: "rgba(43, 58, 66, 0.15)" },
  { x: 0.62, y: 0.46, size: "clamp(200px, 26vw, 380px)", tint: "rgba(249, 207, 166, 0.5)" },
  { x: 0.2, y: 0.78, size: "clamp(220px, 30vw, 460px)", tint: "rgba(194, 65, 12, 0.14)" },
  { x: 0.92, y: 0.72, size: "clamp(260px, 36vw, 540px)", tint: "rgba(242, 163, 95, 0.28)" },
  { x: 0.45, y: 0.98, size: "clamp(200px, 28vw, 420px)", tint: "rgba(43, 58, 66, 0.12)" },
  // Smaller ones filling the gaps between the big six.
  { x: 0.4, y: 0.08, size: "clamp(140px, 16vw, 240px)", tint: "rgba(194, 65, 12, 0.13)" },
  { x: 0.66, y: 0.2, size: "clamp(120px, 13vw, 200px)", tint: "rgba(242, 163, 95, 0.36)" },
  { x: 0.3, y: 0.42, size: "clamp(150px, 18vw, 280px)", tint: "rgba(43, 58, 66, 0.11)" },
  { x: 0.04, y: 0.5, size: "clamp(130px, 15vw, 230px)", tint: "rgba(249, 207, 166, 0.55)" },
  { x: 0.84, y: 0.4, size: "clamp(130px, 14vw, 220px)", tint: "rgba(194, 65, 12, 0.12)" },
  { x: 0.5, y: 0.7, size: "clamp(140px, 17vw, 260px)", tint: "rgba(242, 163, 95, 0.3)" },
  { x: 0.72, y: 0.88, size: "clamp(120px, 13vw, 200px)", tint: "rgba(249, 207, 166, 0.5)" },
  { x: 0.06, y: 0.96, size: "clamp(130px, 15vw, 230px)", tint: "rgba(43, 58, 66, 0.12)" },
  { x: 0.97, y: 0.28, size: "clamp(110px, 12vw, 180px)", tint: "rgba(242, 163, 95, 0.32)" },
  { x: 0.24, y: 0.24, size: "clamp(100px, 11vw, 170px)", tint: "rgba(249, 207, 166, 0.55)" },
];

const RADIUS = 420; // px from the pointer inside which an orb is pushed
const PUSH = 3.2; // strength of the push right next to the pointer
const SPRING = 0.012; // pull back towards the resting place
const DAMPING = 0.88; // share of speed kept each frame (at 60 frames a second)

/**
 * Soft orbs of colour behind every page. Each backs away from the pointer, then settles home
 * again; with no pointer nearby they are still. Decorative only: hidden from assistive tech,
 * never takes clicks, and for touch devices and anyone who asks for reduced motion the orbs do
 * not move at all.
 */
export function BackgroundOrbs() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const els = Array.from(root.children) as HTMLElement[];
    const state = ORBS.map(() => ({ ox: 0, oy: 0, vx: 0, vy: 0 }));
    let pointer: { x: number; y: number } | null = null;
    let frame = 0;
    let last = 0;

    const step = (now: number) => {
      // Scale by elapsed time so the motion is the same on 60Hz and 120Hz screens.
      const dt = last ? Math.min((now - last) / 16.67, 3) : 1;
      last = now;
      const w = window.innerWidth;
      const h = window.innerHeight;
      let moving = false;

      state.forEach((s, i) => {
        let ax = -SPRING * s.ox;
        let ay = -SPRING * s.oy;
        if (pointer) {
          const dx = ORBS[i].x * w + s.ox - pointer.x;
          const dy = ORBS[i].y * h + s.oy - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < RADIUS) {
            const force = PUSH * (1 - dist / RADIUS) ** 2;
            // Pointer dead centre on the orb: there is no "away", so pick a side.
            ax += dist > 1 ? (dx / dist) * force : force;
            ay += dist > 1 ? (dy / dist) * force : 0;
          }
        }
        const keep = DAMPING ** dt;
        s.vx = (s.vx + ax * dt) * keep;
        s.vy = (s.vy + ay * dt) * keep;
        s.ox += s.vx * dt;
        s.oy += s.vy * dt;
        els[i].style.translate = `${s.ox.toFixed(1)}px ${s.oy.toFixed(1)}px`;
        if (Math.abs(s.vx) + Math.abs(s.vy) > 0.02 || Math.abs(ax) + Math.abs(ay) > 0.002) moving = true;
      });

      // Stop once everything has settled; the next pointer event starts it again.
      if (moving) {
        frame = requestAnimationFrame(step);
      } else {
        frame = 0;
        last = 0;
      }
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(step);
    };
    const onMove = (e: PointerEvent) => {
      pointer = { x: e.clientX, y: e.clientY };
      wake();
    };
    const onLeave = () => {
      pointer = null;
      wake();
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={ref} className="bg-orbs" aria-hidden="true">
      {ORBS.map((orb, i) => (
        <div
          key={i}
          className="bg-orb"
          style={
            {
              "--orb-x": `${orb.x * 100}%`,
              "--orb-y": `${orb.y * 100}%`,
              "--orb-size": orb.size,
              "--orb-tint": orb.tint,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
