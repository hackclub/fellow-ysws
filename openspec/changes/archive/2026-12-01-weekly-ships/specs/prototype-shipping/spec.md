# Spec Delta

## ADDED Requirements

### Requirement: Teams ship repeatedly and ships are permanent
An accepted team SHALL be able to ship its prototype many times, with no limit on how often. Each submitted ship SHALL be kept with a sequence number (#1, #2, ...) per team and SHALL NOT be deletable or editable after submit by anyone, through any interface. Approved and rejected ships are final; the team ships again with a new ship.

#### Scenario: Ship again after approval
- **WHEN** a team's ship #1 has been approved
- **THEN** the founder can start a new draft, which becomes ship #2 when submitted

#### Scenario: Ship again after rejection
- **WHEN** a team's ship #1 has been rejected
- **THEN** the founder can start a new draft, and ship #1 stays in the history as rejected

#### Scenario: Two ships in one week
- **WHEN** a team submits a ship and it's reviewed two days after their previous one
- **THEN** both are kept; nothing limits how often a team ships

#### Scenario: No delete
- **WHEN** anyone tries to delete or change a submitted ship
- **THEN** there is no way to do it, and the ship and its review history are unchanged

### Requirement: One draft and one ship under review at a time
A team SHALL have at most one draft and at most one ship that is submitted or needs changes. The founder SHALL be able to edit the draft while another ship is under review, but SHALL NOT be able to submit it until that ship is approved or rejected.

#### Scenario: Draft while under review
- **WHEN** ship #2 is under review and the founder edits the next draft
- **THEN** the draft saves, and submitting it is refused with a message that a ship is still under review

#### Scenario: Needs changes blocks a new submit
- **WHEN** ship #2 needs changes
- **THEN** the founder edits and resubmits ship #2, and can't submit a different ship until ship #2 is approved or rejected

### Requirement: Every member adds their own hours
Each member of the accepted team SHALL be able to add their hours to the team's draft (or to a ship that needs changes) by picking one of their own Hackatime projects. The server SHALL read that project's logged time and the member's Hackatime account id using that member's own Hackatime connection, during that member's own request. A member SHALL be able to refresh or change their project at any time before submit. Only members of the accepted application SHALL be able to add hours.

#### Scenario: Partner adds hours
- **WHEN** a partner on an accepted team picks their Hackatime project "synth" with 30h logged
- **THEN** the draft shows that partner's available hours on "synth", read from their own Hackatime

#### Scenario: Not on the team
- **WHEN** someone who isn't on the accepted application tries to add hours
- **THEN** it is refused

#### Scenario: Hackatime disconnected
- **WHEN** a member adds hours without a working Hackatime connection
- **THEN** it is refused with a message asking them to reconnect Hackatime

### Requirement: Hours already claimed are not credited again
A member's available hours on a project SHALL be their logged hours minus everything they've already claimed on the same Hackatime account and project name, floored at 0. Already claimed means: the founder's application snapshot, a partner's own "everyone pays" project snapshot, and their hours in every earlier approved ship. Hours in ships that are submitted, need changes or were rejected SHALL NOT count as claimed.

#### Scenario: After the application
- **WHEN** the founder applied with 12h on "my-startup" and now has 40h logged on it
- **THEN** 28h are available

#### Scenario: After an approved ship
- **WHEN** the founder put 20h from "my-startup" into approved ship #1 and now has 50h logged, with a 12h application snapshot
- **THEN** 18h are available

#### Scenario: Rejected ship frees its hours
- **WHEN** a partner put 15h into ship #1 and it was rejected
- **THEN** those 15h are available again for the next ship

#### Scenario: Different project
- **WHEN** a member picks a project they have never claimed hours on
- **THEN** all its logged hours are available

### Requirement: The founder splits the hours
For each member who has added hours, the founder SHALL choose how many of that member's available hours go into the ship, from 0 up to that member's available hours. Hours not put in SHALL stay available for later ships. The server SHALL refuse any amount above the member's available hours.

#### Scenario: Keep some for next week
- **WHEN** a partner has 25h available and the founder puts 12h into the ship
- **THEN** the ship records 12h for that partner, and 13h stay available after it's approved

#### Scenario: Over the limit
- **WHEN** the founder submits a split giving a member more than their available hours
- **THEN** it is refused, naming that member

### Requirement: At least 10 hours per teammate per ship
A ship SHALL NOT be submitted unless the hours put in total at least 10 hours times the number of people on the accepted application (founder included). The draft SHALL show the running total against the minimum.

#### Scenario: Team of four
- **WHEN** a 4-person team's split totals 38h
- **THEN** submit is refused, showing 38h of 40h

#### Scenario: Solo founder
- **WHEN** a solo founder puts 10h into a ship
- **THEN** it can be submitted

### Requirement: The team sees its ship history
Every member SHALL see the team's ship history: each ship's number, status, submit date, the hours put in per member, and the reviewer's note (needs changes) or rejection message. Internal justifications SHALL never be shown to the team. Drafts SHALL be visible in content only to the founder; partners see that a draft exists and their own added hours.

#### Scenario: Partner reads a rejection
- **WHEN** ship #2 was rejected with the message "the playable link is a placeholder"
- **THEN** every member sees ship #2 as rejected with that message

## MODIFIED Requirements

### Requirement: Only accepted teams can ship a prototype
Ships SHALL be available only for an application with status `approved` (project or aid) that hasn't been superseded and whose team hasn't left the program. Any other application SHALL NOT see the ship form, and the server SHALL refuse every ship write (draft, hours, submit) for it. A team that left the program SHALL still see its ship history.

#### Scenario: Accepted team
- **WHEN** the founder of an `approved` application opens the applicant portal after reading their acceptance letter
- **THEN** they see a "Ship your prototype" section with the ship draft and the ship history

#### Scenario: Invited to interview
- **WHEN** the founder of an application in `interview` opens the portal
- **THEN** no ship section is shown

#### Scenario: Forged save
- **WHEN** a ship write arrives for an application that isn't `approved`
- **THEN** it is refused and nothing is stored

#### Scenario: Team left the program
- **WHEN** the founder of a team that left the program tries to submit a ship
- **THEN** it is refused, and the ship history is still shown read-only

### Requirement: Prototype fields
A ship SHALL require a code URL (a GitHub repository), a playable URL (http or https), a screenshot, and a description of up to 2000 characters, written by the founder. It SHALL NOT ask for a video or for how they heard about the program. The Hackatime project SHALL be chosen per member when they add their hours, not on the ship. The URL and screenshot rules SHALL match the application's project fields. A new draft SHALL start from the previous ship's content.

#### Scenario: Complete form
- **WHEN** the founder fills in every field, attaches a screenshot and saves
- **THEN** the draft is saved with that content

#### Scenario: Non-GitHub code URL
- **WHEN** the code URL isn't a GitHub repository
- **THEN** the save is refused with the same message the application form uses

#### Scenario: Keeping a screenshot
- **WHEN** the founder saves again without attaching a new screenshot
- **THEN** the previously saved screenshot is kept

#### Scenario: Next week's draft
- **WHEN** the founder starts a draft after ship #1
- **THEN** it's prefilled with ship #1's URLs, description and screenshot, ready to update

### Requirement: Hours are rechecked on every save
Every time a member adds or refreshes their hours, the server SHALL re-read that project's logged time and their Hackatime account id from Hackatime, using that member's own connection. On submit, the founder's own hours SHALL be re-read. If Hackatime can't be reached, or the project isn't one of that member's projects, the request SHALL be refused with a field error. Each member's hours SHALL be frozen at submit.

#### Scenario: Hackatime disconnected
- **WHEN** a member refreshes their hours without a working Hackatime connection
- **THEN** it is refused with a message asking them to reconnect Hackatime

#### Scenario: Hours grew
- **WHEN** a member logs more time and refreshes their hours on the draft
- **THEN** their available hours reflect the new total

#### Scenario: Frozen at submit
- **WHEN** a ship is submitted and a member logs more time afterwards
- **THEN** the submitted ship's hours don't change

### Requirement: Overlapping application hours are not credited
Hours a member already claimed at application SHALL never be credited again in a ship: the founder's application snapshot on the same Hackatime account and project, and a partner's "everyone pays" project snapshot on the same account and project. Aid teams have no application project, so nothing is subtracted for them at application. This is part of the claimed-hours rule above.

#### Scenario: Same project as the application
- **WHEN** the application snapshot was 12h on "my-startup" and the founder has 40h logged on it before any ship
- **THEN** 28h are available to put into a ship

#### Scenario: Partner's own fee project
- **WHEN** a partner paid their fee with 3h on "side-thing" and now has 20h on it
- **THEN** 17h are available

#### Scenario: Different project
- **WHEN** the founder picks a different Hackatime project from the one they applied with, with 15h logged
- **THEN** all 15h are available

#### Scenario: Aid team
- **WHEN** the team applied through aid
- **THEN** all logged hours are available for the first ship

#### Scenario: No new hours
- **WHEN** the founder picks their application project with no time logged since the snapshot
- **THEN** 0h are available from it, and the draft shows 0h available for the founder

### Requirement: Submit locks the prototype for review
The founder SHALL be able to submit a draft that meets every rule. A submitted ship SHALL NOT be editable, and its content, split and per-member hours SHALL be frozen. Members SHALL NOT be able to change their hours on a submitted ship.

#### Scenario: Submit
- **WHEN** the founder submits a complete draft that meets the minimum
- **THEN** it gets the team's next ship number, its status becomes submitted, it appears in the admin feed, and the team sees it as under review

#### Scenario: Edit after submit
- **WHEN** a save or hours request arrives for a submitted ship
- **THEN** it is refused with a message that it's under review

### Requirement: Reviewer approves or asks for changes
For a submitted ship, an admin SHALL choose Approve, Needs changes or Reject, recording who decided and when. Approve SHALL require an internal justification, synced to Airtable and never shown to the team. Needs changes SHALL require a note to the team and reopens the ship for the founder to edit and resubmit, with members able to refresh their hours. Reject SHALL require a message to the team explaining why; it's final for that ship and uses up no hours. Each submission SHALL be decided at most once, and every review SHALL be kept.

#### Scenario: Approve
- **WHEN** an admin approves a submitted ship with a justification
- **THEN** it's approved and locked, its hours count as claimed for each member, and it's counted as pending Airtable sync

#### Scenario: Needs changes
- **WHEN** an admin marks a submitted ship as needing changes, with a note
- **THEN** the team sees the note, and the founder can edit and resubmit the same ship number

#### Scenario: Resubmit after changes
- **WHEN** the founder edits and resubmits a ship that needed changes
- **THEN** it keeps its ship number, returns to submitted and appears in the admin feed again, and the earlier note is kept in its review history

#### Scenario: Reject with a message
- **WHEN** an admin rejects a submitted ship with the message "the playable link is a placeholder"
- **THEN** the ship is rejected for good, every member sees that message, no hours are used up, and the team can start a new ship

#### Scenario: Reject needs a message
- **WHEN** an admin rejects without a message
- **THEN** it is refused and the ship stays submitted

#### Scenario: Double decision
- **WHEN** two admins decide the same submission at once
- **THEN** only one decision is recorded, and the other is told it's already been decided

### Requirement: Prototypes appear in the admin feed
The admin applications list SHALL include submitted ships as their own rows, labelled "Ship #N", with the founder's name, the ship's status, when it was submitted and the total hours, linking to the ship's admin page. The type filter SHALL include "Ship", and the status filter SHALL include the ship statuses (submitted, needs changes, approved, rejected). Drafts SHALL NOT appear in the feed.

#### Scenario: Filter to prototypes awaiting review
- **WHEN** an admin filters the list by type Ship and status submitted
- **THEN** only ships awaiting review are listed

#### Scenario: Draft not listed
- **WHEN** a founder has saved but not submitted a draft
- **THEN** it doesn't appear in the admin feed

### Requirement: Prototype admin page
The ship admin page SHALL be available only to admins. It SHALL show the team, its ship number and a link to its application and earlier ships, every field and the screenshot, a per-member table (Hackatime project, logged, already claimed, available at submit, put in), the total against the minimum, the review history, the review form while it's submitted, and Airtable record links once synced.

#### Scenario: Non-admin
- **WHEN** a signed-in non-admin opens a ship admin page
- **THEN** access is refused, as for other admin pages

#### Scenario: Overlap shown
- **WHEN** an admin opens a ship where a member's project was also used at application and in ship #1
- **THEN** the page shows that member's logged hours, what was already claimed, and what went into this ship

### Requirement: Approved prototypes sync to Airtable
The Airtable sync SHALL create one record per member with more than 0 hours in each approved ship that doesn't have a record yet, in the same table and with the same fields as application records. Each record SHALL carry the ship's content, that member's name, email and address, their Hackatime id and project, and their hours in the ship as the credited hours, and its justification SHALL name the ship number and how many hours on that project were claimed before. Records SHALL be created once and never updated. The mailing-address hold-back SHALL apply per member. Ship records SHALL count toward the pending-sync total.

#### Scenario: Sync an approved prototype
- **WHEN** an admin runs the sync with an approved ship where the founder put in 20h and a partner 25h, both with mailing addresses
- **THEN** two records are created, one per person, each with their own hours, and each record id is stored on that member's contribution

#### Scenario: Member with no hours
- **WHEN** an approved ship has a member with 0h put in
- **THEN** no record is created for that member

#### Scenario: Overlap in the record
- **WHEN** a member's hours in ship #2 come from a project that had 12h claimed at application and 20h in ship #1
- **THEN** their record's justification says it's ship #2 and that 32h on that project were claimed before

#### Scenario: Not approved
- **WHEN** a ship is a draft, submitted, needs changes or rejected
- **THEN** the sync doesn't push it

#### Scenario: Resync everything
- **WHEN** an admin runs the resync-everything option
- **THEN** ship record ids are cleared and approved ships are pushed again, like application records

## REMOVED Requirements

### Requirement: One prototype per team, shipped by the founder
**Reason**: Teams now ship many times, and every member adds their own hours. Replaced by "Teams ship repeatedly and ships are permanent", "One draft and one ship under review at a time" and "Every member adds their own hours".
**Migration**: No production data exists. The `prototypes` and `prototype_reviews` tables are replaced by ships. The founder still writes each ship; partners now add hours instead of only viewing.
