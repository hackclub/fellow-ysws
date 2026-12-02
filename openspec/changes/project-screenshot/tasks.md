# Tasks

## 1. Setup and config

- [x] 1.1 Add `sharp` and `@aws-sdk/client-s3` to `package.json`. Verify `npm install` succeeds and `node -e "require('sharp')"` loads on this machine.
- [x] 1.2 In `src/lib/env.ts`, add the optional `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` (url) and `R2_ENDPOINT` (url). Add them to `.env.example` with comments. Verify `npm run typecheck` passes and the env unit tests still pass.
- [x] 1.3 In `next.config.ts`, set `experimental.serverActions.bodySizeLimit: "10mb"` and `experimental.proxyClientMaxBodySize: "10mb"` (design §7). Verify `npm run build` passes.

## 2. Image pipeline and storage

- [x] 2.1 Create `src/lib/screenshots/process.ts`: size checks, magic-byte allowlist before decoding, sharp re-encode to WebP (rotate, at most 4000px, sRGB, no metadata, `limitInputPixels` 50 MP, first GIF frame), and the format cross-check, returning field-error messages (design §2). Add fixtures under `test/fixtures/screenshots/` and a unit test covering: PNG, JPEG with GPS EXIF (output has no EXIF), animated GIF (output is a still), AVIF, a 6000x3000 PNG (output is 4000x2000), SVG, HEIC (export hint), HTML renamed `.png`, truncated PNG, a file over 8 MB, an empty file, and a pixel bomb. Verify `npm test` passes.
- [x] 2.2 Create `src/lib/screenshots/store.ts` with `screenshotStoreConfig()`, `putScreenshot`, `deleteScreenshot` and `screenshotUrl` (design §3). Keys are `screenshots/<uuid>.webp`, with `ContentType: image/webp` and immutable `CacheControl`. Verify with a unit test that the keys are random UUIDs and never contain input data, that `screenshotUrl` joins `R2_PUBLIC_URL` without a double slash, and that the config is null when any required var is missing.
- [x] 2.3 Add an `r2` provider to `src/app/test-oauth/[provider]` that accepts S3 path-style `PUT`/`DELETE`/`GET` in memory and serves `GET` with `image/webp` and `nosniff`. Point `R2_ENDPOINT`, `R2_PUBLIC_URL` and the dummy credentials at it in `playwright.config.ts`. Verify that a store unit run against the dev server round-trips put, get and delete.

## 3. Founder submission

- [x] 3.1 In `src/lib/applications/shared.ts`, add `screenshotKey?: string` to `ProjectContent` and `PartnerProjectContent`, but not to the zod input schemas (design §1). Verify `npm run typecheck` passes.
- [x] 3.2 In `src/app/apply/actions.ts` and `submitApplication`, accept the `screenshot` `File | null`. After the YouTube check, resolve it: process and store a new file, or keep the key from the user's own live project application. Return "add a screenshot of your project" when there's neither, and the "uploads aren't available" error when storage isn't configured. Delete the just-stored key when the transaction refuses or throws (design §4). Verify in `service.int.test.ts` with the store mocked:
  - submit stores the key in content
  - a missing screenshot is refused
  - a bad video stores nothing
  - a team-changed refusal deletes the upload
  - resubmit without a file keeps the old key
  - resubmit with a file uses the new key and leaves the old row's key alone
  - a forged `screenshotKey` form value is ignored
  - aid needs no screenshot
- [x] 3.3 In `src/components/apply/ApplyForm.tsx`, add a required "Screenshot of your project" file input (`accept="image/png,image/jpeg,image/webp,image/avif,image/gif"`) on the project path only. Show the current screenshot with a "replace" option when there's one to keep, add a client-side type and size check for instant feedback, and show the field error. Verify in the browser that the form submits with a PNG, shows the server error for an SVG, and the aid path has no field.
- [x] 3.4 Update `e2e/helpers.ts::submitProject` to attach a PNG fixture with `setInputFiles`, and add an e2e case that a renamed non-image is refused. Verify `npm run test:e2e` passes.

## 4. Partner projects

- [x] 4.1 In `src/app/submissions/project-actions.ts`, `savePartnerProjectFromForm` and `savePartnerProject`, accept the screenshot, run the same pipeline after the Hackatime check, keep the key from the current draft when no file is sent, and delete the upload on refusal. Verify in the teams integration tests: save with a screenshot, re-save without a file keeps the key, re-save with a file replaces it, a locked team deletes the fresh upload, and an "everyone pays" submit freezes the key into `application_members.content_enc`.
- [x] 4.2 Make partner readiness require `screenshotKey` in the team view and the submit-time team check (design §5), and show "re-save your project with a screenshot" for older drafts. Verify with an integration test that a pre-change draft blocks the founder's submit, and that a re-save unblocks it.
- [x] 4.3 Add the screenshot input (with keep/replace) to the partner project form. Verify in the browser that a partner can save, re-save keeping the image, and replace it.

## 5. Admin view and Airtable

- [x] 5.1 On `src/app/admin/applications/[id]/page.tsx`, show each project's screenshot thumbnail linking to the full image (the founder's and each partner's), or "no screenshot submitted". Verify in the browser on an "everyone pays" application and on an older application.
- [x] 5.2 In `src/lib/airtable/fields.ts`, add a `screenshotUrl` input that emits `Screenshot: [{ url }]`. In `sync.ts`, pass `screenshotUrl(content.screenshotKey)` for founder and member candidates, and leave it out when there's no key or no `R2_PUBLIC_URL` (design §9). Verify in `sync.int.test.ts` that the posted records carry the Screenshot URL, that an older application syncs without it and isn't held back, and that the field mapping unit test covers both.
- [x] 5.3 In `docs/airtable.md`, move Screenshot from "Not filled" into the field mapping table. Verify the docs list matches `buildFields`.

## 6. Ops docs and integration check

- [ ] 6.1 In the README, document R2 setup: create the bucket, enable public access on a custom domain, add the `X-Content-Type-Options: nosniff` response header transform rule, create a scoped Object Read & Write token, set the env vars, and run a `curl -I` check (design §8). Update the public docs page if it lists what to submit. Verify by following the steps against a real bucket and confirming the headers with `curl -I`.
- [ ] 6.2 End-to-end check against the real bucket in a staging deploy: submit a project with a screenshot, invite it to interview, run the Airtable sync, and confirm the Screenshot attachment appears in the record. Verify `npm run lint`, `npm run typecheck` and `npm test` all pass.

## Workflow follow-up

- Archive the change once it has shipped and the staging Airtable check passes.
