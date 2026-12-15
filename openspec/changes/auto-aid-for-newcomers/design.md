# Design

## Context

See proposal.md for the motivation. What the code does today:

- An application is `kind = 'project'` (fee paid in Hackatime hours) or `kind = 'aid'` (no fee). The founder picks aid with a checkbox on the apply form, writes `aidReason` and ticks three acknowledgements (`src/lib/applications/shared.ts`, `aidSchema`).
- Aid is once per Hack Club identity: `aid_claims` holds a keyed hash, checked by `aidAllowed` in `src/lib/applications/service.ts`.
- An aid application already covers the whole team: partners are recorded in `application_members` and nobody pays.
- Team membership is frozen at submit inside one transaction (`teamForSubmit`, `lockForApplication`), and the form carries a team `version` so a stale form is refused.
- The email comes from Hack Club Auth at sign-in and lives only inside the encrypted `users.pii_enc`. It can be null.
- The one Airtable integration (`src/lib/airtable/sync.ts`) is admin-triggered and write-only, with its own token and a 20s timeout. Tests reach it through a fake at `airtable.test` and a mock under `src/app/test-oauth/`.

## Goals / Non-Goals

**Goals:**

- One small lookup module with three outcomes: new, known, unavailable.
- No network call inside the submit transaction.
- With the unified database unset or down, nothing about today's flow changes.

**Non-Goals:**

- Re-checking people after their first stored result.
- Backfilling results for everyone already in `users`; they are checked the next time they come through the flow.
- Changing how aid applications are reviewed, synced or counted in the funnel.

## Decisions

### 1. Three-outcome lookup, kept apart from the YSWS sync

A new module (`src/lib/unified/lookup.ts`) exports one function that takes an email and returns `"new" | "known" | "unavailable"`. It sends a single `GET /v0/{base}/{table}` with `filterByFormula`, `maxRecords=1` and only the email field requested.

- `"known"`: HTTP 200 with at least one record.
- `"new"`: HTTP 200 with a well-formed, empty `records` array.
- `"unavailable"`: everything else, including a thrown fetch, a timeout, a non-200, a body without a `records` array, a null email, or missing configuration.

Only a positively confirmed empty result is "new". The alternative, treating any non-match as new, would turn an Airtable outage into aid for everyone.

The timeout is 4 seconds: this runs on the sign-in path, where the sync's 20 seconds would be felt.

It does not reuse `airtableConfig()`. That token can write to the YSWS table, and the two bases have different owners and lifetimes.

### 2. Configuration

New optional variables in `src/lib/env.ts`, with the same blank-means-unset handling as the others:

- `UNIFIED_PAT_TOKEN`: read-only token.
- `UNIFIED_APP_NAME`: base id.
- `UNIFIED_TABLE_NAME`: table id or name.
- `UNIFIED_EMAIL_FIELD`: field to match on, default `Email`.

The request goes to the existing `AIRTABLE_API_URL`, so tests point both integrations at the same fake host. The lookup is off unless the token, base and table are all set.

### 3. Formula escaping

The email is trimmed and lowercased, then placed in `LOWER(TRIM({<field>})) = '<email>'` with backslashes and single quotes escaped. The field name comes from configuration, not user input, and is rejected at startup if it contains `{` or `}`. An email is user-controlled text going into a formula, so an unescaped quote could widen the match to other people's records.

### 4. Result stored on `users`

Two nullable columns: `newcomer` (boolean) and `newcomer_checked_at` (timestamp), with a check constraint that both are null or both are set. Null means "not known yet", which is the same as "not new" for eligibility.

It lives on `users` and not on the application because the result is about a person, is needed for partners who never submit anything themselves, and must survive resubmissions. A boolean and a timestamp are not PII, so they stay in plaintext like the other operational columns.

### 5. When the lookup runs

One helper, `ensureNewcomerChecked(userId)`: if the user has no stored result, look up their email and store the outcome unless it is unavailable. The write is `UPDATE ... WHERE newcomer_checked_at IS NULL`, so two concurrent checks cannot overwrite each other.

It is called, each time wrapped so a failure cannot surface:

- at the end of `finishHackClub`, after the session is created;
- when the apply page loads;
- when a signed-in person loads the join page or the submissions portal.

Sign-in covers new people. The page loads are the retry for a failed lookup and the first check for people who signed in before this shipped. The alternative of a background job was rejected: the app has no queue for it besides the Slack worker, and the page-load retry is enough.

### 6. Eligibility is computed from stored results, twice

`teamNewcomers(conn, userIds)` reads the stored results for a set of members and returns the ids that are new. The team is eligible when that list is non-empty.

- **Page load**: `getApplicantState` gains `autoAid: boolean`, computed from the founder's current team (or the founder alone), and `newcomer` for the founder's own result. `TeamView` gains `autoAid` too, so the form follows the team as it changes on the page: it uses the team's value when there is a team and the founder's own result when there is none.
- **Submit**: `submitApplication` computes it before validation, to pick the schema, and again inside the transaction from the members `teamForSubmit` returns. If the form said automatic and the transaction says not eligible, it returns the existing team-changed error and writes nothing.

An aid submission with no reason from a team that is not eligible is checked against the team version before validation. If the form is stale, the founder gets the team-changed error (and the current team back) instead of a list of missing fields.

The server decides the basis; the form does not post it. A posted "automatic" flag would let anyone skip the reason by editing the request.

### 7. Recording the basis

- `applications.aid_basis`: enum `automatic | self_reported`, null for project applications. A check constraint ties it to `kind = 'aid'`. Existing aid rows are backfilled to `self_reported` in the migration.
- `application_members.newcomer`: boolean, default false, snapshotted in `lockForApplication`. This is what the admin view names, so it stays correct even though stored results never change today.
- `AidContent` gains optional `aidReason` and optional acknowledgement fields for the automatic case. `validateApplication` takes an `autoAid` flag and uses a second schema that requires only the video, `heardFrom` and the video acknowledgement.

A separate `kind = 'auto_aid'` was considered and rejected: every place that branches on `kind` (the hours constraint, Airtable sync, funnel split, letters) would need a third case for something that behaves identically to aid after submission.

### 8. The one-request rule

Automatic aid skips the `aid_claims` check and does not insert a claim. The claim exists to stop repeat self-reported requests; automatic aid is a verified fact, not a request. So a team with a new member that is cut can reapply with automatic aid, where a self-reported aid applicant must come back with a project.

### 9. Apply form

When `autoAid` is true, the aid checkbox is on by default and its explainer says the fee is waived because someone on the team is new to Hack Club. The aid reason step and the two aid-specific acknowledgements are not rendered. Unticking it shows the project path as usual. When `autoAid` is false the form is unchanged.

Because eligibility depends on the team, a partner joining or leaving changes it. The form already reloads team state through the version check, so no new mechanism is needed.

### 10. Tests and fakes

`test/fake-providers.ts` gets `unifiedEmails` (a set of known emails) and switches for failures, served from a handler on `airtable.test` for the unified table. The lookup is off in `test/setup-env.ts`, so existing tests are untouched; tests that need it call `enableUnified()` from `test/unified.ts`.

The `src/app/test-oauth/` Airtable mock gets the same read route for end-to-end tests. There, everyone has a record except Hack Club ids starting `ident!new`. `playwright.config.ts` sets the `UNIFIED_*` variables so a local `.env` can never send end-to-end runs to the real base.

## Risks / Trade-offs

- [A fresh email looks new, and one such partner covers a whole team] → Accepted: email-only matching was chosen knowingly. The admin view names who was new, so a reviewer can see a team of long-time members carried by one new account.
- [A returning member with a different email looks new] → Same acceptance; no mitigation in this change.
- [The result is stored forever, so "new" outlives being new] → Intended: it stops a person's status flipping mid-application. It also means a newcomer keeps automatic aid on later reapplications.
- [Airtable rate limit of 5 requests/second per base during a sign-in spike] → A 429 is "unavailable": nothing is stored and the page-load retry picks it up. No one is blocked.
- [Sign-in gets up to 4 seconds slower when Airtable is slow] → Bounded by the timeout, and it happens once per person.
- [Wrong table or field name in configuration returns HTTP 422, or worse, 200 with no matches] → A 422 is "unavailable". A wrong-but-valid field would mark everyone new, so the docs tell the operator to verify with a known email before turning it on, and a task covers that check.

## Migration Plan

1. Deploy with the `UNIFIED_*` variables unset. The migration adds the columns and backfills `aid_basis`; behavior is unchanged.
2. Set the variables, sign in with an account whose email is in the unified database and one that is not, and confirm the stored results.
3. Rollback: unset the variables. Stored results stop being added but existing ones still grant automatic aid; to turn that off as well, clear `users.newcomer`.

## Open Questions

None. The base and table are set in `.env`, and the table's email field is `Email`, the default.
