# Tasks

## 1. Content

- [x] 1.1 Add `src/content/compare.ts` with the six comparison rows for each program, per design decision 2. Verify with a unit test that both programs have a value for every row.
- [x] 1.2 Rewrite `src/content/landing.tsx` with the Fund copy from design decision 10 (eyebrow, headline, description, callout, why list, how it works, who is behind this with source links, FAQ, hero photo set to null). Verify the file type-checks and every FAQ question in the spec is present.
- [x] 1.3 Rewrite `src/content/lite-landing.tsx` with the Lite copy from design decision 10, removing the flow steps, signup line, floor and old pill text. Verify it type-checks and contains no mention of coins, rates or streaks.

## 2. Shared sections

- [x] 2.1 Add the landing components in `src/components/landing/` (`Hero`, `SlackPill`, `WhyList`, `HowItWorks`, `CompareTable`, `WhoIsBehind`, `ClosingActions`) with `landing-` styles in `src/app/globals.css`, including the one-column hero and stacked comparison below 760px. Verify with component tests: `CompareTable` puts the given program first and renders all six rows; `Hero` renders a labelled placeholder when the photo is null and omits the callout when given none.
- [x] 2.2 Give `Accordion` an option to start with its first entry open. Verify with a component test that the first entry is expanded and the rest collapsed, and that the existing accordion tests still pass.

## 3. Header and footer

- [x] 3.1 Update Fund navigation in `SiteShell` (Apply, How it works, Fund or Lite?, FAQ, Submissions when signed in, Review for admins), passing `signedIn` from the root layout, and stop `NavLinks` marking `#` links as current. Verify with e2e checks: visitor sees the four links; a signed-in applicant also sees Submissions; "How it works" from `/apply` lands on the home page section.
- [x] 3.2 Update Lite navigation in `LiteShell` (How it works, Lite or Fund?, FAQ, Sign in or Dashboard, Review for admins) and the header name to "Hack Club Fellows Lite™". Verify with e2e checks for a visitor and a signed-in participant.
- [x] 3.3 Rebuild `SiteFooter` as one line plus three columns with a per-site Fellows column, keeping "Privacy and terms"; hide Fund's Lite link when Lite is off. Verify with e2e checks of both footers' Fellows columns, and a component test that the Lite link is absent when no Lite address is given.

## 4. Pages

- [x] 4.1 Rebuild `src/app/page.tsx` from the shared sections in the spec's order, with the "Ready?" section, hiding every Lite link when `liteUrl()` is null. Verify with e2e tests: section order and headline; apply and Slack buttons; pill name and three round photos; comparison with Fund first; who-is-behind links; FAQ first entry open; "start with FELLOWS LITE™" reaches the Lite home page.
- [x] 4.2 Rebuild `src/app/lite/page.tsx` from the shared sections, keeping the sign-in-failed notice and the signed-in "Go to your dashboard" button, and remove the old home-page rules from `src/app/lite/lite.css`. Verify with e2e tests: section order and headline; join button starts sign-in; comparison with Lite first; "apply to the fund" reaches the Fund apply page; no "coin" or "streak" on the page.
- [x] 4.3 Move the public project list to `src/app/lite/projects/page.tsx` with its empty state. Verify by updating the ship journey in `e2e/lite.spec.ts` to find the approved project on `/projects`, see it gone after hiding, and by checking the home page has no project list.
- [x] 4.4 Remove `src/lib/lite/signups.ts` and its test. Verify type-check and the integration suite pass.
- [x] 4.5 Update the page descriptions in `src/app/layout.tsx` and Lite's layout to match the new copy. Verify the Fund and Lite page titles in e2e.

## 5. Layout checks

- [x] 5.1 Add e2e checks for both home pages at 375x667 and 1280x720: no sideways scroll; on desktop the headline, both buttons and the pill are in the first screen; on phone the hero is one column with the photo below the text; the background orbs element is present.
- [x] 5.2 Screenshot both pages at both sizes, compare against the mockups by eye, and fix spacing and type differences. Verify by attaching the four screenshots to the change.

## 6. Earlier specs and tests

- [x] 6.1 Edit the five requirements listed in design decision 9 in `incubator-fund-application` and `fellows-lite`, and remove the `friendly-homepage-hero` change directory. Verify with `openspec validate` on `incubator-fund-application`, `fellows-lite` and `landing-rewrite --strict`.
- [x] 6.2 Update the two e2e tests that assert the sites never mention each other so they assert the new rule: Lite's header stays Lite-only and Lite's app pages don't name the Fund; Fund's app pages don't name Lite. Verify they pass.
- [x] 6.3 Update `README.md` where it describes the home pages, the Lite project list address and where landing copy lives. Verify the paths it names exist.

## 7. Integration check

- [x] 7.1 Run type-check, lint, unit, integration and the full e2e suite, once with Lite configured and once (Fund landing tests only) with `LITE_APP_URL` unset to confirm no Lite link appears.

## Workflow follow-up

- Owner adds the hero photos and Lite strip photos, then sets their paths in the two content files.
- Archive this change after review.
