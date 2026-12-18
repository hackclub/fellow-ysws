"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { isPanel, OBJECTS, objectById, type ObjectId, type PanelId, type RoomView } from "@/lib/lite/garage/room";
import { useGarageMode } from "../city/gate";
import { LITE_NAME } from "../nav";
import { Tour, useGarageTour } from "../Tour";
import { ENTERED_KEY, useEnterPlace } from "../TransitionCover";
import { setDraftPanel } from "./draft";

// The garage at HQ: a masthead, a control for everything in the room, today's band, the room, and one
// panel open at a time beside it (openspec/changes/lite-hq-workshop-look/design.md).
// The panels arrive already rendered by the server and stay mounted while hidden, so opening one
// asks the server for nothing and what was typed at the packing table survives closing it.
// See openspec/changes/lite-hq-garage/design.md decisions 5 to 7.
//
// While the guided first run is on, the room hosts it: the object the step is about is marked, the
// others don't respond (the door always does), and only that object's panel can be open.
// See openspec/changes/lite-journal-and-guided-tour/design.md decision 8.

// Loaded only on a wide window with WebGL, so nothing else ever requests the 3D code.
const GarageScene = dynamic(() => import("./GarageScene"), { ssr: false, loading: () => null });

/** Words given once after an action, then taken out of the address so a reload doesn't repeat them. */
export const NOTICE_PARAMS = ["created", "saved", "linked", "lapse", "ship", "visibility", "active", "hackatime"] as const;

export type GarageNotice = { text: string; tone?: "alert" };

/** Leaves the controls and panels in place if the room fails to load or crashes while drawing. */
class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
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

/** Sets or clears the open panel in the address, keeping everything else that is there. */
function address(panel: PanelId | null, strip: readonly string[] = []) {
  const url = new URL(window.location.href);
  if (panel) url.searchParams.set("at", panel);
  else url.searchParams.delete("at");
  for (const key of strip) url.searchParams.delete(key);
  return `${url.pathname}${url.search}`;
}

export function Garage({
  view,
  figures,
  today,
  panels,
  titles,
  notices = [],
  leaving = false,
  boxName = null,
}: {
  view: RoomView;
  /** The streak, what today earns and the balance: in the masthead, always shown. */
  figures: ReactNode;
  /** Today's meters: the band under the controls, always shown. */
  today: ReactNode;
  panels: Record<PanelId, ReactNode>;
  /** Each panel's heading. */
  titles: Record<PanelId, string>;
  notices?: GarageNotice[];
  /** A ship was just sent: the box is shown leaving, once. */
  leaving?: boolean;
  /** The project on the bench: its name is written on the box on the packing table. */
  boxName?: string | null;
}) {
  const mode = useGarageMode();
  const enter = useEnterPlace();
  const at = useSearchParams().get("at");
  const tour = useGarageTour();
  const touring = tour.object !== null;
  const asked = isPanel(at) ? at : null;
  // On the tour a panel the step isn't about stays shut, wherever the address points.
  const open = touring && asked !== tour.object ? null : asked;
  const held = useCallback((id: ObjectId) => touring && id !== tour.object && id !== "door", [touring, tour.object]);
  const [marked, setMarked] = useState<ObjectId | null>(null);
  const [failed, setFailed] = useState(false);
  const controls = useRef(new Map<ObjectId, HTMLElement>());
  const panel = useRef<HTMLElement>(null);
  const was = useRef<PanelId | null | undefined>(undefined);

  const show = useCallback((id: PanelId | null) => {
    // Next keeps the address and useSearchParams in step without asking the server for anything.
    window.history.pushState(null, "", address(id));
  }, []);
  const activate = useCallback(
    (id: ObjectId) => {
      if (held(id)) return;
      if (isPanel(id)) return show(id);
      // The door: out to the city, through the cover when there is one. The city pulls back from the building it is told was entered.
      window.sessionStorage.setItem(ENTERED_KEY, "hq");
      if (enter) enter("hq", { href: objectById(id).href });
      else window.location.assign(objectById(id).href!);
    },
    [enter, held, show],
  );
  const mark = useCallback((id: ObjectId | null) => setMarked(id && held(id) ? null : id), [held]);

  // The workbench step explains the panel part by part, so it opens the panel itself.
  useEffect(() => {
    if (tour.step === "bench" && asked !== "bench") show("bench");
    // The last step is about the door and the city beyond it: the room is left clear.
    if (tour.step === "explore" && asked) show(null);
  }, [tour.step, asked, show]);

  // Opening a panel moves focus into it; closing it gives focus back to the control that opened it.
  // The room shows what is being typed only for the panel that is open: the box for the packing table, the monitor for the workbench.
  useEffect(() => {
    setDraftPanel(open);
    return () => setDraftPanel("any");
  }, [open]);

  // The part of the workbench being explained is brought into view.
  useEffect(() => {
    if (tour.mark) panel.current?.querySelector(`[data-tour="${tour.mark}"]`)?.scrollIntoView?.({ block: "center" });
  }, [tour.mark, open]);

  // A panel the tour shut hands focus to nothing: its control doesn't respond, and the tour has the focus.
  useEffect(() => {
    if (open === was.current) return;
    if (open) panel.current?.focus();
    else if (was.current && !held(was.current)) controls.current.get(was.current)?.focus();
    was.current = open;
  }, [open, held]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) show(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, show]);

  // The notices in the address have been read by the server and are on screen: drop them from it.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (NOTICE_PARAMS.some((k) => url.searchParams.has(k))) window.history.replaceState(null, "", address(isPanel(url.searchParams.get("at")) ? (url.searchParams.get("at") as PanelId) : null, NOTICE_PARAMS));
  }, [notices]);

  const phone = (
    <div className="garage-phone" data-testid="garage-desktop-only">
      <h1>
        HQ is built for a <em>desktop</em>.
      </h1>
      <p>your garage needs a bigger screen. open fellows lite on a laptop or desktop to log your work and ship.</p>
      <p>
        <Link href="/dashboard" className="button">
          Back to the city
        </Link>
      </p>
    </div>
  );
  // A narrow window gets the message and nothing else. Until the browser has been checked, CSS decides which of the two shows.
  if (mode === "message") return <main className="garage" data-mode="message">{phone}</main>;

  const scene = (mode === "full" || mode === "still") && !failed;
  return (
    <main className="garage" data-mode={mode ?? "pending"} data-room={scene ? "on" : "off"} data-open={open ?? undefined} data-touring={tour.object ?? undefined} data-tour-part={tour.mark ?? undefined} data-testid="garage">
      {phone}
      <div className="garage-desk">
        <header className="garage-mast">
          <div className="garage-title">
            <h1 className="garage-name">{LITE_NAME}</h1>
            <p className="garage-line">
              the workshop. <em>your</em> company, one day at a time.
            </p>
          </div>
          {figures}
        </header>
        <nav className="garage-controls" aria-label="Garage" data-testid="garage-controls">
          {OBJECTS.map((o) => {
            const body = (
              <>
                <span className="garage-control-name">{o.label}</span>
                <span className="garage-control-opens">{o.id === "table" ? view.table : o.id === "fuse" && !view.power ? "no power: connect hackatime" : o.opens}</span>
              </>
            );
            const common = {
              className: `garage-control${marked === o.id ? " marked" : ""}${o.id === "fuse" && !view.power ? " warn" : ""}${tour.object === o.id || (tour.door && o.id === "door") ? " touring" : ""}`,
              "data-object": o.id,
              // Tab reaches the step's own control and the door during the tour, and nothing else in the room.
              "data-tour-stop": touring && !held(o.id) ? "" : undefined,
              onPointerEnter: () => mark(o.id),
              onPointerLeave: () => setMarked(null),
              onFocus: () => mark(o.id),
              onBlur: () => setMarked(null),
            };
            return o.href ? (
              <Link
                key={o.id}
                href={o.href}
                {...common}
                ref={(el) => void (el ? controls.current.set(o.id, el) : controls.current.delete(o.id))}
                onClick={(e) => {
                  // A click meant for a new tab stays an ordinary link.
                  if (!enter || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  activate(o.id);
                }}
              >
                {body}
              </Link>
            ) : (
              <button
                key={o.id}
                type="button"
                {...common}
                ref={(el) => void (el ? controls.current.set(o.id, el) : controls.current.delete(o.id))}
                aria-expanded={open === o.id}
                aria-current={open === o.id ? "true" : undefined}
                aria-controls="garage-panel"
                disabled={held(o.id)}
                onClick={() => show(open === o.id ? null : (o.id as PanelId))}
              >
                {body}
              </button>
            );
          })}
        </nav>
        <div className="garage-stage">
          <div className="garage-floor">
            {scene && (
              <SceneBoundary onError={() => setFailed(true)}>
                <div className="garage-room" aria-hidden="true">
                  <GarageScene view={view} marked={marked ?? tour.object ?? open ?? (tour.door ? "door" : null)} focus={open} still={mode === "still"} leaving={leaving} boxName={boxName} onMark={mark} onOpen={activate} />
                </div>
              </SceneBoundary>
            )}
            {notices.length > 0 && (
              <div className="garage-notices" data-testid="garage-notices">
                {notices.map((n) => (
                  <p key={n.text} className="notice" role={n.tone === "alert" ? "alert" : "status"}>
                    {n.text}
                  </p>
                ))}
              </div>
            )}
            <Tour />
            {/* Today's band lies along the foot of the room, so the room starts right under the controls. */}
            {today}
          </div>
          <section id="garage-panel" className="garage-panel" role="dialog" aria-labelledby="garage-panel-title" tabIndex={-1} ref={panel} hidden={!open} data-panel={open ?? undefined} data-tour-stop={touring ? "" : undefined} data-testid="garage-panel">
            <header className="garage-panel-head">
              <h2 id="garage-panel-title">{open ? titles[open] : ""}</h2>
              <button type="button" className="text-link" onClick={() => show(null)}>
                Close
              </button>
            </header>
            {/* Every panel stays mounted: hiding one keeps what was typed in it. */}
            {(Object.keys(panels) as PanelId[]).map((id) => (
              <div key={id} className="garage-panel-body stack" hidden={open !== id} data-testid={`panel-${id}`}>
                {panels[id]}
              </div>
            ))}
          </section>
        </div>
      </div>
    </main>
  );
}
