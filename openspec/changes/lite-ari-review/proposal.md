# Proposal

## Why

Lite ships are decided today by an admin in Lite's own `/admin`, which makes this app a second review tool beside Ari, the reviewing system the rest of the organisation uses. Project review should happen in Ari, and this app should only send ships there, show the participant what Ari decided, and pay accordingly.

## What Changes

- Every submitted Lite ship is sent to Ari's ingest endpoint as a signed request, with the maker, the project, the ship's contents and its technical time as time the program vouches for. Sending is retried until Ari accepts it.
- A new signed endpoint, `https://lite.hackclub.com/api/webhooks/ari`, receives Ari's decisions. It is the only thing that can approve, send back or reject a ship.
- **BREAKING**: the decide form in Lite's `/admin` is removed. No admin of this app can approve, send back or reject a ship.
- An Ari approval can carry fewer hours than the ship claimed (a deflation). Technical coins are scaled by one factor for the whole ship. Streaks and multipliers are untouched.
- Ari's note is shown to the participant: the note to maker on needs changes, the message on a rejection, and any note that comes with a deflated approval.
- A participant whose account has no Slack id can't submit, because Ari requires one; they are asked to sign in again with it included.
- Reverts, requeues and fraud results from Ari are recorded for admins and never undo a payout by themselves.
- Business time never goes to Ari. It is still checked in `/admin`: a reviewer strikes business entries that shouldn't pay and marks the ship's business time as reviewed.
- A ship's payout splits in two. Technical coins are paid when Ari approves. Business coins are paid only when Ari has approved the ship *and* its business time has been reviewed here, whichever comes last.
- **BREAKING**: reviewers can no longer change an entry's kind. Technical time belongs to Ari's review, so moving time across the line locally would pay time Ari never saw, or hide time it did.
- `/admin` keeps its ships list and ship page, now showing whether Ari has the ship, what Ari decided, the business review and a way to send a ship to Ari again.

## Capabilities

### New Capabilities

- `lite-ari-review`: sending Lite ships to Ari, receiving and authenticating Ari's decisions, and applying them exactly once.

### Modified Capabilities

- `lite-shipping`: who decides a ship (Ari, not an admin), what a local reviewer may still do (strike business entries, mark business time reviewed), what the admin pages show, and what the participant sees of a decision.
- `lite-earnings`: when coins are paid (technical on Ari's approval, business once both reviews are done), how a deflated approval is priced, and a day being paid in up to two parts.

## Impact

- **Code**: `src/lib/lite/admin.ts` (deciding moves out, business review added), `src/lib/lite/ships.ts` (submit queues a send, views gain Ari fields), `src/lib/lite/state.ts` (a day priced and paid in two parts), `src/app/lite/admin/ships/**`, `src/app/lite/admin/actions.ts`, `src/components/lite/LiteDecisionForm.tsx` (removed), the participant's ship history, and a new route handler under `src/app/lite/api/webhooks/ari/` (served at `/api/webhooks/ari` on the Lite host through the existing host rewrite in `src/proxy.ts`).
- **Database**: new columns on `lite_ships`, a `part` on `lite_ledger` with its uniqueness widened from one row per project-day to one per project-day-part, and `lite_ship_reviews.decided_by_user_id` made optional.
- **Configuration**: three new settings: Ari's ingest URL, the signing secret for what we send and the outbound secret for what Ari sends. All are kept in the environment, never in the repository.
- **External system**: Ari. Its contract is recorded in `docs/ari.md`; everything that knows the format is kept in one module. The maker's name, email and Slack id are sent to it because it requires them.
- **Background work**: a retry loop for undelivered ships, started from `src/instrumentation.ts` beside the Slack sender.
- **Tests**: the Lite integration and e2e tests that approve ships through `/admin` must approve through the webhook instead.
