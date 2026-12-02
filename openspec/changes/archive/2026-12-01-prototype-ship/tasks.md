# Tasks

## 1. Data model

- [x] 1.1 Add `prototype_status` enum, `prototypes` and `prototype_reviews` tables with the checks from design §1 to `src/db/schema.ts`, generate the migration, and verify it applies cleanly to a fresh test DB (`npm run db:migrate` or the project's equivalent)
- [x] 1.2 Add encryption bindings for `content_enc`, `hackatime_id_enc`, `note_enc` and `justification_enc` on prototypes and reviews, and verify with an integration test that a ciphertext from one prototype or column doesn't decrypt under another's binding (alongside `src/db/plaintext.int.test.ts`)

## 2. Validation and hour crediting

- [x] 2.1 Add `PrototypeContent`, `PrototypeInput`, `validatePrototype()` and applicant/admin prototype status labels to `src/lib/applications/shared.ts`, reusing the code URL, playable URL and description rules, and verify with unit tests in `fields.test.ts` or a new `prototype.test.ts` (GitHub-only code URL, http(s) playable URL, 2000-char description, no `heardFrom` or video)
- [x] 2.2 Implement `creditPrototypeHours()` in `src/lib/prototypes/hours.ts` and verify with unit tests covering: same account and project (subtract), different project, different account with the same project name, aid (no application project), and logged below the snapshot (floored at 0)

## 3. Founder save and submit

- [x] 3.1 Implement `savePrototype()` in `src/lib/prototypes/service.ts` per design §4 (approved + not superseded + founder only, draft/needs_changes editable, Hackatime recheck, screenshot prepare and cleanup, optional submit), and verify with integration tests for each refusal (`not_accepted`, `not_founder`, `locked`, `screenshot_required`), keeping the screenshot on re-save, recomputing hours on re-save, and submit setting `submitted_at`
- [x] 3.2 Add `getPrototypeForApplication()` returning the decrypted view (content, hours, status, latest note) and verify a partner on the team can read status but gets no edit capability, in the same integration test file
- [x] 3.3 Add server actions (save draft, submit) in `src/app/submissions/prototype-actions.ts` that read the founder's Hackatime token like `project-actions.ts` does, and verify with an integration test that a partner's call is refused

## 4. Portal UI

- [x] 4.1 Build `PrototypeForm` in `src/components/submissions/` (project picker, code URL, playable URL, screenshot, description, Save draft / Submit for review, credited-hours line with overlap and a 0h warning, needs-changes note), and verify with a component test like `PartnerProjectForm.test.tsx` (missing-fields list, 0h warning, note shown)
- [x] 4.2 Render the founder's prototype section (form, under review, or shipped) and the partner status line in `src/app/submissions/page.tsx` under the `showProgram` gate, keeping the per-page `requireUser` guard, and verify manually that an `interview` application shows no section and an `approved` one does
- [x] 4.3 Describe prototype shipping (who ships, founder's hours only, overlap rule, review before sync) in `src/content/docs.tsx` and verify the public docs page renders the new section

## 5. Admin review

- [x] 5.1 Implement `decidePrototype()` (approve with justification / needs changes with note, conditional update on `submitted`, insert `prototype_reviews` row, `assertAdmin`) and verify with integration tests in `src/lib/admin/admin.int.test.ts` for both decisions, the required note and justification, `already_decided` on a double decide, and refusal for non-admins
- [x] 5.2 Extend `listApplications` into a mixed feed with a `type` filter (`project | aid | prototype`) and prototype statuses per design §6, excluding drafts, and verify with integration tests that filtering by prototype + submitted returns only those rows and that drafts never appear
- [x] 5.3 Update the admin list page to show prototype rows and the type/status filters, and verify manually that rows link to the prototype page
- [x] 5.4 Add `src/app/admin/prototypes/[id]/page.tsx` with its own `assertAdmin` guard: team and application link, fields, screenshot, logged/overlap/credited hours with both project names and the application snapshot, a 0h callout, review history, a review form (a `DecisionForm`-style component with Approve / Needs changes) and the Airtable record link. Verify with an e2e admin check that a non-admin is refused and an admin can approve

## 6. Airtable sync

- [x] 6.1 Add the `prototype` candidate kind to `syncReviewsToAirtable` (pending query, fields mapping, overlap justification line, record-id write-back, mailing-address hold-back, resync clearing) and include prototypes in `countPendingSync`. Verify with `src/lib/airtable/sync.int.test.ts` cases: approved prototype synced once, overlap text in the justification, draft/submitted/needs_changes not synced, missing address held back, resync re-pushes
- [x] 6.2 Make `buildFields` accept prototype content without `heardFrom` and verify in `src/lib/airtable/fields.test.ts`
- [x] 6.3 Document prototype records (when they sync, credited vs logged hours, overlap justification) in `docs/airtable.md` and verify it matches the field mapping in `fields.ts`

## 7. End-to-end

- [x] 7.1 Add an e2e journey in `e2e/` covering: accepted founder ships a prototype on the same Hackatime project → admin sees it in the feed → needs changes → founder resubmits → admin approves → sync creates one record with the overlap line. Verify it passes with `npx playwright test`
- [x] 7.2 Run the full unit, integration and e2e suites and verify they're green

## Workflow follow-up

- Land the `project-screenshot` change before applying this one, since it provides `ScreenshotField` and the screenshot pipeline.
- Archive the change after review.
