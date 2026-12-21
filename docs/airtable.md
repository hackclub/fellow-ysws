# Airtable sync (YSWS Project Submission)

Admins press **Sync to Airtable** on `/admin`. It creates one record per finished project review
that hasn't been synced yet. Code: `src/lib/airtable/sync.ts` (what syncs) and
`src/lib/airtable/fields.ts` (field mapping).

## What syncs
| Decision | Synced? | Applicant sees |
|---|---|---|
| Approve (justification required) | yes | admission letter |
| Reject — didn't make the cut (note + justification required) | yes | rejection letter, can reapply |
| Needs changes (note required) | no | "Needs changes", can resubmit |
| Reject — fraud (justification required) | no, and the applicant is banned | "Not accepted", can't apply again |

**Addresses are required.** A record whose applicant (or partner) has no mailing address (line 1,
city, country) is held back and the sync says how many. It goes out on a later sync once they sign in
again and Hack Club Auth sends an address. For this to work, `HACKCLUB_AUTH_EXTRA_SCOPES` must
include `address` (an HQ-official-only scope, see hackclub-auth.md); users who signed in before it was
set have no stored address until their next sign-in.

Financial aid applications never sync. Each application syncs once (`applications.airtable_record_id`).
"Automation - Submit to Unified YSWS" is never ticked: a human ticks it in Airtable.

## Ships (accepted teams' prototypes)
Accepted teams (approved project or aid applications that haven't left the program) ship their
prototype again and again, usually every week (`ships`, `ship_contributions`, `ship_reviews`;
`src/lib/prototypes/`). Each submitted ship shows up in the `/admin` feed as "Ship #N" and syncs only
once an admin **approves** it:

| Ship review | Synced? | Team sees |
|---|---|---|
| Approve (justification required) | yes, on the next sync: one record per member with hours in it | "Shipped" |
| Needs changes (message required) | no | the message; the founder edits and resubmits the same ship |
| Reject (message required) | no, and no hours are used up | "Rejected" with the message; they ship again |

Drafts and ships waiting for review never sync. Each member's part syncs once
(`ship_contributions.airtable_record_id`); resync clears it like the others.

**Hours.** Every member adds their own hours from their own Hackatime connection, and the founder
chooses how many of each person's available hours go into the ship. A ship needs at least 10h per
person on the accepted application (4 people = 40h). A member's available hours on a project are
their logged hours minus what they already claimed on that Hackatime account and project: the
founder's application snapshot, a partner's own "everyone pays" project snapshot, and their hours in
earlier **approved** ships. Hours are frozen at submit. A member who put in 0h gets no record.

**Permanent.** Database triggers (`drizzle/0013_weekly_ships.sql`) refuse to delete a submitted ship,
its hours or its reviews, and refuse to change an approved or rejected ship (only the Airtable
columns and the outreach "seen" marker may change). Fixing one by hand means a deliberate migration
that drops the trigger first.

## Settings
- `AIRTABLE_PAT`: personal access token with `data.records:write` on the base.
- `AIRTABLE_APP_NAME`: the base id (`app…`).
- `AIRTABLE_TABLE_NAME`: the table id (`tbl…`).
- `AIRTABLE_API_URL`: defaults to `https://api.airtable.com`; tests point it at fakes.

## Field mapping (by field name, as in the YSWS template)
| Airtable field | From |
|---|---|
| Code URL, Playable URL, Description, How did you hear about this? | the application form (ships: the ship, with no "how did you hear") |
| Screenshot | Public WebP URL as an attachment, when a screenshot was submitted and its public base URL is configured |
| First Name, Last Name | Hack Club Auth `given_name`/`family_name`, else the full name split on the first space |
| Email | Hack Club Auth |
| GitHub Username | owner of the GitHub code URL |
| Address fields, Birthday | Hack Club Auth `address`/`birthdate` claims (see hackclub-auth.md) |
| Optional - Override Hours Spent | logged Hackatime hours at submission, capped at 2 (ships: that member's hours put into the ship) |
| Optional - Override Hours Spent Justification | Hackatime id, project, logged hours, the cap, and the reviewer's justification (the table's Unified Justification formula uses this field alone when it's set). Ships say which ship it is and how many hours on that project were claimed before (at application or in earlier ships) |
| Justification - Hackatime Project Name(s) + Date Range(s) | project name, all time through the submission date (ships add how many of the first hours were claimed before) |
| Justification - Submitter Hackatime ID | Hackatime id at submission (else from the latest connection) |
| Justification - Additional Justification | the reviewer's justification |

Not filled: the "What are we doing well? / How can we improve?" survey fields, and the
other justification and automation fields.

## Unified database lookup (automatic financial aid)

Separate from the sync above, and read-only. The app asks the unified database (the Airtable base of
everyone's approved Hack Club projects) one question per person: does this email have a record?
Someone with no record is new to Hack Club, and a team with at least one new member gets financial
aid without writing a reason. Code: `src/lib/unified/lookup.ts` (the request) and
`src/lib/unified/newcomers.ts` (when it runs and where the answer is kept). The rules are in
`openspec/changes/auto-aid-for-newcomers/`.

| Variable | What it is |
| --- | --- |
| `UNIFIED_PAT_TOKEN` | A personal access token with **read-only** access (`data.records:read`) to the unified base. Never reuse `AIRTABLE_PAT`: that one can write to the YSWS table |
| `UNIFIED_APP_NAME` | The unified base id (`app…`) |
| `UNIFIED_TABLE_NAME` | The table id (`tbl…`) or name |
| `UNIFIED_EMAIL_FIELD` | The field holding each record's email. Defaults to `Email` |
| `UNIFIED_CODE_URL_FIELD` | The field holding each record's code URL, used by the repository check below. Defaults to `Code URL` |
| `UNIFIED_PROGRAM_FIELD` | Optional. The field naming the program a record was shipped to. It must hold text (a single select, or a lookup or rollup of the program's name), not a linked-record field: those return record ids, which are ignored. In the unified base's `Approved Projects` table that field is `YSWS–Name` (with an en dash); `YSWS` is the linked-record field and gives nothing |

The lookup is off unless the token, base and table are all set. With it off, aid works as it did
before: self-reported, one request per person.

What is sent: one `GET` per person with a `filterByFormula` matching their sign-in email
(trimmed, lowercased), `maxRecords=1`, and only the email field (plus the program field, when
`UNIFIED_PROGRAM_FIELD` is set) requested. Nothing is written to
Airtable, and the email is never logged.

What is kept: `users.newcomer` (yes or no), `users.newcomer_checked_at`, and for someone who isn't
new `users.newcomer_program` (the program on the record found, when the program field is set). The
program is only used to tell a person who said they were new on `/apply` why they're being asked for
a project. A person is looked up
once. After that the stored answer is used, even if they get a record later.

When it runs: at sign-in, and again when someone without a stored answer opens `/apply`, a team
invite, or `/submissions`. A lookup that fails (timeout after 4 seconds, rate limit, rejected token,
unexpected response) stores nothing and is never read as "new". It's tried again on the next of
those page loads.

### Before turning it on

A wrong table or field name that Airtable still accepts would find no record for anyone, and
everyone would look new. Check it once, with the variables set:

1. Sign in with an account whose email **is** in the unified database. `users.newcomer` for that
   user must be `false`.
2. Sign in with an account whose email is **not** in it. `users.newcomer` must be `true`.

If the first one comes back `true`, the table or field is wrong: fix it, then clear that user's
`newcomer` and `newcomer_checked_at` so they're looked up again.

## Unified database lookup (a repository that's already shipped)

The same base, table and read-only token answer a second question: does this repository already have
a record? If it does, the project can't be submitted here, and the error on the code URL field names
the program it was shipped to (when `UNIFIED_PROGRAM_FIELD` is set; otherwise it says "another hack
club program"). Code: `lookupRepo` and `repoTakenError` in `src/lib/unified/lookup.ts`. The rules are
in `openspec/changes/submit-checks/`.

When it runs: when a project application is submitted, when a partner saves their own project, and
when a ship or a Lite ship is submitted. Saving a ship as a draft doesn't run it, and an aid
application has no code URL to check.

What is sent: one `GET` with a `filterByFormula` of `FIND('<host>/<owner>/<repo>', LOWER({Code URL})) > 0`
(the submitted repository, lowercased, without `https://`), `pageSize=100`, and only the code URL
field (plus the program field, when set) requested. Nothing about the person is sent and nothing is
written. The records that come back are only candidates: each one's code URL is normalized the same
way the form's is, and only an exact match counts, whatever the letter case, `.git`, trailing slash,
`www.` or sub-page. So `you/app` is not refused because `you/app-2` was shipped.

What is exempt: a repository the same team already had approved here is never looked up, because its
own records are in the unified database. For a team's ship that's the project on its accepted
application, a partner's own project, and its earlier approved ships. For a Lite ship it's an earlier
approved ship of the same project.

When it can't answer: a missing setting, a timeout after 4 seconds, a rate limit, a rejected token or
an unexpected response all let the submit through, exactly as if no record had been found. Nothing is
stored about it and it isn't tried again later.

Renamed repositories, forks, and the same code pushed to a new repository aren't caught. The
`Eliminated Projects` table isn't read.
