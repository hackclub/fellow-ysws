# Hackatime integration

Source: github.com/hackclub/hackatime (Doorkeeper), checked 2026-11-11.

## OAuth 2 (not OIDC)
- Register: https://hackatime.hackclub.com/oauth/applications → New Application.
  Redirect URI `${APP_URL}/auth/hackatime/callback`, scopes `profile read`, Confidential ✓.
- Authorize: `GET https://hackatime.hackclub.com/oauth/authorize`
  (`client_id`, `redirect_uri`, `response_type=code`, `scope=profile read`, `state`, PKCE S256 supported)
- Token: `POST https://hackatime.hackclub.com/oauth/token`
- Revoke: `POST https://hackatime.hackclub.com/oauth/revoke` (standard Doorkeeper)
- Tokens are long-lived (16 years) and reused across grants. We keep ours only in a
  30-minute encrypted cookie and revoke nothing (revoking would also kill other apps' reuse).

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

## Second redirect URI (Fellows Lite)

Lite signs people in on its own address, so the Hackatime app needs
`${LITE_APP_URL}/auth/hackatime/callback` as an extra redirect URI. Doorkeeper takes several,
one per line, in the application's Redirect URI box. Not yet confirmed on our registered app.

## Status
- [ ] Verified end-to-end with a registered app (task 1.1) — needs a real client id/secret.
