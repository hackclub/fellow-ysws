import Link from "next/link";
import { notFound } from "next/navigation";
import { LapseForm } from "@/components/lite/LapseForm";
import { LiteShipForm } from "@/components/lite/LiteShipForm";
import { ProjectForm } from "@/components/lite/ProjectForm";
import { db } from "@/db";
import { SHIP_APPLICANT_LABEL } from "@/lib/applications/shared";
import { readHackatimeToken } from "@/lib/hackatime";
import { formatHours } from "@/lib/hackatime-shared";
import { deleteLapseAction, setHiddenAction } from "@/app/lite/actions";
import { formatCoins, formatMultiplier } from "@/lib/lite/coins";
import { requireLiteParticipant } from "@/lib/lite/guards";
import { lapseView, syncHackatime } from "@/lib/lite/log";
import { ownedProject, projectView } from "@/lib/lite/projects";
import { projectShips } from "@/lib/lite/ships";
import { loadState } from "@/lib/lite/state";

export const metadata = { title: "Project — Hack Club Fellows Lite" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const NOTICES: Record<string, Record<string, string>> = {
  created: { "1": "your project is ready. log today's work below." },
  saved: { "1": "saved." },
  lapse: { added: "added to today.", deleted: "entry deleted.", locked: "that entry is in a submitted ship, so it can't be deleted." },
  ship: { saved: "your ship draft is saved.", submitted: "your ship is submitted. we'll review it." },
  visibility: { hidden: "your project is hidden. its public page is gone.", public: "your project is public again." },
};

export default async function ProjectPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { user, participant } = await requireLiteParticipant(`/projects/${id}`);
  const row = await ownedProject(user.id, id);
  if (!row) notFound();
  const q = await searchParams;
  const token = await readHackatimeToken(user.id);
  const sync = await syncHackatime(user, token);
  const state = await loadState(db(), participant);
  const project = projectView(row);
  const { form, history } = await projectShips(db(), state, id);
  const days = state.daysOf(id).reverse();
  const entries = state.lapse.filter((e) => e.projectId === id).map(lapseView).reverse();
  const hasApproved = history.some((s) => s.status === "approved");
  const notices = Object.entries(NOTICES).flatMap(([key, map]) => (typeof q[key] === "string" && map[q[key]] ? [map[q[key]]] : []));

  return (
    <main className="container page">
      <Link href="/dashboard" className="text-link small">
        ← Dashboard
      </Link>
      <div className="stack-sm">
        <h1>{project.name}</h1>
        <p className="small muted">
          hackatime project: {project.hackatimeProject} · {formatCoins(state.pendingOf(id))} coins pending
        </p>
      </div>
      {notices.map((n) => (
        <p key={n} className="notice" role="status">
          {n}
        </p>
      ))}
      {!sync.ok && sync.reason !== "not_joined" && (
        <p className="notice" role={sync.reason === "unavailable" ? "alert" : "status"}>
          {sync.reason === "not_connected" ? (
            <>
              your coding time is read from hackatime when you visit.{" "}
              <a href={`/auth/hackatime/start?next=${encodeURIComponent(`/projects/${id}`)}`} className="text-link">
                Connect Hackatime
              </a>
            </>
          ) : (
            sync.message
          )}
        </p>
      )}

      <section className="stack" aria-labelledby="visibility">
        <h2 id="visibility">Public page</h2>
        <p className="small" data-testid="lite-visibility">
          {project.hidden
            ? "hidden. nobody else can see this project."
            : hasApproved
              ? "public. anyone can see your approved ships and the journal entries they paid."
              : "public once your first ship is approved. nothing is shown before then."}
        </p>
        <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
          <form action={setHiddenAction}>
            <input type="hidden" name="projectId" value={id} />
            <input type="hidden" name="hidden" value={project.hidden ? "0" : "1"} />
            <button type="submit" className="button quiet">
              {project.hidden ? "Show this project" : "Hide this project"}
            </button>
          </form>
          {!project.hidden && hasApproved && (
            <Link href={`/p/${project.slug}`} className="text-link">
              View public page
            </Link>
          )}
        </div>
      </section>

      <section className="stack" aria-labelledby="log-heading" id="log">
        <h2 id="log-heading">Log business work</h2>
        <LapseForm projectId={id} />
      </section>

      <section className="stack" aria-labelledby="days">
        <h2 id="days">Days</h2>
        {days.length === 0 ? (
          <p className="muted">nothing logged yet. code with hackatime running, or add a lapse entry above.</p>
        ) : (
          <div className="table-scroll">
            <table className="table" data-testid="lite-days">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Hackatime</th>
                  <th>Lapse</th>
                  <th>Multiplier</th>
                  <th>Coins</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day}>
                    <td>
                      {d.day}
                      {d.day === state.today && " (today)"}
                    </td>
                    <td>{formatHours(d.hackatimeSeconds)}</td>
                    <td>{formatHours(d.lapseSeconds)}</td>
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
              <li key={e.id} className="stack-sm">
                <p className={e.struck ? "small lite-struck" : "small"} style={{ margin: 0 }}>
                  {e.day} · {e.minutes} min ·{" "}
                  <a href={e.url} target="_blank" rel="noopener noreferrer" className="text-link">
                    recording
                  </a>
                  {e.struck && " · not counted by the reviewer"}
                </p>
                <p className="lite-journal small">{e.journal}</p>
                {!e.shipId && (
                  <form action={deleteLapseAction}>
                    <input type="hidden" name="projectId" value={id} />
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

      <section className="stack" aria-labelledby="ship-heading" id="ship">
        <h2 id="ship-heading">Ship it</h2>
        <LiteShipForm key={`${form.status}:${form.number}`} projectId={id} form={form} hackatimeConnected={!!token} />
        {history.length > 0 && (
          <div className="table-scroll">
            <table className="table" data-testid="lite-ship-history">
              <thead>
                <tr>
                  <th>Ship</th>
                  <th>Status</th>
                  <th>Submitted</th>
                  <th>Days</th>
                  <th>Coins</th>
                  <th>From the reviewer</th>
                </tr>
              </thead>
              <tbody>
                {history.map((s) => (
                  <tr key={s.id}>
                    <td>#{s.number}</td>
                    <td data-testid="lite-ship-status">{SHIP_APPLICANT_LABEL[s.status]}</td>
                    <td>{s.submittedAt?.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: participant.timezone })}</td>
                    <td>{s.days || "—"}</td>
                    <td>{s.status === "approved" ? `${formatCoins(s.coins)} paid` : s.status === "submitted" ? `${formatCoins(s.coins)} if approved` : "—"}</td>
                    <td style={{ whiteSpace: "pre-wrap" }}>{s.message ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="stack" aria-labelledby="edit">
        <h2 id="edit">Project details</h2>
        <ProjectForm mode="edit" projectId={id} name={project.name} description={project.description} hackatimeProject={project.hackatimeProject} />
      </section>
    </main>
  );
}
