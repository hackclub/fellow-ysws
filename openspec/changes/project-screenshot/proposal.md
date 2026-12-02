# Proposal

## Why

The YSWS Airtable table has a Screenshot field that the sync leaves empty today (`docs/airtable.md`). That's because the submission form never asks for one. Reviewers and YSWS need a picture of each shipped project. Anything applicants upload goes into storage that is publicly reachable, so the server has to guarantee that only real images it produced itself ever get stored.

## What Changes

- The founder's project form gets a required **screenshot of your project** upload. Aid applications don't change.
- On "everyone pays for themselves" teams, each partner's own project form gets the same required upload. The screenshot is saved with their draft and frozen onto the application at submit, like the rest of their project.
- The server is the only thing that writes to storage. It checks the uploaded bytes, accepts only PNG, JPEG, WebP, AVIF or GIF, re-encodes them as a fresh WebP with metadata stripped, and stores that in a public Cloudflare R2 bucket under a random key. Everything else is rejected, including SVG and HEIC.
- On a resubmit, or when a partner re-saves a draft, the current screenshot is kept unless a new one is uploaded.
- The admin application view shows each project's screenshot.
- The Airtable sync fills the Screenshot attachment field with the image's public URL.
- New optional R2 configuration. Without it, screenshot upload is unavailable and the form says so instead of failing silently.
- The request body limits for server actions and the proxy go up so that an image fits.
- **BREAKING (for in-flight teams):** partner drafts saved before this ships have no screenshot. Those partners must re-save their project before the founder can submit.

## Capabilities

### New Capabilities
- `project-screenshots`: uploading, validating, storing and showing a screenshot for each paying project (founder's and partners'), and passing it to the Airtable sync.

### Modified Capabilities
<!-- None in openspec/specs/ yet: no change has been archived, so the related in-flight capabilities (fund-application, partner-projects, application-review) have no main spec to modify. Screenshot behavior is specified on its own in project-screenshots. -->

## Impact

- **Code:** `src/lib/applications/shared.ts` (content types and validation), `src/lib/applications/service.ts` (`submitApplication`), `src/app/apply/actions.ts`, `src/components/apply/ApplyForm.tsx`, `src/lib/teams/partner-project.ts`, `src/app/submissions/project-actions.ts` with the partner project form, `src/lib/airtable/fields.ts` and `sync.ts`, the admin application page, and `src/lib/env.ts`.
- **New module:** `src/lib/screenshots/`, which handles image checks, re-encoding and R2 writes.
- **Dependencies:** `sharp` for decoding and re-encoding, and an S3-compatible client (`@aws-sdk/client-s3`) for R2.
- **Config:** `next.config.ts` (server action body size and proxy max body size), and new env vars `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` and `R2_PUBLIC_URL`.
- **Ops:** an R2 bucket with public access on a custom domain, plus an API token that can only write objects in that bucket.
- **Docs:** `docs/airtable.md` (Screenshot is now filled), the README and `.env.example` (R2 setup), and the public docs page if it lists what to submit.
