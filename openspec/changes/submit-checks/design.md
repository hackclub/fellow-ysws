# Design

## Context

Four server paths take a project with a code URL and a screenshot, and they share their building blocks:

| Path | Entry point | Draft saves? |
|---|---|---|
| Application project | `submitApplication` in `src/lib/applications/service.ts` | no |
| Partner's own project | `savePartnerProjectFromForm` in `src/lib/teams/partner-project.ts` | no (save is the only step) |
| Accepted team's ship | `saveShip` in `src/lib/prototypes/service.ts` | yes (`opts.submit`) |
| Lite ship | `saveLiteShip` in `src/lib/lite/ships.ts` | yes (`opts.submit`) |

All four validate the code URL with `projectFields.codeUrl` in `src/lib/applications/shared.ts`, which runs `normalizeCodeUrl` and stores the canonical `https://host/owner/repo`. All four forms render the shared `ScreenshotField`.

The unified database lookup (`src/lib/unified/lookup.ts`) already exists for the newcomer check. It reads one table by email with a read-only token and a 4-second timeout, and can read a program name from a text, lookup or rollup cell (`programName`). Checked against the live base: the configured table is `Approved Projects`, which has `Code URL` (url) and `YSWS–Name` (rollup of the program's name; the dash is an en dash). `YSWS` itself is a linked-record field and returns record ids. `UNIFIED_PROGRAM_FIELD` is unset in the local `.env`.

Project content (including the code URL) is stored encrypted, so the app can't query its own database by repository. It can decrypt one team's own rows.

## Goals / Non-Goals

**Goals:**
- Refuse a repository that's already in the unified database, at every place a project is submitted.
- Keep repeat ships of a team's own prototype working.
- Never let an Airtable outage stop a submit.
- Make the screenshot confirmation impossible to skip by going around the form.

**Non-Goals:**
- Recording that a check didn't run, or rechecking at review time. Decided: an unanswered check lets the submit through, unmarked.
- Checking the `Eliminated Projects` table, the playable URL, or `Archive - Code URL`.
- Catching renamed repositories, forks, or the same code pushed to a new repository.
- Judging the screenshot itself (no image analysis).
- A good/bad example image beside the screenshot field. It was discussed and not confirmed; it can follow separately.
- Storing the confirmation. It's checked at submit and not kept, so there's no migration.

## Decisions

### One lookup function beside `lookupPerson`
Add `lookupRepo(codeUrl)` to `src/lib/unified/lookup.ts`, returning `{ result: "clear" | "taken" | "unavailable"; program: string | null }`. It reuses `unifiedConfig()`, the timeout, `cache: "no-store"` and `programName`. `unifiedConfig()` gains `codeUrlField` from a new `UNIFIED_CODE_URL_FIELD` (default `Code URL`, same no-braces rule as the program field).

Callers treat `unavailable` exactly like `clear`. The three-way result is kept so tests and callers can tell them apart, and so a later change could mark unchecked submissions without touching the lookup.

*Alternative considered:* a separate module with its own settings. Rejected: it's the same base, table and token.

### Two-step matching: loose fetch, exact compare
Airtable formulas can't normalize a URL the way `normalizeCodeUrl` does, and the unified table holds URLs in many spellings. So:

1. Fetch candidates with `filterByFormula: FIND('<host>/<owner>/<repo>', LOWER({Code URL})) > 0`, where the needle is the submitted canonical URL without its scheme, lowercased, with `\` and `'` escaped as `emailFormula` does. Ask for the code URL and program fields only, `pageSize=100`, one page.
2. Run each candidate's code URL through `normalizeCodeUrl`, lowercase it, and compare with the lowercased submitted URL. The first exact match is the answer. Candidates that don't normalize (not a repository URL) are ignored.

This makes `you/app` not match `you/app-2`, and makes `.git`, trailing slashes, `www.`, `http` and sub-pages match. Comparison is case-insensitive on every host: GitHub and Codeberg treat owner and repository names that way, and on GitLab it errs toward blocking, which is the direction asked for.

A needle-based fetch can return more than 100 rows only when over 100 approved projects share that prefix; in that case a true match past the first page is missed. Accepted: it's far beyond what the data holds, and paging would add requests to every submit.

*Alternative considered:* exact equality in the formula with several spellings OR'd together. Rejected: it misses sub-page URLs and whatever spelling wasn't anticipated.

### Where the check runs in each path
After field validation and before any upload or transaction, so a refused submit uploads nothing and holds no lock:

- `submitApplication`: for `kind === "project"`, right after `validateApplication`.
- `savePartnerProjectFromForm`: right after `validatePartnerProject`.
- `saveShip` and `saveLiteShip`: after `validateShip`, only when `opts.submit`.

The error goes on the existing `codeUrl` key of each path's error type, so every form already shows it under the right field.

It's placed before the Hackatime and YouTube reads in the application path so the cheapest refusal comes first. The lookup adds at most 4 seconds to a submit when Airtable is slow.

### The exemption is by the team's own approved repositories
Before calling `lookupRepo`, each ship path collects the canonical code URLs this team already had approved here and skips the lookup when the submitted one is among them (case-insensitive):

- `saveShip`: the accepted application's project (`ProjectContent.codeUrl`, absent for aid), each partner's own project on that application, and every earlier ship of the application with status `approved`.
- `saveLiteShip`: earlier `approved` ships of the same Lite project.
- `submitApplication` and `savePartnerProjectFromForm`: no exemption. Nothing of theirs is in the unified database yet at that point.

These are the rows that sync to Airtable and so can come back as a match against the team itself. Decrypting a handful of the team's own rows is cheap, and `saveShip` already loads the application.

*Alternative considered:* ignore any match whose program is this one. Rejected: it would let one team submit another team's approved repository, and it depends on the program's name in Airtable matching a string in the app.

### The error message
In the site's lowercase voice, built in one place and reused by all four paths:

- With a program: `this project was already submitted to <program>. submit something you haven't shipped to a hack club program`
- Without: `this project was already submitted to another hack club program. submit something you haven't shipped before`

The program name comes from Airtable, so it's rendered as text (React escapes it) and is already capped at 80 characters by `programName`.

### The screenshot confirmation is an input the server requires, not stored
`ScreenshotField` renders the checkbox under the file input and takes `confirmed` / `onConfirm` props plus a `confirmError`. Each form keeps it in local state, starting `false` on every mount, and sends it with the submit. The fixed wording lives in one exported constant next to the screenshot messages in `src/lib/screenshots/upload.ts`, with the error `confirm that your screenshot shows your project running`.

Server side, each path takes the confirmation as an argument and refuses when it isn't `true`:

- `submitApplication` (project kind) and `savePartnerProjectFromForm`: always.
- `saveShip` and `saveLiteShip`: only when `opts.submit`.

The error uses a new `screenshotConfirm` key on `FieldErrors`, `PartnerProjectErrors` and `ShipErrors`, so it shows at the checkbox and not at the file input. `missingItems` gains "the screenshot confirmation" for the application form's disabled-button hint; the other three forms disable submit the same way they already do for their own required fields.

*Alternative considered:* add the confirmation to the zod schemas. Rejected for ships, where the same schema validates draft saves that must not require it; a plain argument check keeps all four paths alike.

*Alternative considered:* store it in the content like the aid acknowledgements. Rejected: nothing reads it later, and it would change the encrypted content shape for four record types.

### Settings and rollout
- `UNIFIED_CODE_URL_FIELD` is optional with a default, so the check turns on wherever the unified lookup is already configured, with no deploy-time step.
- `UNIFIED_PROGRAM_FIELD` should be set to `YSWS–Name` in each environment so errors name the program. This also makes the existing apply-before-sign-in notice name a program, which is what that setting was for. Until it's set, the nameless message is shown.
- The token needs no new scope: it already reads this table.
- Rollback is removing the calls; there's no schema or data to undo.

## Risks / Trade-offs

- **A legitimately continued project is refused.** Someone who shipped v1 elsewhere and kept building can't submit that repository. → Decided as a hard block. The error tells them to submit something not shipped before.
- **A Lite participant applies to FELLOWS FUND™ with their Lite repository.** If Lite ships reach the unified database, that repository is refused at application, because the application path has no exemption. → Flagged below as an open question; the spec as written blocks it.
- **Outage lets duplicates through.** → Accepted by decision. Reviewers still see the project, and the unified base flags duplicates on its side (`Override Duplicate Justification`).
- **Airtable rate limit (5 requests/second per base) on deadline day.** A burst of submits could hit it; a 429 counts as "unavailable" and lets the submit through. → Same accepted outcome as an outage.
- **Up to 4 seconds added to a submit when Airtable is slow.** → Bounded by the timeout; the check runs once per submit and never on draft saves.
- **A checkbox is easy to tick without reading.** → It still makes the rule explicit at the moment of upload and gives reviewers a clear basis for "needs changes". Example images are left for a follow-up.
- **Existing e2e flows break until they tick the box.** → Covered in tasks: the shared helpers that submit a project are updated in the same group as the form change.

## Open Questions

- Should someone who shipped a repository in Lite be able to apply to FELLOWS FUND™ with it? As specified, it's refused if Lite's approved ships are in the unified database. If it should be allowed, the application path needs an exemption for the applicant's own approved Lite repositories. This doesn't change anything else in the plan.
