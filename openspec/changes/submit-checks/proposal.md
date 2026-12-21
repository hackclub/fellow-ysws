# Proposal

## Why

People don't know what to submit. Two mistakes keep reaching review: projects that were already shipped to another Hack Club program, and screenshots of code or a text editor instead of the project running. Both can be caught at the form, before a reviewer spends time on them.

## What Changes

- **Code URL check against the unified database.** When someone submits a project, the server asks the unified database (the Airtable base of every approved Hack Club project) whether that repository already has a record. If it does, the submit is refused with an error on the code URL field naming the program it was submitted to. This is a hard block, with no way to submit past it.
- **A team's own repository is exempt.** A repository this team (or, in Lite, this project) already had approved here skips the check, so shipping the same prototype again keeps working. Any other match blocks, including a repository another team already shipped to FELLOWS FUND™.
- **If the unified database can't answer, the submit goes through.** A timeout, an error, or a missing setting is treated as "no record found". Nothing is stored about the check and it isn't run again later.
- **A required confirmation under the screenshot field**: "this is a screenshot of my project running, not of my code or a text editor." The server refuses a submit without it, every time, including when the screenshot is kept from an earlier draft or ship.
- Both checks apply to all four places a project is submitted: the application's project, a partner's own project, an accepted team's ship, and a Lite ship.
- One new optional setting for the unified field that holds the code URL, defaulting to `Code URL`.

## Capabilities

### New Capabilities

- `submission-checks`: the checks a project must pass at submit, beyond its fields being well-formed: that its repository hasn't already been shipped to a Hack Club program, and that the submitter confirmed what the screenshot shows.

### Modified Capabilities

None. `prototype-shipping` already says a ship's URL and screenshot rules match the application's project fields, and the ship-specific behavior added here (the exemption for a team's own repository) is specified in `submission-checks`.

## Impact

- **Unified lookup**: `src/lib/unified/lookup.ts` gains a lookup by repository beside the lookup by email. Same read-only token, base and table (`Approved Projects`, which has `Code URL` and the program-name rollup `YSWS–Name`).
- **Settings**: `src/lib/env.ts` and `.env.example` gain `UNIFIED_CODE_URL_FIELD`. `UNIFIED_PROGRAM_FIELD` is currently unset in `.env`; it needs to be set to `YSWS–Name` wherever the app runs for the error to name the program.
- **Server submit paths**: `src/lib/applications/service.ts`, `src/lib/teams/partner-project.ts`, `src/lib/prototypes/service.ts`, `src/lib/lite/ships.ts`, and the actions that call them.
- **Forms**: `src/components/apply/ScreenshotField.tsx` (shared by all four), `ApplyForm`, `PartnerProjectForm`, `ShipForm`, Lite `PackingTable`; shared rules in `src/lib/applications/shared.ts`.
- **External traffic**: one extra read-only Airtable request per project submit, with a 4-second limit. No writes to Airtable, no database migration.
- **Docs and tests**: `docs/airtable.md`, unit and integration tests beside the lookup and services, form tests, and the e2e specs that submit a project (they must tick the new confirmation).
