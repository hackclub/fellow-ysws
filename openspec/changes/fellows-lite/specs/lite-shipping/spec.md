# Spec Delta

## Purpose

Lets a Fellows Lite participant ship their project as often as they like, lets an admin review each ship and the days it covers, and pays out those days when the ship is approved.

## ADDED Requirements

### Requirement: Ship fields
A ship SHALL require a code URL, a playable URL (http or https), a screenshot and a description of up to 2000 characters. The URL and screenshot rules SHALL be the same as for Fellows Fund ships. A new draft SHALL start from the project's previous ship content.

#### Scenario: Complete draft
- **WHEN** the owner fills in every field, attaches a screenshot and saves
- **THEN** the draft is saved with that content

#### Scenario: Unsupported code URL
- **WHEN** the code URL isn't a repository on an accepted code host
- **THEN** the save is refused with a field error

#### Scenario: Second ship
- **WHEN** the owner starts a new draft after an approved ship
- **THEN** the draft is prefilled with the approved ship's content

### Requirement: A ship covers the project's unpaid complete days
Submitting SHALL cover every unpaid day of the project before the day of submission, in the participant's timezone. The current day SHALL NOT be covered. A ship SHALL NOT be submitted when it would cover no time.

#### Scenario: Submitting on Friday
- **WHEN** the owner submits on Friday with unpaid days Monday to Friday
- **THEN** the ship covers Monday to Thursday, and Friday stays pending for the next ship

#### Scenario: Nothing to cover
- **WHEN** the owner submits on the day the project was created
- **THEN** the submit is refused with a message that there are no complete days to pay yet

### Requirement: Hackatime is re-read at submit
On submit, the system SHALL re-read the covered days from Hackatime with the owner's own connection before locking them. If Hackatime can't be reached or isn't connected, the submit SHALL be refused and the draft kept.

#### Scenario: Hackatime unreachable at submit
- **WHEN** Hackatime can't be reached during submit
- **THEN** the submit is refused with a message to try again and the draft is unchanged

### Requirement: Submitting locks the ship and its days
A submitted ship SHALL NOT be editable by the owner. The days it covers, their Hackatime time and their Lapse entries SHALL be frozen while it is under review. A project SHALL have at most one draft and at most one ship that is submitted or needs changes.

#### Scenario: Editing after submit
- **WHEN** the owner tries to save changes to a submitted ship
- **THEN** it is refused

#### Scenario: Second submit while under review
- **WHEN** the owner tries to submit another ship of the same project while one is under review
- **THEN** it is refused

### Requirement: Projects ship repeatedly and ships are permanent
A project SHALL be able to ship any number of times. Each submitted ship SHALL be kept with a sequence number per project (#1, #2, ...) and SHALL NOT be deletable by anyone through any interface. Approved and rejected ships SHALL be final.

#### Scenario: Shipping again
- **WHEN** the owner submits a new ship after ship #1 was approved
- **THEN** it is ship #2 and covers only days after those ship #1 paid

### Requirement: An admin approves, asks for changes or rejects
For a submitted ship, an admin SHALL choose Approve, Needs changes or Reject, recording who decided and when. Approve SHALL require an internal justification never shown to the participant. Needs changes SHALL require a note to the participant and SHALL reopen the ship for editing and resubmitting. Reject SHALL require a message to the participant and is final. Each submission SHALL be decided at most once, and every review SHALL be kept.

#### Scenario: Needs changes
- **WHEN** an admin chooses Needs changes with a note
- **THEN** the owner sees the note, can edit and resubmit, and no coins are paid

#### Scenario: Reject
- **WHEN** an admin rejects a ship with a message
- **THEN** the owner sees the message, no coins are paid, and the covered days are unpaid again for a later ship

#### Scenario: Approve without justification
- **WHEN** an admin tries to approve with no justification
- **THEN** it is refused with a field error

#### Scenario: Deciding twice
- **WHEN** two admins decide the same submission at the same moment
- **THEN** one decision is recorded and the other is refused

### Requirement: The reviewer can strike Lapse entries
Before deciding a submitted ship, an admin SHALL be able to strike any Lapse entry it covers, and to undo a strike. A struck entry SHALL pay nothing and SHALL NOT count toward a productive day, so the multipliers of the ship's days SHALL be worked out again without it.

#### Scenario: Striking an entry
- **WHEN** an admin strikes a 60-minute Lapse entry that was the only work on its day
- **THEN** that day is worth 0 coins, isn't productive, and later days in the ship are re-priced with the shorter streak

#### Scenario: After the decision
- **WHEN** an admin tries to strike an entry in an approved ship
- **THEN** it is refused

### Requirement: Approval pays the covered days
Approving a ship SHALL pay every day it covers in the same step as recording the approval, so a ship is never approved without its payout or paid without being approved.

#### Scenario: Approval and payout together
- **WHEN** an admin approves a ship covering 8 days
- **THEN** the ship is approved and all 8 days are paid, or neither happens

### Requirement: Lite ships have their own admin list
The Lite admin area SHALL list submitted ships with the project name, owner's name, ship number, status, submit date, hours and coins, filterable by status and linking to the ship's admin page. Drafts SHALL NOT be listed. Lite ships SHALL NOT appear in the Fund admin list.

#### Scenario: Review queue
- **WHEN** an admin opens the Lite admin list filtered to submitted
- **THEN** they see every Lite ship waiting for a decision, oldest first, and no Fund application or ship

### Requirement: The ship admin page shows the days being paid
The ship admin page SHALL show the project, its owner, every ship field and the screenshot, and a row per covered day with its Hackatime time, each Lapse entry's link, stated duration and journal, the day's multiplier, rate and coins, the total, the review history and the review form while it is submitted.

#### Scenario: Reviewing Lapse work
- **WHEN** an admin opens a submitted ship that covers three Lapse entries
- **THEN** each entry's link opens the recording, and its stated duration and journal are shown beside it

### Requirement: The reviewer is warned about Fund claims
The ship admin page SHALL show a warning when the owner has claimed hours in Fellows Fund on the same Hackatime account and project as the Lite project.

#### Scenario: Claim appears after linking
- **WHEN** a participant's Fund application on the same Hackatime project is approved after they created the Lite project
- **THEN** the Lite ship admin page shows a warning naming the Fund claim

### Requirement: The participant sees their ship history
The owner SHALL see each ship's number, status, submit date, days covered, coins paid, and the reviewer's note or rejection message. Internal justifications SHALL never be shown to the participant.

#### Scenario: After approval
- **WHEN** the owner opens their project after ship #2 was approved
- **THEN** they see ship #2 as approved with its days and coins, and no justification text
