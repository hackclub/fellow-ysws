# Proposal

## Why

Once a team is accepted into FELLOWS FUND™, nothing captures the prototype they build in the program. The only shipped project the app knows about is the one used to pay the 2 hours™ application fee. Accepted teams need a way to ship their full prototype, the reviewer needs to review it in the same admin feed as applications, and approved prototypes need to reach the YSWS Airtable table through the existing sync.

## What Changes

- New **prototype ship** for accepted teams: one prototype per team, submitted by the founder from the applicant portal. Only applications with status `approved` (accepted after the interview), both project and aid, can ship. Partners see the prototype's status but can't edit it.
- The prototype form has the same project fields as a shipped project on the application, without the video or "how'd you hear about us": Hackatime project, code URL, playable URL, screenshot, description. Saving rechecks the founder's hours on Hackatime.
- **Hours are not double-counted.** If the prototype uses the same Hackatime project (same account and project name) as the founder's application project, only the hours logged beyond the application's snapshot are credited. There's no minimum for credited hours, so 0 is allowed and shown prominently to the reviewer.
- **Review before sync.** A submitted prototype is locked and shows up in the admin feed. The reviewer can **Approve** it, which queues it for Airtable, or mark it **Needs changes** with a note, which reopens it for the founder. There's no reject.
- The admin applications list becomes a mixed feed with prototype rows, a "Prototype" type filter and prototype statuses. Each prototype has its own admin page with the content, the hours breakdown (logged, overlapping, credited) and the review form.
- The Airtable sync also creates one record per approved prototype in the same YSWS table, with the same fields, credited hours as the capped hours, and a justification line that names any overlap with the application. Records are create-only and the mailing-address hold-back applies, same as today.

## Capabilities

### New Capabilities
- `prototype-shipping`: accepted teams shipping their prototype: who can ship, the form and its validation, hour crediting with overlap subtraction, the submit/review lifecycle (approve, needs changes), the admin feed and detail view, and syncing approved prototypes to Airtable.

### Modified Capabilities
<!-- None: there are no main specs under openspec/specs/ yet. The application-review behavior this touches (admin list, Airtable sync) still lives in unarchived changes, so the new behavior is specified in prototype-shipping. -->

## Impact

- **Database:** a new `prototypes` table (one row per application), a `prototype_status` enum, and a migration. Content, Hackatime id, review note and justification are encrypted with their own bindings.
- **Server:** a new `src/lib/prototypes/` service (save/submit, review, view), reusing `validatePartnerProject`-style validation from `src/lib/applications/shared.ts`, Hackatime lookups from `src/lib/hackatime`, and screenshot handling from `src/lib/screenshots/`. `src/lib/admin/service.ts` (`listApplications` feed and filters), `src/lib/airtable/sync.ts` (third candidate kind), `src/lib/airtable/fields.ts` (justification text).
- **UI:** a founder-only prototype form and status in the applicant portal (`src/app/submissions/page.tsx`, near `ProgramSection`), new server actions, prototype rows and a filter in the admin list, a new admin prototype page with a review form, and a pending-sync count that includes prototypes.
- **Docs:** `docs/airtable.md` and the public docs (`src/content/docs.tsx`) describe prototype ships.
- **Tests:** unit tests for validation and hour crediting, integration tests for the prototype service, review and sync, and an e2e journey (accepted → ship → needs changes → resubmit → approve → sync).
- **Depends on:** the in-progress `project-screenshot` change for `ScreenshotField` and the R2 screenshot pipeline.
