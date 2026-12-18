import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PANELS, type PanelId, type RoomView } from "@/lib/lite/garage/room";
import type { ShipFormView } from "@/lib/lite/ships";
import type { Day } from "@/lib/lite/time";
import { LapseForm } from "../LapseForm";
import { ProjectForm } from "../ProjectForm";
import { getDraft, setBoxDraft, setDraftPanel, setMonitorDraft, subscribeDraft } from "./draft";
import { Garage } from "./Garage";
import { PackingTable } from "./PackingTable";

// See openspec/changes/lite-journal-and-guided-tour/specs/lite-hq-garage/spec.md.

const address = vi.hoisted(() => ({ listeners: new Set<() => void>() }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/app/lite/actions", () => ({ saveLiteShipAction: vi.fn(), addLapseAction: vi.fn(), createProjectAction: vi.fn(), updateProjectAction: vi.fn(), tourSeenAction: vi.fn() }));
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (fn: () => void) => {
    address.listeners.add(fn);
    return () => void address.listeners.delete(fn);
  };
  return {
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search, () => "")),
    usePathname: () => "/hq",
    useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  };
});

const realPush = window.history.pushState.bind(window.history);
beforeEach(() => {
  window.history.replaceState(null, "", "/hq");
  vi.stubGlobal("innerWidth", 1440);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({})) as never);
  window.history.pushState = (...args: Parameters<typeof realPush>) => {
    realPush(...args);
    address.listeners.forEach((fn) => fn());
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.pushState = realPush;
  setBoxDraft(null);
  setMonitorDraft(null);
  setDraftPanel("any");
});

describe("the draft store", () => {
  it("starts with nothing for the room to show", () => {
    expect(getDraft()).toEqual({ box: null, monitor: null });
  });

  it("tells whoever is drawing when the box or the monitor changes, and not when nothing did", () => {
    const told = vi.fn();
    const stop = subscribeDraft(told);
    setMonitorDraft({ text: "hi", kind: null });
    expect(getDraft().monitor).toEqual({ text: "hi", kind: null });
    expect(told).toHaveBeenCalledTimes(1);
    setMonitorDraft({ text: "hi", kind: null });
    expect(told).toHaveBeenCalledTimes(1);
    setBoxDraft({ mode: "start", name: "synth", hackatimeProject: "" });
    expect(told).toHaveBeenCalledTimes(2);
    expect(getDraft()).toEqual({ box: { mode: "start", name: "synth", hackatimeProject: "" }, monitor: { text: "hi", kind: null } });
    stop();
    setBoxDraft(null);
    expect(told).toHaveBeenCalledTimes(2);
  });

  it("gives the same snapshot until something changes, so a reader isn't drawn again for nothing", () => {
    setBoxDraft({ mode: "start", name: "a", hackatimeProject: "" });
    expect(getDraft()).toBe(getDraft());
  });

  it("shows the box only while the packing table is open and the monitor only while the workbench is, and brings each back", () => {
    setBoxDraft({ mode: "start", name: "synth", hackatimeProject: "" });
    setMonitorDraft({ text: "today", kind: "business" });
    setDraftPanel("table");
    expect(getDraft()).toEqual({ box: { mode: "start", name: "synth", hackatimeProject: "" }, monitor: null });
    setDraftPanel("bench");
    expect(getDraft()).toEqual({ box: null, monitor: { text: "today", kind: "business" } });
    setDraftPanel("jar");
    expect(getDraft()).toEqual({ box: null, monitor: null });
    setDraftPanel(null);
    expect(getDraft()).toEqual({ box: null, monitor: null });
    // What was typed is still there when the panel is opened again.
    setDraftPanel("bench");
    expect(getDraft().monitor).toEqual({ text: "today", kind: "business" });
  });
});

describe("starting a project", () => {
  const form = () => render(<ProjectForm mode="create" hackatimeProjects={[{ name: "big-project", totalSeconds: 3600 }]} />);

  it("puts an open, unmarked box in the room, then writes the name and the Hackatime project on it as they are given", async () => {
    form();
    expect(getDraft().box).toEqual({ mode: "start", name: "", hackatimeProject: "" });
    await userEvent.type(screen.getByLabelText("Project name"), "pocket synth");
    expect(getDraft().box).toEqual({ mode: "start", name: "pocket synth", hackatimeProject: "" });
    await userEvent.click(screen.getByRole("checkbox", { name: /big-project/ }));
    expect(getDraft().box).toEqual({ mode: "start", name: "pocket synth", hackatimeProject: "big-project" });
  });

  it("leaves the box unmarked again when the name is deleted", async () => {
    form();
    const name = screen.getByLabelText("Project name");
    await userEvent.type(name, "synth");
    await userEvent.clear(name);
    expect(getDraft().box).toMatchObject({ name: "" });
  });

  it("takes the box back when the form goes away, and writes nothing while editing a project", () => {
    const made = form();
    made.unmount();
    expect(getDraft().box).toBeNull();
    render(<ProjectForm mode="edit" projectId="p1" name="Synth" description="a synth" hackatimeProject="big-project" />);
    expect(getDraft().box).toBeNull();
  });
});

const FORM: ShipFormView = {
  number: 1,
  status: "new",
  content: { codeUrl: "", playableUrl: "", description: "" },
  screenshotUrl: null,
  message: null,
  inReview: false,
  covers: { days: 2, seconds: 3 * 3600, coins: 3000, from: "2026-12-15" as Day, to: "2026-12-16" as Day },
};
const next = () => userEvent.click(screen.getByRole("button", { name: "Next" }));
const back = () => userEvent.click(screen.getByRole("button", { name: "Back" }));

describe("packing a ship", () => {
  it("changes the box stage by stage: a slip, the photo, the label, then sealed", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:chosen"), revokeObjectURL: vi.fn() }));
    render(<PackingTable projectId="p1" projectName="Synth" form={FORM} hackatimeConnected />);
    expect(getDraft().box).toEqual({ mode: "pack", name: "Synth", codeUrl: "", playableUrl: "", photoUrl: null, description: "", sealed: false });

    // The links: the slip says where the code and the playable version are, as they are typed.
    await userEvent.type(screen.getByLabelText("Code URL"), "https://github.com/me/synth");
    await userEvent.type(screen.getByLabelText("Playable URL"), "https://synth.example");
    expect(getDraft().box).toMatchObject({ codeUrl: "https://github.com/me/synth", playableUrl: "https://synth.example", photoUrl: null });

    // The photo: shown from the file itself, before anything is uploaded.
    await next();
    const file = new File([new Uint8Array(64)], "shot.png", { type: "image/png" });
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
    expect(getDraft().box).toMatchObject({ photoUrl: "blob:chosen", description: "", sealed: false });

    // The label: the description, as it is typed.
    await next();
    await userEvent.type(screen.getByLabelText("Description"), "eight keys");
    expect(getDraft().box).toMatchObject({ description: "eight keys", sealed: false });

    // The seal: closed and taped, label and photo still on it.
    await next();
    expect(getDraft().box).toMatchObject({ sealed: true, description: "eight keys", photoUrl: "blob:chosen" });

    // Going back undoes each stage's change in turn.
    await back();
    expect(getDraft().box).toMatchObject({ sealed: false, description: "eight keys" });
    await back();
    expect(getDraft().box).toMatchObject({ description: "", photoUrl: "blob:chosen" });
    await back();
    expect(getDraft().box).toMatchObject({ photoUrl: null, codeUrl: "https://github.com/me/synth" });
  });

  it("starts a later ship with the last one's photo and description already on the box", () => {
    const later: ShipFormView = { ...FORM, number: 2, content: { codeUrl: "https://github.com/me/synth", playableUrl: "https://synth.example", description: "a synth", screenshotKey: "shots/1.png" } as ShipFormView["content"], screenshotUrl: "/shots/1.png" };
    render(<PackingTable projectId="p1" projectName="Synth" form={later} hackatimeConnected />);
    expect(getDraft().box).toMatchObject({ mode: "pack", name: "Synth", photoUrl: "/shots/1.png", description: "a synth", sealed: false });
  });

  it("takes the box back when the table is cleared", () => {
    const table = render(<PackingTable projectId="p1" projectName="Synth" form={FORM} hackatimeConnected />);
    table.unmount();
    expect(getDraft().box).toBeNull();
  });
});

const VIEW: RoomView = { level: 3, power: true, glow: 3, items: [], trophies: 0, box: "none", table: "pack ship #1" };
const TITLES: Record<PanelId, string> = { bench: "Workbench", table: "Packing table", board: "Whiteboard", boxes: "Past ships", shelf: "Trophy shelf", jar: "Alt coin jar", calendar: "Calendar", fuse: "Fuse box" };
const control = (id: string) => document.querySelector<HTMLElement>(`.garage-control[data-object=${id}]`)!;

describe("in the garage", () => {
  const room = () => {
    const panels = Object.fromEntries(PANELS.map((id) => [id, <p key={id}>inside {id}</p>])) as Record<PanelId, React.ReactNode>;
    panels.bench = <LapseForm projectId="p1" />;
    panels.table = <ProjectForm mode="create" hackatimeProjects={[]} />;
    return render(<Garage view={VIEW} figures={null} today={<p>today</p>} panels={panels} titles={TITLES} />);
  };

  it("shows nothing of a form whose panel is shut, even though the form is there", () => {
    room();
    expect(getDraft()).toEqual({ box: null, monitor: null });
  });

  it("puts the journal on the monitor as it is typed, clears it when the workbench closes, and has it back when it opens again", async () => {
    room();
    fireEvent.click(control("bench"));
    expect(getDraft().monitor).toEqual({ text: "", kind: null });
    await userEvent.type(screen.getByLabelText("Journal entry"), "talked to three users today");
    expect(getDraft().monitor).toEqual({ text: "talked to three users today", kind: null });
    expect(getDraft().box).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(getDraft().monitor).toBeNull();
    // The text never left the field.
    fireEvent.click(control("bench"));
    expect(screen.getByLabelText("Journal entry")).toHaveValue("talked to three users today");
    expect(getDraft().monitor).toEqual({ text: "talked to three users today", kind: null });
  });

  it("puts the name on the box while the packing table is open, and clears it when another panel takes its place", async () => {
    room();
    fireEvent.click(control("table"));
    await userEvent.type(screen.getByLabelText("Project name"), "pocket synth");
    expect(getDraft().box).toMatchObject({ mode: "start", name: "pocket synth" });
    expect(getDraft().monitor).toBeNull();
    fireEvent.click(control("jar"));
    expect(getDraft().box).toBeNull();
  });

  it("stops keeping track when the garage goes away", () => {
    const made = room();
    made.unmount();
    setMonitorDraft({ text: "on its own", kind: null });
    expect(getDraft().monitor).toEqual({ text: "on its own", kind: null });
  });
});
