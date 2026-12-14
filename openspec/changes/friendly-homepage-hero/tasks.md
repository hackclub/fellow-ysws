# Tasks

## 1. Signup count

- [x] 1.1 Add a server-only function returning the number of people signed up to either program (`src/lib/lite/signups.ts`). Verify with an integration test: zero with no accounts, each account counted once.

## 2. Hero

- [x] 2.1 In `src/content/lite-landing.tsx`, add the signup line words, the floor constant (0) and the Slack pill's words, link and photo paths. Verify the file type-checks.
- [x] 2.2 Add the Slack pill: a link with three round fellow photos and a "100k+" bubble. Verify with an e2e check that it links to the Hack Club Slack, is named "Join 100k+ likeminded teens on slack", and its three photos load and are round.
- [x] 2.3 Rebuild the hero in `src/app/lite/page.tsx` in the order headline, Slack pill, signup line, lede, start button, with styles in `src/app/lite/lite.css`. Verify with e2e tests: new headline as the only h1; the line shown at 0 and at 3; a Fund sign-in and a Lite sign-in both raise the count; the open page does not change until reload; a repeat sign-in is not counted twice.
- [x] 2.4 Verify with e2e checks at 375x667 and 1280x720 that the elements named in the "Hero fits one screen" requirement are inside the first screen.

## 3. Integration check

- [x] 3.1 Run type-check, lint, unit, integration and the full e2e suite, and confirm the Fund landing tests pass unchanged.

## Workflow follow-up

- Archive this change after review.
