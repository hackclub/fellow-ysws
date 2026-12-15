# Proposal

## Why

The two home pages were written at different times and don't look or read like one family: the Fund page is a short list of rules, the Lite page is a long explainer, and neither mentions the other. New mockups give both the same structure, put the two programs side by side, and tell a visitor which one is for them.

## What Changes

- Rebuild the Fellows Fund home page and the Fellows Lite home page to the new mockups, with the same sections in the same order: eyebrow and headline, hero photo with a callout card, two buttons and a Slack pill, photo strip, why, how it works, a Fund-versus-Lite comparison table, who is behind this, FAQ.
- Each page links to the other program. **BREAKING** for two earlier rules: "Lite pages never name or link to Fund" and "Fund is unchanged by Lite" no longer hold on the home pages, headers and footers.
- Fund headline stays "We back teenage hackers like you." Lite headline becomes "We back every teenage hacker. Including you." The "realest thing you can do" headline and the signup count added earlier are removed.
- New header navigation on both sites, with in-page links to "How it works", the comparison and the FAQ.
- New shared footer: one line about Hack Club and three link columns, the first one specific to each site.
- The Lite home page stops listing public projects. The list moves to its own Lite page, linked from the footer, so shipped projects stay discoverable.
- The Lite home page no longer mentions coins or the streak, and says "release" where the app says "ship". The program itself is unchanged.
- Photos are grey placeholders where the mockups show new ones; real photos are added later by replacing files.
- The background orbs stay.

Not changing: the apply form, the applicant portal, Lite's dashboard and project pages, docs, admin, sign-in, any table, and how either program works.

## Capabilities

### New Capabilities

- `landing-pages`: what the Fund and Lite home pages show, how they link to each other, and the header and footer both sites share.

### Modified Capabilities

None in `openspec/specs/`. Four requirements that this change contradicts live in spec deltas of changes that were never archived (`incubator-fund-application`, `fellows-lite`, `friendly-homepage-hero`). Those deltas are edited as part of this work; design.md lists them.

## Impact

- `src/app/page.tsx`, `src/app/lite/page.tsx`: rebuilt.
- `src/content/landing.tsx`, `src/content/lite-landing.tsx`: rewritten copy; new shared comparison content.
- New shared landing section components; `src/components/SiteShell.tsx`, `src/components/lite/LiteShell.tsx`, `src/components/SiteFooter.tsx`: new navigation and footer.
- New Lite page for the project list (`src/app/lite/projects/page.tsx`).
- `src/app/globals.css`, `src/app/lite/lite.css`: landing styles.
- Removed: `src/lib/lite/signups.ts` and its test, the `friendly-homepage-hero` change.
- `e2e/landing.spec.ts`, `e2e/lite.spec.ts`: rewritten landing tests; two tests that assert the sites never mention each other.
- No schema change, no new dependency, no new environment setting.
