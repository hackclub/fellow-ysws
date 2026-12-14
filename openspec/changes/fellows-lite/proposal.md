# Proposal

## Why

Fellows Fund is application-only, so a teenager who wants to become business-minded but isn't ready to start a company has nowhere to go. Fellows Lite is a second, separate program with no application: anyone can start a project, log building and business work every day, and get paid in coins when they ship.

## What Changes

- **A separate program on its own address.** Lite is served by this app on its own subdomain, with its own pages, shell, home page, sign-in, sign-out, tables, admin pages and specs. It is off unless its address is configured.
- **Projects without an application.** A signed-in person creates a solo project and links one Hackatime project to it. Projects are public by default once a ship is approved; the owner can hide them.
- **A daily log.** Building time comes from Hackatime. Business time is a pasted Lapse link with a stated duration and a required journal entry about what they learned. Hackatime days need no journal.
- **A streak.** A day with 30 minutes or more from Hackatime, or 30 minutes or more from Lapse, is a productive day. Each consecutive productive day adds 0.01 to a multiplier that starts at 1.00 and caps at 2.00. A missed day resets it. Days are measured in the participant's own timezone.
- **Pending coins.** Each day's hours are worth an admin-set hourly rate times that day's own multiplier. Participants see the total as pending coins.
- **Payout at ship.** Coins are paid only when the participant ships the project and a reviewer approves the ship. Paid coins go into an append-only ledger that stores the rate and multiplier used, so later rate changes and streak resets never alter them.
- **A double-dip check on the Lite side.** A Hackatime project the person has already claimed hours on in Fellows Fund cannot be linked to a Lite project. Lite reads Fund's records and never writes them.
- **Fund stays as it is.** No Fund page, copy, table, spec or behaviour changes. Two shared files get behaviour-neutral edits: `src/proxy.ts` (route the Lite host) and `src/app/layout.tsx` (pick the Lite shell on the Lite host).

Out of scope, for later changes: user-count bands and the second currency, both shops (coins can be earned but not spent yet), teams, any pipeline from Lite into Fund, Slack or email outreach for Lite, and reporting Lite ships to Ari or Airtable.

## Capabilities

### New Capabilities

- `lite-program-access`: the Lite address, its separation from Fund, sign-in and sign-out on the Lite host, joining Lite and the participant's timezone.
- `lite-projects`: creating and editing a solo Lite project, linking its Hackatime project, the double-dip check against Fund, visibility and the public project pages.
- `lite-daily-log`: reading daily Hackatime time, Lapse entries with journals, what counts as a productive day, and the streak multiplier.
- `lite-earnings`: the admin-set hourly rate, pending coins, the paid ledger and the participant's balance.
- `lite-shipping`: shipping a Lite project, admin review, and paying out the days a ship covers.

### Modified Capabilities

None. `prototype-shipping` is not changed.

## Impact

- **New code:** `src/app/lite/**` (pages, route handlers, admin pages), `src/lib/lite/**`, `src/components/lite/**`, new tables in `src/db/schema.ts` and one migration, new unit, integration and e2e tests.
- **Shared files edited:** `src/proxy.ts`, `src/app/layout.tsx` and `src/lib/env.ts` (new optional settings). The shared sign-in code is not edited; Lite builds its own OAuth clients.
- **Read-only use of Fund code:** `claimsOf` in `src/lib/prototypes/service.ts`, the URL and screenshot rules in `src/lib/applications/shared.ts`, session and crypto helpers.
- **Outside the repo:** a DNS record for the Lite subdomain, and a second redirect address registered on both the Hack Club Auth app and the Hackatime app.
- **Unverified dependencies, checked first in the build:** whether Hackatime can report a project's time per calendar day in a given timezone, and whether both OAuth apps accept a second redirect address. The current integration reads all-time totals only.

## Open Questions

These were left open in discovery. The specs take the stated default; change the default before the build if it is wrong.

| Question | Default taken |
|---|---|
| Can a project ship more than once? | Yes. Each approved ship pays the unpaid days since the last one. |
| What does the reviewer check, and how are Lapse durations confirmed? | The reviewer opens each Lapse link and can strike an entry; struck entries pay nothing and don't count toward the streak. |
| What does the public page show, and how is the participant named? | Approved ships and their journal entries; first name only. |
| Can a Fund team member also run a Lite project? | Yes, but not on a Hackatime project they claimed hours on in Fund. |
| What is sent to Ari? | Nothing in this change. Nothing in the codebase talks to Ari today. |
| What is the subdomain? | A setting (`LITE_APP_URL`); the name is chosen at deploy. |
| Does a day under 30 minutes still earn? | Yes, at 1.00x. It just doesn't count toward the streak. |
