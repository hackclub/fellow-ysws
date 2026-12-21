# Tasks

## 1. Repository lookup in the unified database

- [x] 1.1 Add `UNIFIED_CODE_URL_FIELD` (optional, default `Code URL`, no `{` or `}`) to `src/lib/env.ts` and `.env.example`, and expose it as `codeUrlField` from `unifiedConfig()`; verify the env tests pass and an unset value gives `Code URL`
- [x] 1.2 Add a pure helper in `src/lib/unified/lookup.ts` that builds the candidate formula from a canonical code URL (lowercased `host/owner/repo` needle, `\` and `'` escaped), and a pure matcher that normalizes candidate URLs with `normalizeCodeUrl` and compares case-insensitively; verify with unit tests covering `.git`, trailing slash, `www.`, `http`, `/tree/main`, mixed case, `you/app` vs `you/app-2`, and a candidate that isn't a repository URL
- [x] 1.3 Add `lookupRepo(codeUrl)` returning `clear` / `taken` / `unavailable` with the program name, requesting only the code URL and program fields with `pageSize=100`, reusing the timeout and `programName`; verify in `src/lib/unified/lookup.int.test.ts` against the fake Airtable server: match, no match, prefix-only candidate, non-200, malformed body, timeout, lookup not configured (no request made), and that the request carries no email
- [x] 1.4 Add the shared error-message builder (with and without a program name) and verify both wordings with a unit test
- [x] 1.5 Document the repository lookup in `docs/airtable.md` (what is sent, what is read, the new setting, setting `UNIFIED_PROGRAM_FIELD` to `YSWS–Name`, that failures let the submit through); verify the documented field names match the live `Approved Projects` table

## 2. Repository check on the application and partner project

- [ ] 2.1 Call the check in `submitApplication` for project applications, right after validation and before the Hackatime read, returning the error on `codeUrl`; verify with service tests that a taken repository is refused with nothing saved or uploaded, a clear one continues, an unavailable lookup continues, and an aid application makes no lookup
- [ ] 2.2 Call the check in `savePartnerProjectFromForm` right after validation; verify with tests that a taken repository isn't saved and shows the error on `codeUrl`, and that an unavailable lookup saves normally
- [ ] 2.3 Confirm `ApplyForm` and `PartnerProjectForm` show the server's `codeUrl` error under the code URL field and keep the typed values; verify with a form test for each

## 3. Repository check on ships, with the own-repository exemption

- [ ] 3.1 In `saveShip`, on submit only, collect the team's approved repositories (accepted application's project, partners' own projects, earlier approved ships), skip the lookup when the submitted repository is among them, otherwise run the check; verify with tests: draft save makes no lookup, ship #2 with ship #1's repository makes no lookup, first ship with the application's repository makes no lookup, a different taken repository is refused on `codeUrl`, an aid team with a taken repository is refused
- [ ] 3.2 In `saveLiteShip`, on submit only, skip the lookup when an earlier approved ship of the same project has the same repository, otherwise run the check before the Hackatime sync; verify with tests: draft save makes no lookup, re-ship of an approved project's repository makes no lookup, a new project with a taken repository is refused on `codeUrl` and no days are covered
- [ ] 3.3 Confirm `ShipForm` and Lite `PackingTable` show the `codeUrl` error on a refused submit; verify with a component test for each

## 4. Screenshot confirmation

- [ ] 4.1 Add the checkbox wording and its error message as exported constants beside the screenshot messages in `src/lib/screenshots/upload.ts`, and add a `screenshotConfirm` key to `FieldErrors`, `PartnerProjectErrors` and `ShipErrors`; verify the type check passes
- [ ] 4.2 Render the checkbox directly under the file input in `ScreenshotField` with `confirmed`, `onConfirm` and `confirmError` props, labelled and keyboard-reachable; verify with a component test that it renders unticked, toggles, and shows the error
- [ ] 4.3 Wire it into `ApplyForm` (including `missingItems` and the disabled-submit hint), `PartnerProjectForm`, `ShipForm` and `PackingTable`: local state starting unticked on every mount, sent with the submit, submit disabled while unticked (draft save stays enabled on the two ship forms); verify with form tests for each, and update the existing form tests that submit a project
- [ ] 4.4 Pass the confirmation through each server action and require it in `submitApplication` (project kind), `savePartnerProjectFromForm`, and on submit in `saveShip` and `saveLiteShip`, returning the `screenshotConfirm` error; verify with service tests that a request without it is refused with nothing submitted, that a kept screenshot still needs it, and that ship draft saves don't
- [ ] 4.5 Update the e2e helpers and specs that submit a project (`e2e/helpers.ts`, the apply, teams, ships and Lite specs) to tick the checkbox; verify the e2e suite passes
- [ ] 4.6 Mention in `src/content/docs.tsx`, where the screenshot is described, that it must show the project running and that a project already shipped to another Hack Club program can't be submitted; verify the docs page renders the new lines

## 5. Integration check

- [ ] 5.1 Run the full unit, integration and e2e suites plus lint and type check; verify all pass
- [ ] 5.2 With the real unified settings and `UNIFIED_PROGRAM_FIELD=YSWS–Name` in a local run, submit a repository known to be in `Approved Projects` on the application form and confirm the error names its program; submit one that isn't and confirm it goes through; unset the token and confirm the submit goes through with no request

## Workflow follow-up

- Set `UNIFIED_PROGRAM_FIELD=YSWS–Name` in the deployed environment so errors name the program.
- Decide the open question in design.md (a Lite repository used to apply to FELLOWS FUND™) before or soon after shipping.
