# Proposal

## Why

Once a team is selected after the interview, the admin side goes read-only: there is nowhere to track how the team is doing, what it was promised, or what it needs. Admins need a lightweight CRM per accepted team to set funding milestones, keep private notes, and talk with the team, and teams need a way to ask for meetings or resources (or leave) without going off-platform.

## What Changes

- New admin **program** area: a list of accepted teams, flagged when a team has an unread message or the founder has left, and a page per team.
- **Admin notes**: an append-only, admin-only timeline of notes per team.
- **Milestones**: an admin sets free-text goals per team, each with an optional funding amount (no amount = unpaid milestone). Only an admin marks a milestone hit, then paid. "Paid" records that the admin paid out (amount, date, optional internal note); the app moves no money.
- **Requests**: any member of an accepted team can open a meeting request or a resource/connection request as a text thread. Team and admins reply back and forth on the platform over plain HTTP (no websockets). Admins can resolve a thread; a new team reply reopens it.
- **Slack mirroring**: an admin reply is also posted to one Slack group DM with the whole team, sent with the admin's own Slack user token so it appears to come from the admin personally. The DM carries the full reply plus a link back to the thread. Delivery failures don't block the reply; they show in the CRM.
- **Leaving the program**: only the founder can leave. They must give a reason and acknowledge they cannot unship the project or ship it anywhere else. Leaving ends the program for the whole team: threads close, milestones freeze (owed ones can still be recorded as paid), and every member sees that the team left.
- The applicant portal shows accepted teams their milestones (read-only), their requests, and (founder only) the leave action.
- New optional env var `SLACK_USER_TOKEN`, documented in `.env.example`.
- Nothing here syncs to Airtable; it all stays in Postgres, with free text encrypted like the rest of the PII.

## Capabilities

### New Capabilities
- `program-crm`: the admin-only workspace per accepted team: the team list with flags, notes, and milestones with their open → hit → paid lifecycle, and what the team sees of them.
- `program-requests`: team-initiated meeting and resource threads, the back-and-forth between team and admins, read/unread flags, and Slack group-DM mirroring of admin replies.
- `program-exit`: the founder-only leave flow, its acknowledgement, and what leaving does to the team's CRM.

### Modified Capabilities
<!-- None: openspec/specs has no main specs yet. Application review and the portal keep their current requirements; this change only adds a section to the portal for accepted teams. -->

## Impact

- **Database**: new tables for milestones, notes, threads, messages and exits, keyed by the approved project application (approved applications are never superseded, and this covers solo founders who have no team row). New Drizzle migration.
- **Code**: new `src/lib/program/` service (admin-guarded with `assertAdmin` for admin data), a Slack client in `src/lib/slack.ts`, new admin pages under `src/app/admin/program/`, new portal sections and thread pages under `src/app/submissions/`, a link from `src/app/admin/applications/[id]/page.tsx`.
- **Config**: `SLACK_USER_TOKEN` (optional) in `src/lib/env.ts`, `.env.example`, README/docs. Requires a Slack app with user scopes `chat:write`, `im:write`, `mpim:write` and token rotation off.
- **External**: Slack Web API (`auth.test`, `conversations.open`, `chat.postMessage`). No Airtable changes.
- **Out of scope**: admins starting threads, Slack messages for milestone changes, reading Slack replies back into the platform, real payouts (HCB), CRM for approved aid applications.
