# Tasks

## 1. Unified database lookup

- [x] 1.1 Add `UNIFIED_PAT_TOKEN`, `UNIFIED_APP_NAME`, `UNIFIED_TABLE_NAME` and `UNIFIED_EMAIL_FIELD` (default `Email`, no `{` or `}`) to `src/lib/env.ts`, blank meaning unset, and to `.env.example` with a comment that the token must be read-only. Verify with new cases in `src/lib/env.test.ts`: all unset parses, blank strings parse as unset, a field name with a brace is rejected.
- [x] 1.2 Add the read route for the unified table to `test/fake-providers.ts` (`unifiedEmails`, `unifiedFailStatus`, cleared in `reset()`), matching the lowercase email out of `filterByFormula`. Verify by using it from the tests in 1.3.
- [x] 1.3 Create `src/lib/unified/lookup.ts` with the three-outcome lookup from design decisions 1 and 3 (4s timeout, `maxRecords=1`, escaped and lowercased email). Verify with `src/lib/unified/lookup.int.test.ts`: known email, unknown email, mixed-case email, an email with an apostrophe matching only itself, 429, 401, a 200 body without `records`, a thrown fetch, a null email, and missing configuration each returning the expected outcome; and that the only request made is a GET.
- [x] 1.4 Add a "Unified database lookup" section to `docs/airtable.md`: what is queried, the variables, that the token is read-only and separate from `AIRTABLE_PAT`, and the check to run with one known and one unknown email before turning it on. Verify the documented variable names match `src/lib/env.ts`.

## 2. Storing the result

- [x] 2.1 In `src/db/schema.ts`, add `users.newcomer` and `users.newcomer_checked_at` with the both-or-neither check, `applications.aid_basis` (enum, tied to `kind = 'aid'`), and `application_members.newcomer` (default false). Run `npm run db:generate` to produce `drizzle/0015_*.sql`, add the backfill of existing aid rows to `self_reported`, and verify the SQL adds only these columns, the enum, the constraints and the backfill.
- [x] 2.2 Add `ensureNewcomerChecked(userId)` and `teamNewcomers(conn, userIds)` (design decisions 5 and 6) in `src/lib/unified/`. Verify with integration tests: a new person is stored as new with a timestamp; a known person as not new; an unavailable lookup stores nothing; a second call makes no request; two concurrent calls leave one result.
- [x] 2.3 Call `ensureNewcomerChecked` at the end of `finishHackClub` in `src/lib/auth/flows.ts`, and on load of the apply page, the join page and the submissions portal, each wrapped so a failure cannot surface. Verify by extending `src/lib/auth/flows.int.test.ts`: sign-in stores the result; sign-in still succeeds and stores nothing when the fake returns 500; a later apply-page load stores it once the fake recovers.

## 3. Automatic aid at submission

- [x] 3.1 In `src/lib/applications/shared.ts`, make `aidReason` and the two aid-specific acknowledgements optional on `AidContent`, and give `validateApplication` an `autoAid` flag with the reduced schema from design decision 7. Verify with new cases in `shared.test.ts`: automatic aid passes with video, `heardFrom` and the video acknowledgement only; self-reported aid still requires the reason and every acknowledgement.
- [x] 3.2 Add `autoAid` to `getApplicantState` in `src/lib/applications/service.ts`, computed from the founder's current team or the founder alone. Verify with `service.int.test.ts` cases: new solo founder, returning founder with one new partner, a team of returning members, and a team with no stored results.
- [x] 3.3 In `submitApplication`, decide the basis on the server: compute eligibility before validation, recompute it in the transaction from the members `teamForSubmit` returns, skip the `aid_claims` check and insert for automatic aid, write `aid_basis`, and have `lockForApplication` in `src/lib/teams/service.ts` snapshot each member's `newcomer`. Verify with `service.int.test.ts` cases: automatic aid is stored with `aid_basis = 'automatic'`, no claim row and the right member flags; a founder with a used claim can still submit automatic aid; a team that lost its new member between form and submit gets the team-changed error and no row; a resubmission after "Needs changes" re-decides the basis; an aid submission with no reason from an ineligible team is refused; self-reported aid stores `self_reported` and a claim as before.

## 4. Apply form and admin view

- [x] 4.1 Pass `autoAid` from `src/app/apply/page.tsx` into `ApplyForm.tsx`. When true, default the aid checkbox on, replace the explainer with the fee-waived copy, and leave out the aid reason step and the two aid-specific acknowledgements; unticking shows the project path. Verify with `ApplyForm.test.tsx`: the reduced aid form and enabled submit for an eligible team, the project path after unticking, and the unchanged form when `autoAid` is false.
- [x] 4.2 In the admin application view (`src/app/admin/applications/[id]`) and `ApplicationDetails.tsx`, show the aid basis; for automatic aid, name the members who were new and show no reason. Verify with a component or integration test for one automatic and one self-reported application.
- [x] 4.3 Update the aid wording in `src/content/docs.tsx` to say that teams with someone new to Hack Club get aid automatically and others can still request it. Verify by reading `/docs` in `npm run dev`.

## 5. Integration check

- [x] 5.1 Add the unified-table read route to the Airtable mock in `src/app/test-oauth/[provider]/[...path]/route.ts` and an end-to-end case in `e2e/`: a new founder signs in, sees the reduced aid form, submits, and the admin view says aid was automatic; a founder whose email is known sees today's form. Verify with `npm run test:e2e`.
- [x] 5.2 Run `npm run typecheck`, `npm run lint` and `npm test`, and verify that all pass.
- [ ] 5.3 With real `UNIFIED_*` values in a local `.env`, sign in once with an email known to be in the unified database and once with one that is not, and verify the stored `users.newcomer` values match.
