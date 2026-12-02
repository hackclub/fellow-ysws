# Spec Delta

## Purpose

Lets accepted FELLOWS FUND™ teams ship the prototype they build in the program, lets the reviewer review it alongside applications, and sends approved prototypes to the YSWS Airtable table without double-counting hours already claimed at application.

## ADDED Requirements

### Requirement: Only accepted teams can ship a prototype
The prototype form SHALL be available only for an application with status `approved` (project or aid) that hasn't been superseded. Applications in any other status SHALL NOT see the form, and the server SHALL refuse saves for them.

#### Scenario: Accepted team
- **WHEN** the founder of an `approved` application opens the applicant portal after reading their acceptance letter
- **THEN** they see a "Ship your prototype" section with the prototype form

#### Scenario: Invited to interview
- **WHEN** the founder of an application in `interview` opens the portal
- **THEN** no prototype section is shown

#### Scenario: Forged save
- **WHEN** a save request arrives for an application that isn't `approved`
- **THEN** it is refused and nothing is stored

### Requirement: One prototype per team, shipped by the founder
Each application SHALL have at most one prototype. Only the application's founder SHALL be able to save or submit it. Partners SHALL see its status and, once it's submitted, its content, but SHALL NOT be able to edit it.

#### Scenario: Partner views
- **WHEN** a partner on an accepted team opens the portal
- **THEN** they see the prototype's status, with a line saying the founder ships the prototype and only the founder's Hackatime hours count, and no form

#### Scenario: Partner forges a save
- **WHEN** a partner sends a prototype save request
- **THEN** it is refused

### Requirement: Prototype fields
The prototype SHALL require a Hackatime project from the founder's own Hackatime, a code URL (a GitHub repository), a playable URL (http or https), a screenshot, and a description of up to 2000 characters. It SHALL NOT ask for a video or for how they heard about the program. The URL and screenshot rules SHALL match the application's project fields.

#### Scenario: Complete form
- **WHEN** the founder fills in every field, attaches a screenshot and saves
- **THEN** the prototype is saved as a draft with that content

#### Scenario: Non-GitHub code URL
- **WHEN** the code URL isn't a GitHub repository
- **THEN** the save is refused with the same message the application form uses

#### Scenario: Keeping a screenshot
- **WHEN** the founder saves again without attaching a new screenshot
- **THEN** the previously saved screenshot is kept

### Requirement: Hours are rechecked on every save
Every save SHALL read the chosen project's total hours and the founder's Hackatime account id from Hackatime, using the founder's own connection. If Hackatime can't be reached, or the project isn't one of the founder's projects, the save SHALL be refused with a field error.

#### Scenario: Hackatime disconnected
- **WHEN** the founder saves without a working Hackatime connection
- **THEN** the save is refused with a message asking them to reconnect Hackatime

#### Scenario: Hours grew
- **WHEN** the founder logs more time and saves the draft again
- **THEN** the stored logged and credited hours reflect the new total

### Requirement: Overlapping application hours are not credited
If the prototype's Hackatime account and project name match the founder's application project, the credited hours SHALL be the logged hours minus the application's hours snapshot, floored at 0. Otherwise the credited hours SHALL be the logged hours. There SHALL be no minimum.

#### Scenario: Same project as the application
- **WHEN** the application snapshot was 12h on "my-startup" and the prototype is "my-startup" with 40h logged
- **THEN** 40h logged, 12h overlap and 28h credited are stored

#### Scenario: Different project
- **WHEN** the prototype uses a different Hackatime project with 15h logged
- **THEN** 15h is credited with no overlap

#### Scenario: Aid team
- **WHEN** the team applied through aid, with no application project
- **THEN** all logged hours are credited

#### Scenario: No new hours
- **WHEN** the prototype is the application project with no time logged since the snapshot
- **THEN** it saves with 0h credited, and the founder sees that 0 new hours will be credited

### Requirement: Submit locks the prototype for review
The founder SHALL be able to submit a saved draft. A submitted prototype SHALL NOT be editable until it is reviewed. Submitting SHALL recheck hours exactly like a save.

#### Scenario: Submit
- **WHEN** the founder submits a complete draft
- **THEN** its status becomes submitted, the form is replaced by a read-only view saying it's under review, and it appears in the admin feed

#### Scenario: Edit after submit
- **WHEN** a save request arrives for a submitted prototype
- **THEN** it is refused with a message that it's under review

### Requirement: Reviewer approves or asks for changes
For a submitted prototype, an admin SHALL be able to choose Approve or Needs changes, recording who decided and when. Needs changes SHALL require a note, which the founder sees. Approve SHALL require an internal justification, which is synced to Airtable and never shown to the applicant. There SHALL be no reject. Each submission SHALL be decided at most once.

#### Scenario: Approve
- **WHEN** an admin approves a submitted prototype with a justification
- **THEN** its status becomes approved, it stays locked, and it's counted as pending Airtable sync

#### Scenario: Needs changes
- **WHEN** an admin marks a submitted prototype as needing changes, with a note
- **THEN** its status becomes needs changes, the founder sees the note in the portal, and the form reopens with the saved content

#### Scenario: Resubmit after changes
- **WHEN** the founder edits and resubmits a prototype that needed changes
- **THEN** it returns to submitted and appears in the admin feed again, and the earlier note is kept in its history

#### Scenario: Double decision
- **WHEN** two admins decide the same submission at once
- **THEN** only one decision is recorded, and the other is told it's already been decided

### Requirement: Prototypes appear in the admin feed
The admin applications list SHALL include prototypes as their own rows, with a "Prototype" type label, the team founder's name, the prototype's status and when it was submitted, linking to a prototype admin page. The type filter SHALL include "Prototype", and the status filter SHALL include the prototype statuses. Drafts SHALL NOT appear in the feed.

#### Scenario: Filter to prototypes awaiting review
- **WHEN** an admin filters the list by type Prototype and status submitted
- **THEN** only prototypes awaiting review are listed

#### Scenario: Draft not listed
- **WHEN** a founder has saved but not submitted a prototype
- **THEN** it doesn't appear in the admin feed

### Requirement: Prototype admin page
The prototype admin page SHALL be available only to admins. It SHALL show the team and a link to its application, every prototype field and the screenshot, the logged, overlapping and credited hours, the review history, the review form when the prototype is submitted, and its Airtable record link once synced. 0 credited hours SHALL be called out visibly.

#### Scenario: Non-admin
- **WHEN** a signed-in non-admin opens a prototype admin page
- **THEN** access is refused, as for other admin pages

#### Scenario: Overlap shown
- **WHEN** an admin opens a prototype that overlaps its application project
- **THEN** the page shows logged, overlap and credited hours separately

### Requirement: Approved prototypes sync to Airtable
The Airtable sync SHALL create one record per approved prototype that has no record yet, in the same table and with the same fields as application project records. Credited hours SHALL be the capped hours, and the record's justification SHALL name any overlap with the application. Records SHALL be created once and never updated. The mailing-address hold-back SHALL apply. Prototypes SHALL count toward the pending-sync total.

#### Scenario: Sync an approved prototype
- **WHEN** an admin runs the sync with one approved, unsynced prototype whose founder has a mailing address
- **THEN** one Airtable record is created with the prototype's content, screenshot, logged hours, credited hours and justification, and its record id is stored

#### Scenario: Overlap in the record
- **WHEN** an approved prototype overlapped its application project by 12h
- **THEN** the record's justification says the same Hackatime project was used at application and 12h were already claimed

#### Scenario: Not approved
- **WHEN** a prototype is a draft, submitted or needs changes
- **THEN** the sync doesn't push it

#### Scenario: Resync everything
- **WHEN** an admin runs the resync-everything option
- **THEN** prototype record ids are cleared and approved prototypes are pushed again, like application records
