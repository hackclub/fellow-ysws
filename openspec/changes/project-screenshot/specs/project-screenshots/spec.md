# Spec Delta

## Purpose

Gives every paying project a screenshot that reviewers can see and that the Airtable sync can pass to YSWS. Only images the server has checked and produced itself are stored.

## ADDED Requirements

### Requirement: Founder uploads a project screenshot
A project application SHALL require a screenshot of the project, labelled "Screenshot of your project", uploaded with the form at submit. Aid applications SHALL NOT ask for a screenshot.

#### Scenario: Submit with a screenshot
- **WHEN** a founder fills in the project form, attaches a PNG screenshot and submits
- **THEN** the application is stored with that screenshot

#### Scenario: Missing screenshot
- **WHEN** a founder submits a project application with no screenshot and no previous screenshot to keep
- **THEN** the submission is refused with "add a screenshot of your project" on the screenshot field, and nothing is stored

#### Scenario: Aid application
- **WHEN** an applicant fills in the aid form
- **THEN** there is no screenshot field, and the application submits without one

### Requirement: Partner uploads their own screenshot
On an "everyone pays for themselves" team, a partner's project form SHALL require a screenshot of their own project, uploaded with the form when they save. The founder SHALL NOT be able to submit while any partner's saved project lacks a screenshot.

#### Scenario: Partner saves with a screenshot
- **WHEN** a partner fills in their project form, attaches a JPEG screenshot and saves
- **THEN** the project and screenshot are saved, and the partner shows as ready

#### Scenario: Draft from before screenshots
- **WHEN** a partner's project was saved before screenshots were required
- **THEN** the partner is shown as needing to re-save with a screenshot, and the founder's submit is blocked until they do

#### Scenario: Frozen at submit
- **WHEN** the founder submits an "everyone pays" application
- **THEN** each partner's screenshot at that moment is stored on the application with the rest of their project, and later re-saves don't change it

### Requirement: Only checked images are accepted
The server SHALL accept an upload only if its bytes decode as PNG, JPEG, WebP, AVIF or GIF, whatever the file name or declared type says. Uploads over 8 MB, over 50 megapixels, empty, or that fail to decode SHALL be refused with a message naming the accepted formats. SVG and HEIC SHALL be refused.

#### Scenario: Renamed non-image
- **WHEN** an applicant uploads an HTML file renamed to `shot.png`
- **THEN** the submission is refused with "upload a png, jpeg, webp, avif or gif screenshot", and nothing is stored

#### Scenario: SVG
- **WHEN** an applicant uploads a valid SVG image
- **THEN** it is refused with the same message

#### Scenario: HEIC
- **WHEN** an applicant uploads a HEIC photo
- **THEN** it is refused with a message suggesting they export it as PNG or JPEG

#### Scenario: Too large
- **WHEN** an applicant uploads a 12 MB PNG
- **THEN** it is refused with "keep your screenshot under 8 MB"

#### Scenario: Corrupt image
- **WHEN** an applicant uploads a file that starts with a PNG signature but doesn't decode
- **THEN** it is refused, and nothing is stored

### Requirement: Stored screenshots are server-made images
The system SHALL never store an uploaded file as-is. It SHALL store a new WebP image re-encoded from the decoded pixels, with all metadata (EXIF, GPS, color profiles beyond sRGB) removed, at most 4000 px on its longest side, and served with an image content type. Only the server SHALL hold credentials that can write to storage.

#### Scenario: Location metadata removed
- **WHEN** an applicant uploads a JPEG photo that has GPS coordinates in its EXIF data
- **THEN** the stored image contains no EXIF or GPS data

#### Scenario: Large image scaled down
- **WHEN** an applicant uploads a 6000 x 3000 PNG
- **THEN** the stored image is 4000 x 2000

#### Scenario: Animated GIF
- **WHEN** an applicant uploads an animated GIF
- **THEN** the stored image is a still WebP of its first frame

#### Scenario: Served as an image
- **WHEN** anyone fetches a stored screenshot's public URL
- **THEN** the response has content type `image/webp` and `X-Content-Type-Options: nosniff`

### Requirement: Screenshot URLs are public but unguessable
Each stored screenshot SHALL be publicly readable at a URL whose path is a random identifier unrelated to the applicant, application or team. The application SHALL record only the storage key, and SHALL build the URL from the configured public base URL when it is needed.

#### Scenario: No identifying path
- **WHEN** a screenshot is stored for an application
- **THEN** its URL contains no application id, user id, name or project name

#### Scenario: Public domain changes
- **WHEN** the configured public base URL is changed
- **THEN** existing screenshots are shown and synced under the new base URL without rewriting stored applications

### Requirement: Previous screenshot kept by default
When a founder resubmits, or a partner re-saves their project, the form SHALL show the current screenshot and keep it unless a new file is uploaded. A kept screenshot SHALL come only from that same person's own previous application or draft, never from a key the browser sends.

#### Scenario: Resubmit without a new image
- **WHEN** a founder whose application was marked "Needs changes" resubmits with only the description changed and no new file
- **THEN** the new application uses the previous application's screenshot

#### Scenario: Replace on resubmit
- **WHEN** a founder resubmits with a new file attached
- **THEN** the new application uses the new screenshot, and the earlier application still shows the old one

#### Scenario: Forged key
- **WHEN** a request names another applicant's screenshot key
- **THEN** the key is ignored, and the submission is treated as having no screenshot unless the user has their own previous one

### Requirement: Failed submissions leave nothing behind
If a screenshot was stored and the submission or save then fails, the system SHALL delete that just-stored screenshot. Screenshots that any submitted application refers to SHALL NOT be deleted.

#### Scenario: Submit fails after upload
- **WHEN** a screenshot is stored and the submission is then refused because the team changed
- **THEN** the stored screenshot is deleted, and the founder sees the team-changed message

#### Scenario: Partner replaces after "Needs changes"
- **WHEN** a partner whose submitted project had screenshot A re-saves with screenshot B
- **THEN** the earlier application still shows screenshot A

### Requirement: Screenshot validation happens before storage
The system SHALL run every other form check (fields, Hackatime, video) before storing a screenshot, so a submission refused for another reason stores nothing.

#### Scenario: Bad video link
- **WHEN** a founder attaches a valid screenshot but their YouTube video can't be found
- **THEN** the submission is refused for the video, and no screenshot is stored

### Requirement: Admins see screenshots
The admin application view SHALL show each project's screenshot (the founder's, and each partner's on "everyone pays" applications), linking to the full-size image. Applications from before screenshots SHALL show that none was submitted.

#### Scenario: Everyone-pays application
- **WHEN** an admin opens an "everyone pays" application with two partners
- **THEN** three screenshots are shown, one beside each project

#### Scenario: Older application
- **WHEN** an admin opens an application submitted before screenshots existed
- **THEN** the screenshot area says "no screenshot submitted"

### Requirement: Screenshot synced to Airtable
Each Airtable record the sync creates SHALL fill the Screenshot attachment field with the public URL of that record's project screenshot. A project without a screenshot SHALL be synced with the field left empty and SHALL NOT be held back.

#### Scenario: Sync with a screenshot
- **WHEN** an application with a screenshot is invited to interview and the sync runs
- **THEN** the Airtable record's Screenshot field contains that image

#### Scenario: Older application without one
- **WHEN** an application from before screenshots is synced
- **THEN** its record is created with Screenshot empty

### Requirement: Screenshots need storage configured
When screenshot storage isn't configured, the project and partner forms SHALL refuse to submit or save, with a message that uploads are unavailable right now. Nothing else in the app SHALL fail because storage isn't configured.

#### Scenario: Storage not configured
- **WHEN** the R2 settings are missing and a founder submits a project application
- **THEN** the submission is refused with "screenshot uploads aren't available right now, try again later"
