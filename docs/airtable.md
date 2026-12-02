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
