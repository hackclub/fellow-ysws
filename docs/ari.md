# Ari

Ari is Hack Club's review platform. Fellows Lite sends ships to it and receives its decisions. This page records Ari's contract as confirmed on 2026-12-18 from its own documentation sources, and where that differs from what `openspec/changes/lite-ari-review/design.md` first assumed.

Sources: `hackclub/ari` (`src/routes/docs/webhooks/`, the pages served at `/docs/webhooks` behind Ari's login) and `hackclub/ari-webhooks` (the ingestion service).

## Sending a ship (us to Ari)

`POST {ingest base}/api/ingest/{program id}` with a JSON body.

Signing: `X-Ari-Timestamp` is the unix time in whole seconds. `X-Ari-Signature` is the hex HMAC-SHA256 of `"<timestamp>.<raw body>"`, keyed with the program's **signing secret** used as-is, `whsec_` prefix included. Ari refuses a timestamp more than 300 seconds off.

Body fields that matter to Lite:

| Field | Required | Notes |
|---|---|---|
| `external_id` | yes | Our id for the **project**. Sending it again after a decision ships the project again as a new version. |
| `maker.email`, `maker.name`, `maker.slack_id` | yes | All three are required. |
| `maker.hackatime_id` | no | Skips Ari's lookup by email and Slack id. |
| `maker.program_seconds` | no | Time the program vouches for, 0 to 3600000. A reviewer can lower it, never raise it. Solo ships only. |
| `title`, `description`, `repo_url`, `thumbnail_url` | yes | `thumbnail_url` must be http or https and reachable by Ari. |
| `demo_url` | yes for software | |
| `hackatime_projects` | no | When sent, Ari pulls and verifies the time itself. A ship needs at least one of `hackatime_projects`, `journals` or program-added time. |
| `journals` | no | Work-log entries Ari counts as their own source. |
| `meta` | no | Up to 24 flat string pairs shown to reviewers. |
| `is_update`, `update_message` | no | Marks a resubmit and says what changed. |
| `hours` | ignored | Ari never takes a claimed total from this field. |

Responses:

| Code | Meaning |
|---|---|
| 202 | Accepted. The body carries Ari's `id` for the ship (for example `AR-4821`). |
| 200 | Duplicate: the same bytes were resent within an hour while the ship was open. Returns the existing `id`. |
| 409 `already_queued` | A ship for this `external_id` is still open. Ari never replaces an open ship; it must be withdrawn first. Returns the open ship's `id`. |
| 401 | Bad signature or timestamp. |
| 404 `unknown_program` | |
| 422 | Invalid payload; the body names the field. |

Also available: `POST …/withdraw` with `{ "external_id" }` (signed the same way) pulls back a ship that has not been decided, and `GET …/status?external_id=` with the signing secret as a bearer token returns `{ id, external_id, version, phase, decision }`.

## Receiving a decision (Ari to us)

Ari POSTs to the destination URL set in its Settings, Webhooks page. For Lite that is `https://lite.hackclub.com/api/webhooks/ari`.

Signing: headers `X-Ari-Timestamp`, `X-Ari-Delivery-Id` and `X-Ari-Signature`, the hex HMAC-SHA256 of `"<timestamp>.<delivery id>.<raw body>"` keyed with the program's **outbound secret**. This is a different secret from the signing secret used for ingest. Ignore anything older than 5 minutes.

Delivery: any 2xx within 10 seconds counts as delivered. A 4xx other than 408 or 429 is final and is not retried. Everything else is retried for several hours with the same delivery id. A manual resend from Ari is a new delivery id.

Events:

| `event` | `decision` | Meaning |
|---|---|---|
| `review.approved` | `approved` | Approved. |
| `review.changes` | `changes` | Changes requested. Ari can also do this by itself. |
| `review.rejected` | `rejected` | Rejected. Ari can also do this by itself, with zeroed time. |
| `review.reverted` | null | A reviewer undid a decision. |
| `review.requeued` | null | A decision was rolled back and the ship is queued again. Ari's docs say to undo anything done on the original decision. |
| `ship.updated` | absent | A reviewer corrected the ship's fields in Ari. |
| `review.fraud` | null | Result of a fraud check on an approved ship, only if that option is on. |

Body fields that matter to Lite: `id` (Ari's ship id), `external_id` (ours), `review.note_to_maker` (may be empty), `review.audit_note` and `review.justification` (internal, never shown to the maker), `review.reviewer`, and the settled time: `review.approved_seconds` with `review.seconds_breakdown` split into `hackatime`, `journals`, `lapse` and `program`. The time fields are present on changes and rejections too, so read `decision` before crediting anything.

## Samples

A request to Ari, from its docs:

```json
{
  "external_id": "site-7c1d",
  "title": "Project 2",
  "description": "Description of project 2.",
  "maker": { "email": "maker1@example.com", "name": "Maker 1", "slack_id": "U0123ABCD", "program_seconds": 7200 },
  "repo_url": "https://example.com/project2",
  "demo_url": "https://example.com/project1/demo",
  "thumbnail_url": "https://example.com/project2/thumbnail.png"
}
```

A decision from Ari, from its docs, trimmed to the fields Lite reads:

```json
{
  "event": "review.approved",
  "decision": "approved",
  "id": "AR-4821",
  "external_id": "site-9f2a",
  "review": {
    "approved_seconds": 118792,
    "seconds_breakdown": { "hackatime": 90012, "journals": 18000, "lapse": 3580, "program": 7200 },
    "note_to_maker": "note to maker 1.",
    "audit_note": "audit note 1.",
    "justification": { "deflation_reason": "deflation reason 1: cut from 35h to 33h." },
    "reviewer": { "email": "user1@example.com", "slack_id": "U0456EFGH" }
  }
}
```

## Where the first design was wrong

| Assumed | Confirmed |
|---|---|
| Standard Webhooks headers and base64 signatures | `X-Ari-*` headers, hex HMAC, formats above |
| One shared secret for both directions | Two secrets: a signing secret for ingest and an outbound secret for decisions |
| We send our own submission id and Ari echoes it | Ari echoes `external_id` (a project id) and its own ship `id` |
| We send the technical time the ship claims | Ari ignores claimed totals. It verifies Hackatime time itself, or takes `program_seconds` as program-vouched time |
| A decision always has a note for changes and rejections | `note_to_maker` can be empty, and a 4xx from us stops Ari retrying |
| Three decisions only | Also reverts, requeues, ship edits and fraud results |
| The owner's email is not sent | `maker.email`, `maker.name` and `maker.slack_id` are all required |

## Configuration

Set in the environment of the Lite deployment, never in the repository. The values come from Ari's Settings, Webhooks page for the Lite program.

| Variable | What it is |
|---|---|
| `LITE_ARI_INGEST_URL` | The whole ingest endpoint, program id included. Unset: ships are submitted but sent nowhere, and `/admin` shows them as not sent. |
| `LITE_ARI_SIGNING_SECRET` | Signs what Lite sends. Needed together with the URL. |
| `LITE_ARI_OUTBOUND_SECRET` | Verifies what Ari sends. Unset: `/api/webhooks/ari` is not found. |

The destination to register in Ari is `https://lite.hackclub.com/api/webhooks/ari`.

With the URL and signing secret set, a ship is sent just after it is submitted, and a loop in the server process (`src/instrumentation.ts`) retries anything unsent every minute: after 1, 5, 15 and then every 60 minutes. A `401`, `404` or `422` from Ari is not retried; the ship page in `/admin` shows the answer and has a "send to ari again" button.

## Our endpoint

`POST /api/webhooks/ari` on the Lite host (`src/app/lite/api/webhooks/ari/route.ts`). It checks the signature over the exact bytes received before reading anything.

| Answer | When |
|---|---|
| `404` | Lite is off, or `LITE_ARI_OUTBOUND_SECRET` is not set |
| `401 {"error":"bad_signature"}` | Signature missing or wrong, or the timestamp is more than five minutes off |
| `400 {"error":"invalid_payload"}` | Signed, but not JSON or not an event |
| `200 {"ok":true,"status":"approved"}` | A decision was applied |
| `200 {"ok":true,"ignored":"…"}` | Understood and nothing to do: `no_ship` (that project has no ship under review, which is also what a repeated delivery gets), `stale` (the decision is for an earlier submission), `flagged` (a revert, requeue or fraud result, recorded for `/admin`), `ignored` (`ship.updated`) |

A decision applies only while the project has a ship under review, so a delivery that arrives twice pays once.

### Replaying a decision locally

Set `LITE_ARI_OUTBOUND_SECRET` to any value in your local `.env`, submit a ship, and sign a body the way Ari does. `PROJECT` is the Lite project id, which is the `external_id` Ari echoes.

```sh
SECRET=whsec_local PROJECT=<project id> TS=$(date +%s) ID=$(uuidgen)
BODY='{"event":"review.changes","decision":"changes","external_id":"'$PROJECT'","review":{"note_to_maker":"add a demo link"}}'
SIG=$(printf '%s' "$TS.$ID.$BODY" | openssl dgst -sha256 -hmac "$SECRET" | sed 's/^.* //')
curl -i http://lite.localhost:3000/api/webhooks/ari -H 'content-type: application/json' \
  -H "x-ari-timestamp: $TS" -H "x-ari-delivery-id: $ID" -H "x-ari-signature: $SIG" --data "$BODY"
```

For an approval of less time than was claimed, use `"event":"review.approved","decision":"approved"` and add `"approved_seconds": 3600` to `review`.

## What is paid, and when

- **Technical time** is paid when Ari approves. If Ari approves less program time than the ship claimed, each covered day's technical coins are multiplied by approved over claimed and rounded down to a hundredth. The ledger still records the seconds claimed, so the streak and the multipliers are what they would have been.
- **Business time** never goes to Ari. A Lite admin reviews it on the ship page (striking entries that don't count) and marks it reviewed. It is paid once both are true: Ari approved the ship and the business time is reviewed. A ship Ari sends back or rejects pays nothing.
- **Rounding.** A day's price is still worked out on all its time together. Its technical coins are worked out on the technical time alone, and its business coins are the rest, so the two parts always add up to the day's price.
- **After the decision.** If Ari later reverts or requeues a review, or reports a fraud result, the ship is marked "needs a look" in `/admin`. Nothing is taken back automatically.
- **Slack id.** Ari requires the maker's Slack id and email. Someone who signed in without sharing a Slack id is asked to sign in again and include it before they can send a ship.
