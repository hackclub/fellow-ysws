# Hackatime integration

Source: github.com/hackclub/hackatime (Doorkeeper), checked 2026-11-11.

## OAuth 2 (not OIDC)
- Register: https://hackatime.hackclub.com/oauth/applications → New Application.
  Redirect URI `${APP_URL}/auth/hackatime/callback`, scopes `profile read`, Confidential ✓.
- Authorize: `GET https://hackatime.hackclub.com/oauth/authorize`
  (`client_id`, `redirect_uri`, `response_type=code`, `scope=profile read`, `state`, PKCE S256 supported)
- Token: `POST https://hackatime.hackclub.com/oauth/token`
- Revoke: `POST https://hackatime.hackclub.com/oauth/revoke` (standard Doorkeeper)
- Tokens are long-lived (16 years) and reused across grants. Pages keep ours in a
  30-minute encrypted cookie. While `HACKATIME_SYNC=on` it is also stored encrypted in
  `hackatime_grants` for the background read (docs/metrics.md). Disconnecting deletes our copy. We
  revoke nothing at Hackatime (revoking would also kill other apps' reuse).

## Endpoints (Bearer token)
| Endpoint | Scope | Shape |
|---|---|---|
| `GET /api/v1/authenticated/me` | `profile` | `{ id, emails[], slack_id, github_username, trust_factor }` |
| `GET /api/v1/authenticated/projects` | `read` | `{ projects: [{ name, total_seconds, most_recent_heartbeat, languages, archived }] }` |

- `/projects` defaults to all-time totals; `include_archived=true` adds archived projects.
- Restricted users get `401 {"error":"Unauthorized"}`.
- Fallback if OAuth is unavailable: `GET /api/v1/users/my/projects/details` with a personal API key.

## Time per day (Fellows Lite)

Source read 2026-12-11 (`config/routes.rb`, `app/controllers/api/v1/stats_controller.rb`,
`app/models/concerns/heartbeatable.rb`). Not yet run against the live service with a real token.

- The `authenticated` namespace has no per-project, per-day endpoint: `/hours` is a total across
  all projects and `/projects` is all-time.
- `GET /api/v1/users/my/heartbeats/spans?project=<name>&start_date=<ISO 8601>&end_date=<ISO 8601>`
  accepts our OAuth bearer token (`read` scope): `my` resolves to the token's user
  (`api_user_from_credentials(oauth_scopes: ["read"])`), so the public-stats setting doesn't apply.
- Response: `{ "spans": [{ "start_time": <epoch seconds>, "end_time": <epoch seconds>, "duration": <seconds> }] }`.
  A span is a run of heartbeats with no gap longer than the user's timeout.
- `start_date` / `end_date` are instants, so Lite asks for one range per project and splits the
  spans at midnight in the participant's timezone itself (`src/lib/lite/hackatime-days.ts`).
- The spans are the only measure of how long a day was. Time recorded with Lapse is already in
  them, so it is never added on top.

### The second read: which time came from Lapse

On every sync Lite also reads `GET /api/v1/my/heartbeats?start_time=<ISO 8601>&end_time=<ISO 8601>`
once, for the whole range being re-read (it can't be asked for by project), a week at a time, and
keeps only the heartbeats with `type == "timelapse"` (see "Telling Lapse time apart" below).

- Heartbeats are grouped by project and by the recording id at the end of `entity`. One
  recording's heartbeats that are no more than 2 minutes apart make a window.
- A day's Lapse seconds (`lite_days.lapse_seconds`) are the overlap of the project's spans with
  every recording's windows, split by day, and never more than the day's own seconds.
- A journal entry whose link is `/timelapse/<id>` is given the overlap of the spans with that one
  recording's windows, per day (`lite_lapse_time`). A recording filed in Lapse under a different
  Hackatime project gives the entry nothing.
- A Lite project can be linked to several Hackatime projects. The spans of each are read, from when
  that one was linked, and joined before anything is counted, so a stretch two of them share is
  counted once. Recordings filed under any of them count for the project.
- If either read fails nothing is written, and days in a ship are never re-read.
- Code: `fetchLapseBeats` in `src/lib/lite/hackatime-days.ts`, the pure rules in
  `src/lib/lite/lapse-time.ts`, both used by `syncHackatime` in `src/lib/lite/log.ts`.

## Telling Lapse time apart (Fellows Lite)

Source read 2026-12-17: Lapse `apps/server/src/routers/timelapse.ts` (`syncTimelapseWithHackatime`)
and `apps/server/src/hackatime.ts`; Hackatime `config/routes.rb`,
`app/controllers/api/v1/my/heartbeats_controller.rb`, `app/controllers/api/v1/stats_controller.rb`.
**Not yet run against the live service with a real token**: no sample heartbeat and no measured
response size are recorded here yet.

- The spans endpoint above filters by project only and returns no source, so it can't say which
  time came from Lapse.
- `GET /api/v1/my/heartbeats?start_time=<ISO 8601>&end_time=<ISO 8601>` accepts our OAuth bearer
  token (`read` scope) and returns `{ start_time, end_time, total_seconds, heartbeats: [...] }`
  with every heartbeat record whole, ordered by time. It has no project filter and no paging.
- When a timelapse is published with a Hackatime project chosen, Lapse posts one heartbeat per
  snapshot, with the snapshot's own time, to the owner's account:

  ```json
  {
    "entity": "<timelapse name> (<timelapse id>)",
    "type": "timelapse",
    "category": "timelapsing",
    "language": "Lapse",
    "user_agent": "wakatime/lapse (lapse) lapse/2.0.0 lapse/2.0.0",
    "project": "<the Hackatime project chosen in Lapse>",
    "time": 1797500000.0
  }
  ```

- **Marker**: `type == "timelapse"`. `language == "Lapse"` and the user agent say the same.
- **`entity` names the recording**: it ends with the timelapse id in brackets, and a recording's
  page is `https://<lapse host>/timelapse/<id>`. So a journal entry's Lapse link can be tied to
  that recording's own heartbeats, not just to the day's Lapse total.
- Heartbeats are posted when the timelapse is published, with past timestamps, so the time shows
  up on the day it was recorded, possibly after that day was first read. Unpaid days are re-read
  on every sync, so this is picked up.
- Hackatime's heartbeat timeout is 2 minutes by default (`heartbeat_timeout_duration`).

Gate (change `lite-journal-and-guided-tour`, task 1.2): Lapse heartbeats can be told apart, on
the evidence of both projects' source. Still owed: one real day's read to confirm the fields come
back as sent and to measure the response size.

## Second redirect URI (Fellows Lite)

Lite signs people in on its own address, so the Hackatime app needs
`${LITE_APP_URL}/auth/hackatime/callback` as an extra redirect URI. Doorkeeper takes several,
one per line, in the application's Redirect URI box. Not yet confirmed on our registered app.

## Status
- [ ] Verified end-to-end with a registered app (task 1.1) — needs a real client id/secret.
