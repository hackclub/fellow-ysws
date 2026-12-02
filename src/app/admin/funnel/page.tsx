import { funnelReport, parseRange, STEP_LABEL } from "@/lib/admin/funnel";
import { ADMIN_LABEL, type ApplicationStatus } from "@/lib/applications/shared";
import { requireAdmin } from "@/lib/auth/guards";
import { CampaignComposer } from "@/components/admin/CampaignComposer";
import { listCampaigns } from "@/lib/outreach/campaigns";
import { SEGMENT_LABEL, SEGMENTS } from "@/lib/outreach/segments";
import { getOutreachStatus } from "@/lib/outreach/worker";

const iso = (d: Date) => d.toISOString().slice(0, 10);

export default async function FunnelPage({ searchParams }: PageProps<"/admin/funnel">) {
  await requireAdmin("/admin/funnel");
  const { from, to } = parseRange(await searchParams);
  const [report, campaigns, status] = await Promise.all([funnelReport(from, to), listCampaigns(), getOutreachStatus()]);
  const max = Math.max(1, ...report.steps.map((s) => s.people));
  const lastDay = new Date(to.getTime() - 86_400_000);

  return (
    <div className="stack" style={{ gap: 28 }}>
      <h1>Funnel.</h1>
      <form method="get" style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end" }} className="small">
        <label className="field">
          <span className="field-label">From</span>
          <input type="date" name="from" defaultValue={iso(from)} className="input" />
        </label>
        <label className="field">
          <span className="field-label">To</span>
          <input type="date" name="to" defaultValue={iso(lastDay)} className="input" />
        </label>
        <button type="submit" className="button quiet">Update</button>
      </form>
      <p className="small muted">unique people per step, {iso(from)} to {iso(lastDay)} (utc). hackatime is only needed on the project path.</p>

      <div className="table-scroll">
        <table className="table" data-testid="funnel">
          <thead>
            <tr>
              <th>Step</th>
              <th style={{ width: "45%" }} aria-hidden="true" />
              <th>People</th>
              <th>From previous</th>
            </tr>
          </thead>
          <tbody>
            {report.steps.map((s) => (
              <tr key={s.step} data-step={s.step}>
                <td>{STEP_LABEL[s.step]}</td>
                <td aria-hidden="true">
                  <div className="bar" style={{ width: `${(s.people / max) * 100}%` }} />
                </td>
                <td>{s.people}</td>
                <td>{s.fromPrevious === null ? "—" : `${s.fromPrevious}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="cards" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
        <div className="panel stack-sm" data-testid="submitted-split">
          <span className="field-label">Submitted by type</span>
          <p>project: {report.submittedByKind.project ?? 0}</p>
          <p>aid: {report.submittedByKind.aid ?? 0}</p>
        </div>
        <div className="panel stack-sm" data-testid="decided-split">
          <span className="field-label">Decisions</span>
          {(["interview", "approved", "rejected_cut", "rejected_malformed"] as ApplicationStatus[]).map((d) => (
            <p key={d}>
              {ADMIN_LABEL[d].toLowerCase()}: {report.decidedByOutcome[d] ?? 0}
            </p>
          ))}
        </div>
        <div className="panel stack-sm" data-testid="interviewed-split">
          <span className="field-label">After interview</span>
          {(["approved", "rejected_cut", "rejected_fraud"] as ApplicationStatus[]).map((d) => (
            <p key={d}>
              {d === "approved" ? "selected" : ADMIN_LABEL[d].toLowerCase()}: {report.interviewedByOutcome[d] ?? 0}
            </p>
          ))}
        </div>
      </div>

      <section className="stack" style={{ gap: 16 }} aria-labelledby="outreach-title">
        <h2 id="outreach-title">Slack outreach.</h2>
        <p className="small muted" data-testid="outreach-status">
          {outreachStatusLine(status)}
        </p>
        <CampaignComposer
          segments={SEGMENTS.map((value) => ({ value, label: SEGMENT_LABEL[value] }))}
          from={from.toISOString()}
          to={to.toISOString()}
          rangeLabel={`between ${iso(from)} and ${iso(lastDay)}`}
        />
        <div className="table-scroll">
          <table className="table" data-testid="campaigns">
            <thead>
              <tr>
                <th>Sent</th>
                <th>Segment</th>
                <th>By</th>
                <th>Message</th>
                <th>Delivered</th>
                <th>Waiting</th>
                <th>Skipped</th>
                <th>Failed</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.length === 0 && (
                <tr>
                  <td colSpan={8} className="muted small">
                    no campaigns yet.
                  </td>
                </tr>
              )}
              {campaigns.map((c) => (
                <tr key={c.id} data-campaign={c.id}>
                  <td className="small">{c.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td>
                  <td className="small">{SEGMENT_LABEL[c.segment]}</td>
                  <td className="small">{c.createdBy}</td>
                  <td className="small" title={c.template}>
                    {c.template.length > 60 ? `${c.template.slice(0, 60)}…` : c.template}
                  </td>
                  <td data-testid="campaign-sent-count">{c.sent}</td>
                  <td data-testid="campaign-queued-count">{c.queued}</td>
                  <td className="small">
                    {Object.keys(c.skipped).length === 0
                      ? "0"
                      : Object.entries(c.skipped)
                          .map(([reason, n]) => `${n} ${reason.replaceAll("_", " ")}`)
                          .join(", ")}
                  </td>
                  <td>{c.failed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function outreachStatusLine(s: Awaited<ReturnType<typeof getOutreachStatus>>): string {
  const parts: string[] = [];
  if (!s.configured) parts.push("slack isn't set up (SLACK_USER_TOKEN), so DMs are skipped.");
  parts.push(
    s.workerOn
      ? s.lastTickAt
        ? `sender on, last ran ${s.lastTickAt.toISOString().slice(0, 16).replace("T", " ")} utc.`
        : "sender on, hasn't run yet."
      : "sender off (SLACK_WORKER): DMs queue but don't go out.",
  );
  if (s.lastPollError) parts.push(`STOP replies aren't being checked: ${s.lastPollError}${s.lastPollError === "missing_scope" ? " (add im:history to the token)" : ""}.`);
  if (s.lastSendError && s.lastSendErrorAt) parts.push(`last send error: ${s.lastSendError}.`);
  return parts.join(" ");
}
