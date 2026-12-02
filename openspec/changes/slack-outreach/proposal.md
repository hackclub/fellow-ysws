# Proposal

## Why

Many people sign in and never apply, and applicants miss review updates because nothing tells them to look. Slack is where Hack Clubbers already are, and the platform already holds a Slack user token for the program CRM. It should nudge people at the right moments and let an admin send targeted follow-ups from the funnel. Opting out has to be easy and strictly enforced so this never turns into spam.

## What Changes

- Add a send queue for Slack DMs, worked through by an in-app job that runs every minute (started from `instrumentation.ts`, gated by `SLACK_WORKER`). It sends about one DM a second from the admin's personal account (the existing `SLACK_USER_TOKEN`), checks suppressions right before each send, and records each send as sent, skipped or failed.
- Add automated DMs:
  - **welcome**: sent once, right away, on a person's first Hack Club sign-in.
  - **review_update**: a neutral "there's an update on your dashboard" with a link. Sent to the people affected by every application decision (both rounds) and every prototype review. It never contains the decision or the reviewer's notes.
- Add bulk sends from the admin funnel page. The admin picks a segment, writes a message with placeholders (`{first_name}`, `{name}`, `{dashboard_url}`), previews recipients (who gets it and who's skipped and why), and queues it. Segments:
  - signed in, never started the form
  - started the form, never submitted
  - application "Needs changes" not yet seen
  - prototype "Needs changes" not yet seen
  - approved, no prototype submitted

  Banned users are always excluded.
- Add suppressions keyed on the stable Hack Club identity (`hc_id_hash`):
  - **stop**: any Slack DM reply containing the word "stop" or "unsubscribe" (case-insensitive). It's found by polling DM history and blocks every DM forever, after one confirmation message.
  - **deleted**: the person deleting a pending application. It blocks every DM until that person submits a new application.
- Add "seen" markers for a person viewing their application decision and their prototype's "Needs changes" note, so segments can target people who haven't looked.
- The Slack token needs one more user scope, `im:history`, to read replies. **BREAKING** (operational): the token must be reinstalled with the new scope before STOP detection works. Until then, polling fails safe: sends still check suppressions, and the failure is reported on the admin page.

## Capabilities

### New Capabilities
- `slack-dm-delivery`: Queueing, throttled sending, worker locking, delivery records, and opt-out enforcement (STOP replies and application deletion) for every Slack DM the platform sends to a participant.
- `slack-automated-dms`: The DMs the platform sends on its own: welcome on first sign-in, and the neutral review update after application decisions and prototype reviews.
- `slack-campaigns`: Admin bulk DMs from the funnel page: segments, message templates with placeholders, recipient preview, and per-campaign delivery results.

### Modified Capabilities
<!-- None: no main specs exist yet. -->

## Impact

- **Database**: new tables `slack_dms` (queue and log), `slack_suppressions`, `slack_campaigns`, and `slack_poll_cursors`. New columns `applications.decision_seen_at` and `prototypes.note_seen_at`. New migration.
- **Code**:
  - `src/lib/slack.ts`: single-recipient DM and history reads.
  - New `src/lib/outreach/*`: queue, worker, segments, templates.
  - `src/instrumentation.ts`.
  - Hooks in `src/lib/auth/flows.ts`, `src/lib/admin/service.ts::decide`, `src/lib/prototypes/admin.ts::decidePrototype`, `src/lib/applications/service.ts` (submit and delete).
  - The `/submissions` decision and prototype views set the seen markers.
- **UI**: new campaign composer and results on `/admin/funnel`, plus a worker health line.
- **Env**: `SLACK_WORKER` (on/off). The existing `SLACK_USER_TOKEN` gains the `im:history` scope.
- **Docs**: `docs/slack.md` gets the new scope, how outreach works, and the opt-out behavior.
- **External**: messages come from the admin's personal Slack account, and Slack rate limits apply (about 1 `chat.postMessage` per second; `conversations.history` is Tier 3).
