# Spec Delta

## Purpose

The admin-only workspace for each accepted team: a list of teams in the program with attention flags, private notes, and funding milestones that admins set and confirm, plus the read-only view of milestones the team gets.

## ADDED Requirements

### Requirement: Program membership
A team SHALL be in the program when its live project application has status approved. The program record SHALL belong to that approved application, so it covers solo founders and teams alike and survives team changes. Approved aid applications SHALL NOT be in the program.

#### Scenario: Selected team enters the program
- **WHEN** an admin selects a project application after its interview
- **THEN** the team appears in the admin program list and its members see the program section in their portal

#### Scenario: Solo founder is a team of one
- **WHEN** a solo founder's project application is approved
- **THEN** they are in the program with themselves as the only member

#### Scenario: Aid and undecided applications are excluded
- **WHEN** an application is an aid application, or is pending, in the interview stage, or rejected
- **THEN** it has no program record and the program pages for it return not found

### Requirement: Admin-only access
Only admins SHALL be able to see the program list, a team's CRM page, admin notes, and the internal paid note on a milestone. Non-admins SHALL get not found for admin program pages, and admin program actions SHALL be refused for non-admins even if the request bypasses the user interface.

#### Scenario: Applicant opens an admin program page
- **WHEN** a signed-in non-admin requests an admin program page
- **THEN** they get not found

#### Scenario: Forged admin action
- **WHEN** a non-admin submits an admin program action directly
- **THEN** the system refuses it and changes nothing

### Requirement: Program list with flags
The admin program list SHALL show every team in the program with its founder, member count, milestone progress, and whether it has left. A team SHALL be flagged when a team member has written a message an admin has not yet read, or when the founder has left and no admin has opened the team page since. Flagged teams SHALL sort first.

#### Scenario: Unread request flags the team
- **WHEN** a team member opens a request or replies in a thread
- **THEN** the team shows as flagged in the program list until an admin opens that thread

#### Scenario: Exit flags the team
- **WHEN** a founder leaves the program
- **THEN** the team shows as flagged, marked as left, until an admin opens the team page

### Requirement: Admin notes
Admins SHALL be able to add free-text notes to a team. Notes SHALL be shown newest first with author and time, SHALL be append-only, and SHALL never be shown to any team member. Notes SHALL remain addable after the team has left.

#### Scenario: Add a note
- **WHEN** an admin adds a non-empty note on a team's page
- **THEN** it appears at the top of the notes with their name and the time

#### Scenario: Notes never reach the team
- **WHEN** a team member views their portal or any thread
- **THEN** no admin note text is visible to them

#### Scenario: Empty note refused
- **WHEN** an admin submits a blank note
- **THEN** the system refuses it

### Requirement: Milestones
Admins SHALL be able to add milestones to a team, each with a short title, a free-text goal (no numeric target), and an optional funding amount in US dollars. A milestone without an amount SHALL be shown as unpaid. Admins SHALL be able to edit the title, goal and amount of a milestone that is not yet paid, and delete a milestone that is still open.

#### Scenario: Funded milestone
- **WHEN** an admin adds a milestone "Ship a playable v1" with the goal described in words and an amount of $200
- **THEN** it appears as open with $200 attached

#### Scenario: Unpaid milestone
- **WHEN** an admin adds a milestone with no amount
- **THEN** it appears as open and unpaid, and it can be marked hit but never paid

#### Scenario: Paid milestone can't be edited
- **WHEN** an admin tries to edit or delete a paid milestone
- **THEN** the system refuses it

### Requirement: Milestone lifecycle
A milestone SHALL move open → hit → paid. Only an admin SHALL mark a milestone hit, recording who and when. Only a hit milestone with an amount SHALL be markable paid, recording who, when, the amount paid (defaulting to the milestone amount) and an optional internal note. Paid SHALL only record that the admin paid; the system SHALL NOT move money. An admin SHALL be able to undo hit back to open and paid back to hit.

#### Scenario: Admin confirms a milestone
- **WHEN** an admin marks an open milestone hit
- **THEN** it shows as hit with their name and the date, to admins and to the team

#### Scenario: Record a payout
- **WHEN** an admin marks a hit $200 milestone paid
- **THEN** it shows as paid with the amount and date, and the internal note is visible only to admins

#### Scenario: Owed milestones
- **WHEN** a milestone with an amount is hit but not paid
- **THEN** the team's CRM page shows it as owed and the program list counts it as owed

#### Scenario: Skipping a step
- **WHEN** an admin tries to mark an open milestone paid, or a milestone with no amount paid
- **THEN** the system refuses it

### Requirement: Team view of milestones
Every member of a team in the program SHALL see the team's milestones in their portal: title, goal, amount or "unpaid", and state (open, hit, paid). They SHALL NOT be able to change a milestone, and SHALL NOT see who confirmed it or any internal paid note.

#### Scenario: Partner sees milestones
- **WHEN** a partner on an accepted team opens their portal
- **THEN** they see the same milestones as the founder, read-only

#### Scenario: Team can't mark a milestone hit
- **WHEN** a team member submits a milestone change directly
- **THEN** the system refuses it

### Requirement: Program data stays in Postgres
Program data (notes, milestones, threads, messages, exits) SHALL NOT be sent to Airtable. Free text in program data SHALL be stored encrypted at rest like other personal data.

#### Scenario: Airtable sync ignores the program
- **WHEN** an Airtable sync runs for a team in the program
- **THEN** no note, milestone, thread or exit data is included

#### Scenario: Free text is encrypted
- **WHEN** the database is read directly
- **THEN** note bodies, milestone titles and goals, paid notes, message bodies and exit reasons are not readable in plaintext
