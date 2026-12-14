# Proposal

## Why

The Fellows Lite home page opens with a description of the program and gives a first-time visitor no sign that anyone else is taking part. We want the top of the page to sell the dream, and show that plenty of other teenagers are already here.

## What Changes

- Replace the Lite home page headline with "the realest thing you can do is start a business".
- Add a rounded pill under the headline that reads "Join (three round faces)(100k+) likeminded teens on slack" and links to the Hack Club Slack. The faces are the fellow photos the Fellows Fund home page already uses.
- Add a signup line in the hero, visible without scrolling: "join N teenagers who've signed up for fellows". N is the real number of people who have signed up for either Fellows Fund or Fellows Lite. It is counted when the page loads and changes only on a reload.
- The signup line shows at any number for now. A floor constant (currently 0) can hide it below a chosen number later.

Not changing: the Fellows Fund site, which is untouched; the rest of the Lite home page, whose copy was already rewritten in plain language.

## Capabilities

### New Capabilities

- `lite-home-hero`: the top of the Fellows Lite home page: headline, Slack pill, and the signup count with its rules.

### Modified Capabilities

None.

## Impact

- `src/app/lite/page.tsx`, `src/content/lite-landing.tsx`, `src/app/lite/lite.css`: the hero.
- `src/lib/lite/signups.ts`: new.
- `public/fellows/`: existing photos, reused, not changed.
- `e2e/lite.spec.ts`: hero tests.
- No schema change, no new dependency, no new endpoint.
