import { HackatimeNotice } from "@/components/HackatimeNotice";
import Link from "next/link";
import type { ProjectsState } from "@/components/apply/ProjectPicker";
import { deleteLapseAction, setActiveProjectAction, setHiddenAction } from "@/app/lite/actions";
import { Journal } from "@/components/lite/Journal";
import { LapseForm } from "@/components/lite/LapseForm";
import { LinkHackatimeForm, ProjectForm } from "@/components/lite/ProjectForm";
import { TodayProgress } from "@/components/lite/TodayProgress";
import { SHIP_APPLICANT_LABEL } from "@/lib/applications/shared";
import { formatHours, MAX_PICKED_PROJECTS } from "@/lib/hackatime-shared";
import { formatCoins, formatMultiplier } from "@/lib/lite/coins";
import { MAX_CONDITION, type Condition } from "@/lib/lite/garage/condition";
import { ITEMS, type Earned } from "@/lib/lite/garage/items";
import { START_PROJECT } from "@/lib/lite/garage/room";
import type { LapseView, SyncResult } from "@/lib/lite/log";
import { MAX_PROJECTS, type ProjectView } from "@/lib/lite/projects";
import type { Payout, ShelvedShip } from "@/lib/lite/ships";
import type { DayPrice } from "@/lib/lite/state";
import type { Streak, DayTotals } from "@/lib/lite/streak";
import type { Day } from "@/lib/lite/time";

// What each object in the garage opens. Plain server-rendered HTML: the room is only how you get
// here. See openspec/changes/lite-hq-garage/specs/lite-hq-garage/spec.md.

const date = (d: Date | null, timeZone: string) => d?.toLocaleDateString("en-US", { dateStyle: "medium", timeZone }) ?? "—";

/** The workbench with no project: it sends the participant to the packing table, where one is started. */
export function StartProject({ what }: { what: string }) {
  return (
    <div className="stack" data-testid="garage-no-project">
      <p>{what}</p>
      <div>
        <Link href={START_PROJECT} className="button">
          Start a project
        </Link>
      </div>
    </div>
  );
}

const CONNECT = `/auth/hackatime/start?next=${encodeURIComponent(START_PROJECT)}`;

/** Back from packing or starting to the packing table's list of projects. */
export const TABLE = "/hq?at=table";
/** The packing table with one project's next ship on it. */
export const packHref = (projectId: string) => `/hq?at=table&project=${projectId}&pack=1`;

export function BackToTable() {
  return (
    <p className="small">
      <Link href={TABLE} className="text-link">
        ← all your projects
      </Link>
    </p>
  );
}

export type TableProject = ProjectView & { pending: number; ship: string };

/**
 * The packing table as it opens: every project with where its next ship stands, each one a step
 * from being packed, or a new project started instead.
 */
export function TablePanel({ projects, activeId, canStart }: { projects: TableProject[]; activeId: string | null; canStart: boolean }) {
  return (
    <div className="stack" data-testid="table-choose">
      <h3>Ship a project</h3>
      <ul className="records" data-testid="table-projects">
        {projects.map((p) => (
          <li key={p.id} className="record board-row" data-active={p.id === activeId || undefined}>
            <span>
              <strong>{p.name}</strong>
              <span className="small muted"> · {p.hackatimeProject}{p.id === activeId ? " · on the bench" : ""}</span>
            </span>
            <span className="small">
              {p.ship} · {formatCoins(p.pending)} alt coins pending
            </span>
            <Link href={packHref(p.id)} className="button">
              Ship {p.name}
            </Link>
          </li>
        ))}
      </ul>
      {canStart && (
        <>
          <p className="table-or" aria-hidden="true">
            or
          </p>
          <div>
            <Link href={START_PROJECT} className="button quiet">
              Start a new project
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The packing table before there is anything to pack: connect Hackatime, then name the project and
 * pick the Hackatime project it is built in. `others` is set when there are projects to go back to.
 */
export function StartPanel({ projects, others }: { projects: ProjectsState; others: boolean }) {
  return (
    <div className="stack" data-testid="garage-start">
      {others && <BackToTable />}
      <h3>Start a project</h3>
      {projects.status === "not_connected" && (
        <div className="stack" data-testid="start-connect">
          <p>first, connect hackatime so you can pick the project you&apos;re building in.</p>
          <div>
            <a href={CONNECT} className="button">
              Connect Hackatime
            </a>
          </div>
          <HackatimeNotice />
        </div>
      )}
      {projects.status === "error" && (
        <div className="stack">
          <p className="notice" role="alert">
            {projects.message}
          </p>
          <div>
            <a href={CONNECT} className="button">
              Reconnect Hackatime
            </a>
          </div>
          <HackatimeNotice />
        </div>
      )}
      {projects.status === "ok" &&
        (projects.projects.length === 0 ? (
          <p className="notice" role="status">
            you don&apos;t have a hackatime project with any time on it yet. code for a few minutes with hackatime running, then come back.
          </p>
        ) : (
          <>
            <p className="small muted">once it exists, your days are logged at the workbench and this table is where you pack and send each ship.</p>
            <ProjectForm mode="create" hackatimeProjects={projects.projects} />
          </>
        ))}
    </div>
  );
}

/** The workbench: today on the active project, the journal, and every day and entry so far. */
export function BenchPanel({ project, today, days, entries }: { project: ProjectView; today: Day; days: DayPrice[]; entries: LapseView[] }) {
  const now = days.find((d) => d.day === today);
  return (
    <>
      <p className="small muted">
        {project.name} · hackatime: {project.hackatimeProject}
      </p>
      <p data-testid="bench-today" data-tour="time">
        today on {project.name}: {formatHours(now?.technicalSeconds ?? 0)} technical, {formatHours(now?.businessSeconds ?? 0)} business.
      </p>
      <section className="stack" aria-labelledby="log-heading">
        <h3 id="log-heading">Today&apos;s journal</h3>
        <LapseForm projectId={project.id} />
      </section>
      <section className="stack" aria-labelledby="days-heading">
        <h3 id="days-heading">Days</h3>
        {days.length === 0 ? (
          <p className="muted">nothing logged yet. code with hackatime running, or record with lapse, and your days show up here.</p>
        ) : (
          <div className="table-scroll">
            <table className="table" data-testid="lite-days">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Total</th>
                  <th>Technical</th>
                  <th>Business</th>
                  <th>Multiplier</th>
                  <th>Alt coins</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day}>
                    <td>
                      {d.day}
                      {d.day === today && " (today)"}
                    </td>
                    <td>{formatHours(d.seconds)}</td>
                    <td>{formatHours(d.technicalSeconds)}</td>
                    <td>{formatHours(d.businessSeconds)}</td>
                    <td>{formatMultiplier(d.multiplier)}</td>
                    <td>{formatCoins(d.coins)}</td>
                    <td>{d.paid ? "Paid" : d.shipId ? "In review" : "Pending"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {entries.length > 0 && (
          <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }} data-testid="lite-entries">
            {entries.map((e) => (
              <li key={e.id} className="stack-sm" data-testid="lite-entry">
                <p className={e.struck ? "small lite-struck" : "small"} style={{ margin: 0 }}>
                  {e.day} · <span data-testid="lite-entry-kind">{e.kind}</span>
                  {e.kindByReviewer && " (set by the reviewer)"}
                  {e.minutes !== null && ` · ${e.minutes} min`}
                  {e.url && (
                    <>
                      {" · "}
                      <a href={e.url} target="_blank" rel="noopener noreferrer" className="text-link">
                        recording
                      </a>
                      {e.minutes === null && ` · ${e.seconds > 0 ? formatHours(e.seconds) : "no time read from it yet"}`}
                    </>
                  )}
                  {e.struck && " · not counted by the reviewer"}
                </p>
                <Journal text={e.journal} className="lite-journal small" />
                {!e.shipId && (
                  <form action={deleteLapseAction}>
                    <input type="hidden" name="projectId" value={project.id} />
                    <input type="hidden" name="entryId" value={e.id} />
                    <button type="submit" className="text-link small">
                      Delete entry
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export type BoardProject = ProjectView & { pending: number; hasApproved: boolean };

/** The whiteboard with linking another Hackatime project to one project open. */
export const linkHref = (projectId: string) => `/hq?at=board&project=${projectId}&link=1`;

/**
 * The whiteboard: every project, which one the garage shows, and the active one's details.
 * `linking` is set when another Hackatime project is being linked to the active one: the
 * participant's Hackatime projects, read for this.
 */
export function BoardPanel({ projects, activeId, linking = null }: { projects: BoardProject[]; activeId: string | null; linking?: ProjectsState | null }) {
  const active = projects.find((p) => p.id === activeId) ?? null;
  // Nothing already linked to any of their projects can be linked again.
  const taken = new Set(projects.flatMap((p) => p.hackatimeProjects));
  const room = active ? MAX_PICKED_PROJECTS - active.hackatimeProjects.length : 0;
  const choices = linking?.status === "ok" ? linking.projects.filter((p) => !taken.has(p.name)) : [];
  return (
    <>
      {projects.length === 0 ? (
        <p className="muted">you don&apos;t have a project yet.</p>
      ) : (
        <ul className="records" data-testid="lite-projects">
          {projects.map((p) => (
            <li key={p.id} className="record board-row" data-active={p.id === activeId || undefined}>
              <span>
                <strong>{p.name}</strong>
                {p.id === activeId && <span className="small muted"> · on the bench</span>}
              </span>
              <span className="small" data-testid="lite-pending">
                {formatCoins(p.pending)} alt coins pending (not paid yet)
              </span>
              {p.id !== activeId && (
                <form action={setActiveProjectAction}>
                  <input type="hidden" name="projectId" value={p.id} />
                  <button type="submit" className="text-link small">
                    Work on {p.name}
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="small muted">pending alt coins are paid into your balance when a ship that covers those days is approved.</p>
      {projects.length < MAX_PROJECTS && (
        <div>
          <Link href={START_PROJECT} className="button">
            New project
          </Link>
        </div>
      )}
      {active && (
        <>
          <section className="stack" aria-labelledby="visibility-heading">
            <h3 id="visibility-heading">Public page</h3>
            <p className="small" data-testid="lite-visibility">
              {active.hidden
                ? "hidden. nobody else can see this project."
                : active.hasApproved
                  ? "public. anyone can see your approved ships and the journal entries they paid."
                  : "public once your first ship is approved. nothing is shown before then."}
            </p>
            <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
              <form action={setHiddenAction}>
                <input type="hidden" name="projectId" value={active.id} />
                <input type="hidden" name="hidden" value={active.hidden ? "0" : "1"} />
                <button type="submit" className="button quiet">
                  {active.hidden ? "Show this project" : "Hide this project"}
                </button>
              </form>
              {!active.hidden && active.hasApproved && (
                <Link href={`/p/${active.slug}`} className="text-link">
                  View public page
                </Link>
              )}
            </div>
          </section>
          <section className="stack" aria-labelledby="details-heading">
            <h3 id="details-heading">Project details</h3>
            <ProjectForm
              key={active.id}
              mode="edit"
              projectId={active.id}
              name={active.name}
              description={active.description}
              hackatimeProject={active.hackatimeProject}
              linkHref={room > 0 && !linking ? linkHref(active.id) : undefined}
            />
          </section>
          {linking && (
            <section className="stack" aria-labelledby="link-heading" data-testid="link-section">
              <h3 id="link-heading">Link another Hackatime project</h3>
              {linking.status === "not_connected" && (
                <div className="stack">
                  <p>connect hackatime so you can pick the project to link.</p>
                  <div>
                    <a href={`/auth/hackatime/start?next=${encodeURIComponent(linkHref(active.id))}`} className="button">
                      Connect Hackatime
                    </a>
                  </div>
                  <HackatimeNotice />
                </div>
              )}
              {linking.status === "error" && (
                <p className="notice" role="alert">
                  {linking.message}
                </p>
              )}
              {linking.status === "ok" &&
                (room <= 0 ? (
                  <p className="notice" role="status">
                    {active.name} is already linked to {MAX_PICKED_PROJECTS} hackatime projects, which is the most a project can have.
                  </p>
                ) : choices.length === 0 ? (
                  <p className="notice" role="status">
                    every hackatime project you have time on is already linked to one of your projects.
                  </p>
                ) : (
                  <LinkHackatimeForm key={active.id} projectId={active.id} choices={choices} room={room} />
                ))}
            </section>
          )}
        </>
      )}
    </>
  );
}

/** The boxes: every ship that was ever sent, and what the reviewer said. Never the internal justification. */
export function BoxesPanel({ ships, names, timezone }: { ships: ShelvedShip[]; names: Map<string, string>; timezone: string }) {
  if (ships.length === 0) return <p className="muted">nothing has been sent yet. your ships land here once they leave the packing table.</p>;
  return (
    <ul className="records" data-testid="lite-ship-history">
      {ships.map((s) => (
        <li key={s.id} className="record">
          <p className="record-head">
            <span>
              {names.get(s.projectId)} #{s.number}
            </span>
            <span className="record-state" data-testid="lite-ship-status">
              {SHIP_APPLICANT_LABEL[s.status]}
            </span>
          </p>
          <dl className="record-facts">
            <div>
              <dt>Sent</dt>
              <dd>{date(s.submittedAt, timezone)}</dd>
            </div>
            <div>
              <dt>Days</dt>
              <dd>{s.days || "—"}</dd>
            </div>
            <div>
              <dt>Alt coins</dt>
              <dd data-testid="lite-ship-coins">
                {s.status === "approved" ? `${formatCoins(s.coins - s.businessPending)} paid` : s.status === "submitted" ? `${formatCoins(s.coins)} if approved` : "—"}
                {s.businessPending > 0 && ` · ${formatCoins(s.businessPending)} for business time still being reviewed`}
              </dd>
            </div>
            {s.status === "approved" && s.claimedTechnicalSeconds !== null && s.approvedTechnicalSeconds !== null && s.approvedTechnicalSeconds < s.claimedTechnicalSeconds && (
              <div>
                <dt>Hours approved</dt>
                <dd data-testid="lite-ship-approved-hours">
                  {formatHours(s.approvedTechnicalSeconds)} of {formatHours(s.claimedTechnicalSeconds)}
                </dd>
              </div>
            )}
            <div>
              <dt>From the reviewer</dt>
              <dd style={{ whiteSpace: "pre-wrap" }}>{s.message ?? "—"}</dd>
            </div>
          </dl>
        </li>
      ))}
    </ul>
  );
}

/** The trophy shelf: approved ships, and what shipped hours have added to the room. */
export function ShelfPanel({ ships, names, earned, timezone }: { ships: ShelvedShip[]; names: Map<string, string>; earned: Earned; timezone: string }) {
  const approved = ships.filter((s) => s.status === "approved");
  return (
    <>
      <p data-testid="shelf-hours">
        {formatHours(earned.shippedSeconds)} shipped in {earned.trophies} approved ship{earned.trophies === 1 ? "" : "s"}.{" "}
        {earned.next ? `${formatHours(earned.next.secondsLeft)} more brings ${earned.next.item.label}.` : "there is nothing left to earn for the room."}
      </p>
      {earned.next && (
        <div className="meter-row" data-testid="shelf-next">
          <p>
            <span className="meter-label">next: {earned.next.item.label}</span>
            <span>
              {Math.floor(earned.shippedSeconds / 3600)} / {earned.next.item.hours} hours
            </span>
          </p>
          <div className="lite-meter" role="progressbar" aria-label={`Hours towards ${earned.next.item.label}`} aria-valuemin={0} aria-valuemax={earned.next.item.hours} aria-valuenow={Math.floor(earned.shippedSeconds / 3600)}>
            <span style={{ width: `${Math.min(100, (earned.shippedSeconds / (earned.next.item.hours * 3600)) * 100)}%` }} />
          </div>
        </div>
      )}
      <section className="stack" aria-labelledby="shelf-heading">
        <h3 id="shelf-heading">The shelf</h3>
        <ul className="shelf-items" data-testid="shelf-items">
          {ITEMS.map((i) => (
            <li key={i.id} data-earned={earned.items.includes(i.id) || undefined}>
              <span>{i.label}</span>
              <span className="small">
                at {i.hours} hours · <span className="caps">{earned.items.includes(i.id) ? "yours" : "locked"}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="small muted">these are yours for good. a broken streak dims the room but never takes them away.</p>
      </section>
      <section className="stack" aria-labelledby="trophies-heading">
        <h3 id="trophies-heading">Approved ships</h3>
        {approved.length === 0 ? (
          <p className="muted">no trophies yet. each approved ship puts one on the shelf.</p>
        ) : (
          <ul className="records" data-testid="shelf-trophies">
            {approved.map((s) => (
              <li key={s.id} className="record record-plain">
                <p className="record-title">
                  {names.get(s.projectId)} #{s.number}
                </p>
                <p className="small muted">
                  {date(s.submittedAt, timezone)} · {formatHours(s.seconds)} · {formatCoins(s.coins - s.businessPending)} alt coins
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** The coin jar: what can be spent, what is waiting on a review, and every payout. */
export function JarPanel({ balance, pending, payouts, names, timezone }: { balance: number; pending: number; payouts: Payout[]; names: Map<string, string>; timezone: string }) {
  return (
    <>
      <dl className="jar-figures">
        <div>
          <dt>Balance</dt>
          <dd data-testid="jar-balance">{formatCoins(balance)}</dd>
        </div>
        <div>
          <dt>Pending</dt>
          <dd data-testid="jar-pending">{formatCoins(pending)}</dd>
        </div>
      </dl>
      <p className="small muted">pending alt coins aren&apos;t paid yet. they reach your balance when a ship that covers those days is approved.</p>
      <div>
        <Link href="/shop" className="button">
          Spend in the shop
        </Link>
      </div>
      <section className="stack" aria-labelledby="payouts-heading">
        <h3 id="payouts-heading">Payouts</h3>
        {payouts.length === 0 ? (
          <p className="muted">nothing paid yet. once a ship is approved, its alt coins land here and can be spent in the shop.</p>
        ) : (
          <div className="table-scroll">
            <table className="table" data-testid="lite-payouts">
              <thead>
                <tr>
                  <th>Ship</th>
                  <th>Paid</th>
                  <th>Days</th>
                  <th>Alt coins</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((p) => (
                  <tr key={`${p.shipId}-${p.part}`}>
                    <td>
                      {names.get(p.projectId)} #{p.number}
                      {p.part === "business" && " (business time)"}
                    </td>
                    <td>{p.paidAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: timezone })}</td>
                    <td>{p.days}</td>
                    <td>{formatCoins(p.coins)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

const ROOM_WORDS = ["dark, with one bare bulb", "one steady bulb", "the monitor is awake", "the strip lights are on, one flickering", "lit and swept", "the radio and the sign are on", "the plants are back", "everything is running"];

/** The calendar: the streak, the room's condition, and what tomorrow brings. */
export function CalendarPanel({ condition, streak, totals, timezone }: { condition: Condition; streak: Streak; totals: DayTotals; timezone: string }) {
  const { level, todayProductive, ifProductive, ifMissed } = condition;
  return (
    <>
      <div className="stack-sm">
        <p className="meter-label">The room</p>
        <div className="room-steps" aria-hidden="true">
          {Array.from({ length: MAX_CONDITION }, (_, i) => (
            <span key={i} data-on={i < level || undefined} />
          ))}
        </div>
      </div>
      <p data-testid="garage-condition">
        the room is at {level} of {MAX_CONDITION}: {ROOM_WORDS[level]}.
      </p>
      <p data-testid="garage-tomorrow">
        {todayProductive
          ? level === MAX_CONDITION
            ? "today counted. the room can't get any better than this."
            : "today counted, and the room is a step better for it."
          : `a productive day today brings it to ${ifProductive}. a missed day brings it to ${ifMissed}.`}
      </p>
      <p className="small muted">every productive day makes the room one step better and every missed day one step worse. what your shipped hours added is never taken away.</p>
      <section className="stack" aria-labelledby="streak-heading">
        <h3 id="streak-heading">
          {streak.current}-day streak
        </h3>
        <TodayProgress streak={streak.current} todayProductive={streak.todayProductive} todayMultiplier={streak.todayMultiplier} totals={totals} />
        <p className="small muted">days are counted in {timezone}. a missed day sets the multiplier back to 1.00x.</p>
      </section>
    </>
  );
}

/** The fuse box: the Hackatime connection that powers the room. */
export function FusePanel({ connected, sync, lastRead }: { connected: boolean; sync: SyncResult; lastRead: string | null }) {
  return (
    <>
      {connected ? (
        <p data-testid="fuse-status">hackatime is connected. your coding time is read each time you open HQ.</p>
      ) : (
        <div className="stack" data-testid="lite-connect">
          <p data-testid="fuse-status">hackatime isn&apos;t connected, so the garage has no power and your coding time isn&apos;t being counted.</p>
          <div>
            <a href={`/auth/hackatime/start?next=${encodeURIComponent("/hq?at=fuse")}`} className="button">
              Connect Hackatime
            </a>
          </div>
          <HackatimeNotice />
        </div>
      )}
      {!sync.ok && sync.reason === "unavailable" && (
        <p className="notice" role="alert">
          {sync.message}.
        </p>
      )}
      <p className="small muted">{lastRead ? `last read ${lastRead}.` : "nothing has been read yet."}</p>
      <form action="/auth/signout" method="post">
        <button className="text-link" type="submit">
          Sign out
        </button>
      </form>
    </>
  );
}
