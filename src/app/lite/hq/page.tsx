import { Garage, type GarageNotice } from "@/components/lite/garage/Garage";
import { GarageFigures, GarageToday } from "@/components/lite/garage/GarageStrip";
import { PackingTable } from "@/components/lite/garage/PackingTable";
import { BackToTable, BenchPanel, BoardPanel, BoxesPanel, CalendarPanel, FusePanel, JarPanel, ShelfPanel, StartPanel, StartProject, TablePanel } from "@/components/lite/garage/panels";
import { TourProvider } from "@/components/lite/Tour";
import { db } from "@/db";
import { readHackatimeToken } from "@/lib/hackatime";
import { projectsStateFor } from "@/lib/hackatime-projects";
import { roomCondition } from "@/lib/lite/garage/condition";
import { earned } from "@/lib/lite/garage/items";
import { isPanel, roomView, type PanelId } from "@/lib/lite/garage/room";
import { requireLiteParticipant } from "@/lib/lite/guards";
import { lapseView, syncHackatime } from "@/lib/lite/log";
import { activeProject, MAX_PROJECTS, projectView } from "@/lib/lite/projects";
import { coverable, participantShips, payoutHistory, projectShips, type ShelvedShip } from "@/lib/lite/ships";
import type { LiteState } from "@/lib/lite/state";
import { loadState } from "@/lib/lite/state";

export const metadata = { title: "Your garage — Hack Club Fellows Lite" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const TITLES: Record<PanelId, string> = {
  bench: "Workbench",
  table: "Packing table",
  board: "Whiteboard",
  boxes: "Past ships",
  shelf: "Trophy shelf",
  jar: "Alt coin jar",
  calendar: "Calendar",
  fuse: "Fuse box",
};

/** What to say once after an action, by the word it left in the address. */
const SAID: Record<string, Record<string, string>> = {
  created: { "1": "your project is ready. it's on the workbench." },
  linked: { "1": "hackatime project linked. its time counts from now on." },
  saved: { "1": "saved." },
  lapse: { added: "added to today.", deleted: "entry deleted.", locked: "that entry is in a sent ship, so it can't be deleted." },
  visibility: { hidden: "your project is hidden. its public page is gone.", public: "your project is public again." },
};

/** Where one project's next ship stands, in a line for the packing table's list. */
function shipLine(state: LiteState, ships: ShelvedShip[], projectId: string): string {
  const mine = ships.filter((s) => s.projectId === projectId);
  const back = mine.find((s) => s.status === "needs_changes");
  if (back) return `ship #${back.number} needs changes`;
  const waiting = mine.find((s) => s.status === "submitted");
  if (waiting) return `ship #${waiting.number} is with the reviewer`;
  const days = coverable(state, projectId).filter((d) => d.seconds > 0).length;
  return days ? `${days} day${days === 1 ? "" : "s"} ready to ship` : "nothing to ship yet";
}

/**
 * HQ: the participant's garage. Everything they do to earn coins is here, behind an object in the
 * room: today's log, starting a project and shipping it, their projects, past ships, coins and the Hackatime connection.
 * Hackatime is read once, here; opening and closing panels asks for nothing more.
 * See openspec/changes/lite-hq-garage/design.md.
 */
export default async function HqPage({ searchParams }: Props) {
  const q = await searchParams;
  const one = (key: string) => (typeof q[key] === "string" ? (q[key] as string) : undefined);
  // A signed-out visitor comes back to the panel and project they asked for.
  const back = new URLSearchParams();
  if (isPanel(one("at"))) back.set("at", one("at")!);
  if (one("project")) back.set("project", one("project")!);
  for (const key of ["start", "pack", "link"]) if (one(key) === "1") back.set(key, "1");
  const { user, participant } = await requireLiteParticipant(back.size ? `/hq?${back}` : "/hq");

  const token = await readHackatimeToken(user.id);
  const sync = await syncHackatime(user, token);
  const state = await loadState(db(), participant);
  const tz = participant.timezone;
  const active = activeProject(state, one("project"));
  const project = active ? projectView(active) : null;
  const ships = await participantShips(db(), state);
  const form = active ? (await projectShips(db(), state, active.id)).form : null;
  const payouts = await payoutHistory(db(), state);
  // The packing table opens on the list of projects. It starts one when there is none or when that was asked for
  // (only then are the Hackatime projects listed), and packs one project's ship when that was picked from the list.
  const starting = !active || (one("start") === "1" && state.projects.length < MAX_PROJECTS);
  const start = starting ? await projectsStateFor(user.id, undefined, { all: true }) : null;
  // The same list, read when another Hackatime project is being linked to the project on the whiteboard.
  const linking = active && one("at") === "board" && one("link") === "1" ? await projectsStateFor(user.id, undefined, { all: true }) : null;

  const projects = state.projects.map(projectView);
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const waiting = active ? (ships.find((s) => s.projectId === active.id && s.status === "submitted")?.number ?? null) : null;
  const condition = roomCondition(state.streak.byDay, state.today);
  const earn = earned(state.ledger);
  const view = roomView({ condition, hackatimeConnected: token !== null, earned: earn, ship: form && { number: form.number, status: form.status, inReview: waiting } });

  const lastReadAt = state.projects.map((p) => state.lastSyncedAt(p.id)).reduce<Date | null>((a, b) => (!a || (b && b > a) ? b : a), null);
  const lastRead = lastReadAt?.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: tz }) ?? null;

  const notices: GarageNotice[] = [];
  for (const [key, said] of Object.entries(SAID)) {
    const text = said[one(key) ?? ""];
    if (text) notices.push({ text });
  }
  if (one("ship") === "saved" && form) notices.push({ text: `ship #${form.number} is kept as a draft on the packing table.` });
  if (one("ship") === "submitted") notices.push({ text: waiting ? `ship #${waiting} is with the reviewer.` : "your ship is with the reviewer." });
  if (Number(one("linked")) > 1) notices.push({ text: `${Number(one("linked"))} hackatime projects linked. their time counts from now on.` });
  if (one("active") && project) notices.push({ text: `${project.name} is on the workbench now.` });
  if (one("hackatime") === "denied") notices.push({ text: "hackatime wasn't connected. connect it so your coding time counts.", tone: "alert" });
  if (one("hackatime") === "failed") notices.push({ text: "connecting hackatime didn't work. try again.", tone: "alert" });
  if (!sync.ok && sync.reason === "unavailable") notices.push({ text: `${sync.message}.${lastRead ? ` last read ${lastRead}.` : ""}`, tone: "alert" });

  const days = project ? state.daysOf(project.id).reverse() : [];
  const entries = project ? state.lapse.filter((e) => e.projectId === project.id).map((e) => lapseView(e, state.carried.get(e.id) ?? 0)).reverse() : [];
  const approvedIn = new Set(ships.filter((s) => s.status === "approved").map((s) => s.projectId));
  const pending = projects.reduce((sum, p) => sum + state.pendingOf(p.id), 0);

  return (
    <TourProvider where="hq" facts={{ hackatimeConnected: token !== null, hasProject: state.projects.length > 0 }} seen={participant.tourSeenAt !== null}>
      <Garage
        view={view}
        titles={TITLES}
        notices={notices}
        leaving={one("ship") === "submitted"}
        boxName={project?.name ?? null}
        figures={<GarageFigures streak={state.streak.current} todayMultiplier={state.streak.todayMultiplier} balance={state.balance} />}
        today={<GarageToday todayProductive={state.streak.todayProductive} totals={state.todayTotals} lastRead={lastRead} />}
        panels={{
          bench: project ? <BenchPanel project={project} today={state.today} days={days} entries={entries} /> : <StartProject what="there's nothing on the workbench yet. start a project at the packing table and your days are logged here." />,
          table:
            start ? (
              <StartPanel projects={start} others={projects.length > 0} />
            ) : project && form && one("pack") === "1" ? (
              <>
                <BackToTable />
                <p className="small muted">packing {project.name}</p>
                <PackingTable key={`${project.id}:${form.status}:${form.number}`} projectId={project.id} projectName={project.name} form={form} hackatimeConnected={token !== null} />
              </>
            ) : (
              <TablePanel projects={projects.map((p) => ({ ...p, pending: state.pendingOf(p.id), ship: shipLine(state, ships, p.id) }))} activeId={project?.id ?? null} canStart={projects.length < MAX_PROJECTS} />
            ),
          board: <BoardPanel projects={projects.map((p) => ({ ...p, pending: state.pendingOf(p.id), hasApproved: approvedIn.has(p.id) }))} activeId={project?.id ?? null} linking={linking} />,
          boxes: <BoxesPanel ships={ships} names={names} timezone={tz} />,
          shelf: <ShelfPanel ships={ships} names={names} earned={earn} timezone={tz} />,
          jar: <JarPanel balance={state.balance} pending={pending} payouts={payouts} names={names} timezone={tz} />,
          calendar: <CalendarPanel condition={condition} streak={state.streak} totals={state.todayTotals} timezone={tz} />,
          fuse: <FusePanel connected={token !== null} sync={sync} lastRead={lastRead} />,
        }}
      />
    </TourProvider>
  );
}
