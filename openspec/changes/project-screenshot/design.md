# Design

## Context

- **Founder submit.** `submitAction` (`src/app/apply/actions.ts`) builds `ApplicationInput` from `FormData` and calls `submitApplication` (`src/lib/applications/service.ts`). That function validates the input, checks Hackatime, checks the YouTube video, and then runs one transaction. The transaction can still refuse the submission, for example when the team changed. A resubmit inserts a new row and marks the live one superseded. Nothing is edited in place.
- **Partner draft.** `savePartnerProjectAction` → `savePartnerProjectFromForm` (validate, then Hackatime) → `savePartnerProject`, which writes `team_members.project_enc`. `lockForApplication` copies that content into `application_members.content_enc` when the founder submits.
- **Content is encrypted.** All project content lives encrypted in `content_enc` / `project_enc`. `ProjectContent` and `PartnerProjectContent` are both built from the shared `projectFields`.
- **Airtable fields.** `buildFields` (`src/lib/airtable/fields.ts`) maps content to Airtable fields and drops null/empty values.
- **Body limits.** The server action body limit defaults to 1 MB. `src/proxy.ts` exists, so `proxyClientMaxBodySize` (default 10 MB) applies too.
- **External fakes for tests.** External services are faked in-app under `/test-oauth/[provider]`. Playwright points `AIRTABLE_API_URL` there.
- **Applying CSS.** Any pending design-system work applies to the new form field, so it follows the existing form field patterns in `ApplyForm`.

## Goals / Non-Goals

**Goals:**
- One shared server-side pipeline (check, re-encode, store) used by both the founder and partner paths.
- Make it structurally impossible to store anything except an image the server encoded itself.
- No new plaintext columns. The screenshot key travels inside the existing encrypted content.

**Non-Goals:**
- Garbage-collecting screenshots that were replaced but may still be referenced (see Decision 6).
- Backfilling screenshots for existing applications or Airtable records.
- Image cropping or editing UI. Multiple screenshots per project.
- Serving images through the app. R2 serves them directly.

## Decisions

### 1. `screenshotKey` lives in the project content
Add `screenshotKey?: string` to `ProjectContent` and `PartnerProjectContent`. It's optional in the type because older rows don't have it, and required by the submit and save paths. It is **not** part of the zod `projectFields` input schema: the browser never supplies a key. The service sets it after it stores or resolves the image.

*Alternative considered:* a plaintext `screenshot_key` column. That would make orphan cleanup queryable, but it adds a schema migration and a column per table for a value that the encrypted content already carries well. Not worth it while we don't delete replaced images.

### 2. Image pipeline: magic-byte gate, then sharp re-encode
`src/lib/screenshots/process.ts` takes a `File`:
1. Reject if `size === 0` or `size > 8 MB`, before reading the bytes.
2. Read the bytes and check the leading signature against an explicit allowlist: PNG (`89 50 4E 47`), JPEG (`FF D8 FF`), GIF (`GIF87a`/`GIF89a`), WebP (`RIFF....WEBP`), AVIF (`....ftypavif` / `ftypavis`). **This gate must run before sharp sees the bytes.** libvips' prebuilt loaders also read SVG (librsvg), TIFF and others. The magic-byte gate is what keeps those loaders unreachable, so we don't depend on the declared MIME type or the file name.
3. Run `sharp(buf, { limitInputPixels: 50_000_000, animated: false, failOn: "error" })`, then `.rotate()` (applies EXIF orientation before the metadata is dropped), then `.resize(4000, 4000, { fit: "inside", withoutEnlargement: true })`, then `.toColourspace("srgb").webp({ quality: 85 })`. Sharp omits metadata by default, so we don't call `withMetadata`.
4. Cross-check that `metadata().format` agrees with the gate: `png`, `jpeg`, `gif`, `webp`, or `heif` with `compression: "av1"`. HEIC shows up as `heif`/`hevc`. Its signature is `ftypheic`, so it's already refused at step 2 with the "export as PNG or JPEG" message.

Errors come back as field errors. Nothing throws to the user.

*Alternative considered:* checking the browser's `File.type` and storing the original bytes. Rejected because the type comes from the browser and a polyglot file passes any signature-only check. Re-encoding is the guarantee.

### 3. Storage: R2 via the S3 API, behind a tiny interface
`src/lib/screenshots/store.ts` exports `putScreenshot(bytes): Promise<key>`, `deleteScreenshot(key)` and `screenshotUrl(key)`. It uses `@aws-sdk/client-s3` against `R2_ENDPOINT` (default `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`, with `forcePathStyle: true`). Keys look like `screenshots/<crypto.randomUUID()>.webp`. Objects are written with `ContentType: image/webp` and `CacheControl: public, max-age=31536000, immutable`. Keys are never reused, so immutable caching is safe.

New optional env vars: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` and `R2_ENDPOINT`. `screenshotStoreConfig()` returns null unless all the required ones are set, the same pattern as `airtableConfig()`. When it's null, both form paths refuse with the "uploads aren't available" message.

*Alternative considered:* the Cloudflare Workers R2 binding. Not available, because this app isn't on Workers.

### 4. Order: everything else first, image last, delete on refusal
**Founder:** validate → Hackatime → YouTube → resolve the screenshot → transaction. "Resolve" means either:
- a new file was uploaded: process and store it, and remember the key as `uploaded`, or
- no file: take `screenshotKey` from the user's own live application, read inside `submitApplication`, which already looks up `live`. Only a `kind = "project"` live application counts.

If the transaction refuses (team changed, etc.) or throws, `deleteScreenshot(uploaded)` runs in a `finally`-style guard. The delete is best effort and only logged on failure.

**Partner:** the same order inside `savePartnerProjectFromForm`. "Keep" comes from the partner's current draft, which `savePartnerProject` reads inside its transaction. If keep is chosen and there's no previous screenshot, it returns a screenshot field error.

The form sends `screenshot` (a `File`). The service reads it as `File | null`, treating an empty file part (no file picked) as null.

### 5. Partner readiness includes a screenshot
Wherever a partner's project counts as "saved / ready" (team view and the submit-time team check), it now also requires `content.screenshotKey`. Drafts saved before this change don't have one, so those partners show as "re-save your project with a screenshot", and the founder's submit is blocked by the existing not-ready path.

### 6. Never delete a screenshot that was replaced
A partner's draft key gets frozen onto a submitted application, and a founder's kept key is shared between the superseded row and its replacement. Without a queryable reference list, deleting the "previous" image on replace could break an image a submitted application still points to. We only delete what this same request just uploaded and failed to use. Replaced-but-unreferenced images become orphans. They're small, public by design, and can be swept later by decrypting references if it ever matters.

This reverses the earlier exploration idea of "delete the old file on partner re-save". It was dropped because of the frozen-copy case above.

### 7. Body limits
In `next.config.ts`, set `experimental.serverActions.bodySizeLimit: "10mb"` and `experimental.proxyClientMaxBodySize: "10mb"` (explicit, matching the default). That leaves room for an 8 MB image plus the form fields. The 8 MB check in step 2 is what gives users a clear message; the 10 MB limit is only a backstop.

### 8. Response headers on the public domain
R2 objects can't carry arbitrary response headers. `X-Content-Type-Options: nosniff` is added with a Cloudflare Response Header Transform Rule on the custom domain, documented in the README setup steps. The bucket's write token is an R2 "Object Read & Write" token scoped to that one bucket.

### 9. Airtable
`buildFields` gets a `screenshotUrl: string | null` input. When it's set, it emits `Screenshot: [{ url }]`. The sync builds that URL with `screenshotUrl(content.screenshotKey)` for both founder and member candidates. `R2_PUBLIC_URL` is needed for this even when uploads themselves aren't configured. If it's missing, the field is left out.

### 10. Tests
- **Unit:** the process pipeline with fixture files: PNG, JPEG with GPS EXIF, animated GIF, AVIF, SVG, HEIC, HTML renamed to `.png`, a truncated PNG, an oversized file, and a decompression-bomb PNG.
- **Integration:** `vi.mock` the store module with an in-memory double. Covers submit, resubmit keep/replace, a forged key, delete on team-changed refusal, the partner frozen copy, and sync emitting `Screenshot`.
- **E2E:** add an `r2` provider to `/test-oauth/[provider]` that accepts S3 path-style `PUT`/`DELETE`, and point `R2_ENDPOINT` and `R2_PUBLIC_URL` there in `playwright.config.ts`. `submitProject` uses `setInputFiles` with a small PNG fixture.

## Risks / Trade-offs

- **[Risk] sharp native binary missing on the deploy platform** → sharp ships prebuilt binaries for linux-x64/arm64 (glibc and musl). Verify the image build installs the right one, and fail the build rather than at runtime.
- **[Risk] Large uploads tie up memory** → each request holds at most 8 MB of input plus the decoded pixels, capped by `limitInputPixels` at 50 MP. Acceptable for this traffic level.
- **[Risk] Orphaned objects after replacements** → accepted (Decision 6). Storage cost is negligible.
- **[Risk] Partners mid-flow when this ships** → their drafts need a re-save. The team view tells them exactly that.
- **[Trade-off] Public URLs** → anyone with a link can view a screenshot. Accepted because screenshots aren't private, and random keys prevent enumeration.
- **[Risk] Airtable can't fetch the URL** (domain misconfigured) → Airtable silently leaves the attachment empty. Mitigation: a README check step (`curl -I` the public URL) during setup.

## Migration Plan

1. Create the R2 bucket, the custom domain, the transform rule and the scoped token. Set the env vars.
2. Deploy. No DB migration is needed.
3. Rollback: revert the deploy. Applications submitted in the meantime keep `screenshotKey` inside their encrypted content, and the older code ignores the unknown property.
