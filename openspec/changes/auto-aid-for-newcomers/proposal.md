# Proposal

## Why

Financial aid on the Fellows Fund application is meant for people new to Hack Club, but today that is only self-reported: the founder ticks "I'm entirely new to Hack Club" and writes a reason, and an admin has to take their word for it. Hack Club already has a unified database of past program participants, so the app can check newness itself and waive the fee without asking.

## What Changes

- Look up each signed-in person's Hack Club Auth email in the unified database (an Airtable base, read-only token). No matching record means they are new to Hack Club.
- Store the outcome once per person, with when it was checked. A stored outcome is never re-queried.
- A lookup that fails (timeout, rate limit, bad token, not configured) stores nothing and never counts as "new". It is tried again later.
- When at least one person on the team is new, the whole team gets financial aid automatically: the aid path needs no written reason and no "new to Hack Club" or "once only" acknowledgements, and it does not use or need the founder's one self-reported aid request.
- When nobody on the team is known to be new, the application works exactly as it does today: pay the fee with a Hackatime project, or request aid with a written reason that an admin reviews.
- Record on each aid application whether aid was automatic or self-reported, and which members were new at submission. The admin view shows this.
- Aid stays a fee waiver only. Every application, automatic aid or not, still goes through the same admin review and interview round.

Not in scope: Fellows Lite (it has no fee and no application), matching on anything other than email, and writing to the unified database.

## Capabilities

### New Capabilities

- `newcomer-aid`: checking whether a person is new to Hack Club against the unified database, keeping that result, and granting a team automatic financial aid from it, with self-reported aid as the fallback.

### Modified Capabilities

None. The existing aid rules live in the `fund-application` and `application-review` deltas of earlier changes, which are not in `openspec/specs/` yet, so there is no main spec to write a delta against. The new capability states how automatic aid sits beside them.

## Impact

- **Database**: two new columns on `users` (the stored result and when it was checked), one on `applications` (how aid was granted), one on `application_members` (new at submission). One migration.
- **Configuration**: new optional environment variables for the unified database (token, base, table, email field). Unset means the check is off and everything behaves as today. The token is separate from the existing `AIRTABLE_PAT`, which writes to the YSWS table.
- **Code**: a new lookup module beside `src/lib/airtable/`; `src/lib/auth/flows.ts` (check at sign-in); `src/lib/applications/service.ts` and `shared.ts` (eligibility, validation, submit); `src/lib/teams/service.ts` (members' results at submit); `src/components/apply/ApplyForm.tsx` and `src/app/apply/page.tsx`; the admin application view; `src/content/docs.tsx` and `docs/airtable.md`.
- **Tests**: the fake Airtable in `test/fake-providers.ts` and the mock in `src/app/test-oauth/` gain a read endpoint for the unified table.
- **Privacy**: each person's email is sent to Airtable once, in a query. Only a yes/no result is stored; the email is not logged.
- **External dependency**: Airtable becomes part of the apply flow, but only as a fast lane. If it is down, applicants fall back to today's flow.
