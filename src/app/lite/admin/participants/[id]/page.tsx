import Link from "next/link";
import { notFound } from "next/navigation";
import { TimezoneForm } from "@/components/lite/AdminForms";
import { formatHours } from "@/lib/hackatime-shared";
import { participantEarnings } from "@/lib/lite/admin";
import { formatCoins, formatMultiplier } from "@/lib/lite/coins";
import { requireLiteAdmin } from "@/lib/lite/guards";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function LiteParticipantPage({ params, searchParams }: Props) {
  const { id } = await params;
  await requireLiteAdmin(`/admin/participants/${id}`);
  const earnings = await participantEarnings(id);
  if (!earnings) notFound();
  const q = await searchParams;
  return (
    <div className="stack" style={{ gap: 28, maxWidth: 820 }}>
      <Link href="/admin" className="text-link small">
        ← All ships
      </Link>
      <div className="stack-sm">
        <h1 style={{ fontSize: "2rem" }}>{earnings.user.name ?? "(no name)"}</h1>
        <p className="small muted">
          {earnings.user.email ?? "no email"} · joined {earnings.participant.joinedAt.toLocaleDateString("en-US", { dateStyle: "medium" })} ·{" "}
          {earnings.streak}-day streak
        </p>
      </div>
      {q.saved && (
        <p className="notice" role="status">
          timezone changed.
        </p>
      )}
      <div className="panel-row">
        <span>Balance</span>
        <strong data-testid="lite-admin-balance">{formatCoins(earnings.balance)} alt coins</strong>
      </div>
      {earnings.projects.map(({ project, pending, paid }) => (
        <section key={project.id} className="stack-sm" aria-label={project.name}>
          <h2 className="field-label">
            {project.name} <span className="small muted">· {formatCoins(pending)} pending</span>
          </h2>
          {paid.length === 0 ? (
            <p className="small muted">nothing paid yet.</p>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Technical</th>
                    <th>Business</th>
                    <th>Rate</th>
                    <th>Multiplier</th>
                    <th>Alt coins</th>
                  </tr>
                </thead>
                <tbody>
                  {paid.map((l) => (
                    <tr key={l.id}>
                      <td>{l.day}</td>
                      <td>{formatHours(l.hackatimeSeconds)}</td>
                      <td>{formatHours(l.lapseSeconds)}</td>
                      <td>{formatCoins(l.rate)}</td>
                      <td>{formatMultiplier(l.multiplier)}</td>
                      <td>{formatCoins(l.coins)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
      <TimezoneForm userId={earnings.user.id} timezone={earnings.participant.timezone} />
    </div>
  );
}
