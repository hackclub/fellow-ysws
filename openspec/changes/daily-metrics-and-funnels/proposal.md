# Proposal

## Why

We can't see how either program is doing from one day to the next. Fellows Lite has no funnel at all, the Fund's funnel is one total per date range, and nobody can answer "how many hours were coded or shipped yesterday?".

## What Changes

- **Daily numbers** for Fund, Lite, or both: visitors, sign-ins, active coders, hours coded, ships submitted and approved, hours submitted and approved. Each is compared with the day before and the 7-day average.
- **Hours coded per day**, read from Hackatime in the background with the access people gave when they connected. Only Hackatime projects linked to the program are read.
- **BREAKING (privacy promise)**: Hackatime tokens are stored, encrypted, instead of only living in a 30-minute cookie. People are told where they connect, and can disconnect. The README says tokens are never stored; that line changes.
- **A Lite funnel**, from first visit to shop order, and a longer Fund funnel that continues past the decision to first ship, first approval and shipping again.
- **Funnels by starting week**, so percentages follow the same people, plus lists of who is stuck at each step.
- **A permanent record of every ship submission**. Resubmitting currently overwrites the date, so past days would change.
- **Hackatrack page traffic** on both sites through our own small sender, not the hosted script. The script sends full addresses, which would leak team invite tokens. The README line saying nothing goes to outside analytics changes too.

### Assumptions to confirm on review

- "Hours coded" counts linked projects only, not everything someone codes.
- Days are UTC, matching the existing funnel page.
- Admin accounts are left out of every number.

### Out of scope

- New Slack outreach groups for the stuck lists, custom Hackatrack events, CSV export, and any change to Lite pay, streaks or ship review.

## Capabilities

### New Capabilities

- `coding-hours`: keeping Hackatime access, reading linked projects in the background, and storing hours per person per day.
- `daily-metrics`: the admin view of day-by-day numbers and the submission record behind it.
- `program-funnels`: the steps, weekly groups and stuck lists for Fund and Lite.
- `site-traffic`: which page views go to Hackatrack and what must never be sent.

### Modified Capabilities

None. The earlier funnel and token rules are in `incubator-fund-application`, which isn't archived, so there is no main spec to modify. `design.md` lists what this change replaces.

## Impact

- **Database**: new tables for Hackatime access, daily hours and ship submissions; a `program` column on `funnel_events`; one migration with a backfill.
- **Code**: both Hackatime connect flows, `src/proxy.ts`, `src/lib/funnel.ts`, `src/lib/admin/funnel.ts`, outreach segments, both ship submit paths, `src/instrumentation.ts`, the root layout and both admin areas.
- **Outside services**: more reads from Hackatime; page views sent to `hackatrack.hackclub.com`.
- **Settings**: `HACKATIME_SYNC`, `HACKATRACK_URL`, `HACKATRACK_FUND_KEY`, `HACKATRACK_LITE_KEY`. All off or blank by default.
- **People**: anyone already connected must reconnect Hackatime once before their hours count.
- **Docs**: README data protection section, `docs/hackatime.md`, a new `docs/metrics.md`.
