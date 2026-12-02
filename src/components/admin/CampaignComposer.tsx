"use client";

import { useActionState, useState } from "react";
import { previewCampaignAction, sendCampaignAction, type PreviewState, type SendState } from "@/app/admin/funnel/actions";
import { Button } from "@/components/ui";

type Option = { value: string; label: string };

const PLACEHOLDER_HELP = "{first_name}, {name}, {dashboard_url}, {apply_url}";
const SKIP_LABEL = { no_slack_id: "no Slack id", suppressed: "opted out" } as const;

/** Bulk DMs to one segment: write, preview who gets it, then confirm the count. */
export function CampaignComposer({
  segments,
  from,
  to,
  rangeLabel,
}: {
  segments: Option[];
  from: string;
  to: string;
  rangeLabel: string;
}) {
  const [preview, previewAction, previewing] = useActionState<PreviewState, FormData>(previewCampaignAction, null);
  const [sent, sendAction, sending] = useActionState<SendState, FormData>(sendCampaignAction, null);
  const [segment, setSegment] = useState(segments[0]?.value ?? "");
  const [useRange, setUseRange] = useState(false);
  const [template, setTemplate] = useState("hey {first_name}! ");
  const key = JSON.stringify([segment, useRange, useRange ? from : null, useRange ? to : null, template]);
  const current = preview && "preview" in preview && preview.key === key ? preview.preview : null;
  const canSend = !!current && !current.error && current.willSend > 0;

  return (
    <form className="panel stack-sm" data-testid="campaign-composer" action={previewAction}>
      <span className="caps">Message a segment</span>
      <p className="small muted">
        Slack DMs from your own account, one per person. People who replied STOP or deleted their application are never
        messaged, and banned people are never in a segment.
      </p>
      <label className="field">
        <span className="field-label">Segment</span>
        <select name="segment" className="select" value={segment} onChange={(e) => setSegment(e.target.value)} data-testid="campaign-segment">
          {segments.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <label className="small" style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input type="checkbox" name="useRange" checked={useRange} onChange={(e) => setUseRange(e.target.checked)} />
        Only people who first signed in {rangeLabel}
      </label>
      <input type="hidden" name="from" value={from} />
      <input type="hidden" name="to" value={to} />
      <input type="hidden" name="previewKey" value={key} />
      <label className="field">
        <span className="field-label">Message</span>
        <textarea
          name="template"
          className="textarea"
          rows={5}
          maxLength={3000}
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
          data-testid="campaign-template"
        />
        <span className="field-hint">Placeholders: {PLACEHOLDER_HELP}. Plain text, up to 3000 characters.</span>
      </label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Button type="submit" variant="quiet" disabled={previewing} data-testid="campaign-preview">
          {previewing ? "Previewing…" : "Preview"}
        </Button>
        {canSend && (
          <>
            <input type="hidden" name="campaignId" value={current.campaignId} />
            <Button
              type="submit"
              formAction={sendAction}
              disabled={sending}
              data-testid="campaign-send"
              onClick={(e) => {
                if (!confirm(`Send this DM to ${current.willSend} ${current.willSend === 1 ? "person" : "people"} from your Slack account?`)) e.preventDefault();
              }}
            >
              {sending ? "Queuing…" : `Send to ${current.willSend} ${current.willSend === 1 ? "person" : "people"}`}
            </Button>
          </>
        )}
      </div>

      {preview && "error" in preview && (
        <p className="field-error" role="status">
          {preview.error}
        </p>
      )}
      {preview && "preview" in preview && !current && <p className="small muted">Changed since the preview. Preview again to send.</p>}
      {current && (
        <div className="stack-sm" data-testid="campaign-preview-result">
          {current.error && (
            <p className="field-error" role="status" data-testid="campaign-error">
              {current.error}
            </p>
          )}
          <p className="small" data-testid="campaign-counts">
            {current.willSend} will get it
            {current.skipped.noSlackId ? ` · ${current.skipped.noSlackId} skipped (${SKIP_LABEL.no_slack_id})` : ""}
            {current.skipped.suppressed ? ` · ${current.skipped.suppressed} skipped (${SKIP_LABEL.suppressed})` : ""}
          </p>
          {current.sample && (
            <blockquote className="panel small" style={{ whiteSpace: "pre-wrap", margin: 0 }} data-testid="campaign-sample">
              {current.sample}
            </blockquote>
          )}
          {current.recipients.length > 0 && (
            <details>
              <summary className="small">Recipients ({current.recipients.length})</summary>
              <ul className="small" data-testid="campaign-recipients">
                {current.recipients.map((r, i) => (
                  <li key={i}>
                    {r.name}
                    {r.status !== "send" && <span className="muted"> · skipped ({SKIP_LABEL[r.status]})</span>}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {sent && (
        <p className={sent.ok ? "small" : "field-error"} role="status" data-testid="campaign-sent">
          {sent.message}
        </p>
      )}
    </form>
  );
}
