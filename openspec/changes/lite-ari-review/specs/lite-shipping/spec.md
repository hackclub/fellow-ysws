# Spec Delta

## REMOVED Requirements

### Requirement: An admin approves, asks for changes or rejects
**Reason**: Ships are decided in Ari. No admin of this system approves, sends back or rejects a ship any more.
**Migration**: Decisions arrive from Ari as described by `lite-ari-review` ("Ari's decision decides the ship", "Each submission is decided once"). Ships already decided by an admin keep their status, notes and review history. Ships still under review when this ships are sent to Ari and decided there.

### Requirement: The reviewer can change an entry's kind
**Reason**: Technical time is reviewed by Ari and business time here. Moving an entry across that line locally would pay technical time Ari never saw, or remove time Ari is reviewing.
**Migration**: A reviewer strikes a business entry that shouldn't pay as business work. Kinds a reviewer already set stay as they are and stay visible to the participant. The participant still chooses an entry's kind when writing it.

## MODIFIED Requirements

### Requirement: The reviewer can strike Lapse entries
Until a ship's business time is paid, an admin SHALL be able to strike any business journal entry it covers, and to undo a strike. The time a struck entry carries SHALL pay nothing and SHALL NOT count toward a productive day, so the multipliers of the ship's days that aren't paid yet SHALL be worked out again without it. Striking an entry that has no Lapse link SHALL change no time. Technical entries SHALL NOT be struck here: their time is reviewed by Ari. Coins already paid SHALL NOT change.

#### Scenario: Striking an entry
- **WHEN** an admin strikes the business entry for a 60-minute Lapse recording that was the only work on its day
- **THEN** that day is worth 0 coins, isn't productive, and later unpaid days in the ship are re-priced with the shorter streak

#### Scenario: Striking one of two
- **WHEN** a day has a 45-minute recording and a 15-minute recording, each linked from its own business entry, and an admin strikes the entry for the 15-minute one
- **THEN** 15 minutes of that day pay nothing and the other 45 minutes are unchanged

#### Scenario: After Ari approved, before business is paid
- **WHEN** Ari has approved a ship and paid its technical time, and an admin then strikes one of its business entries
- **THEN** the strike is recorded, that entry's time will pay nothing, and the technical coins already paid are unchanged

#### Scenario: After the business payout
- **WHEN** an admin tries to strike an entry in a ship whose business time has been paid
- **THEN** it is refused

#### Scenario: Technical entry
- **WHEN** an admin tries to strike a technical entry
- **THEN** it is refused

### Requirement: Approval pays the covered days
An approval from Ari SHALL pay the technical time of every day the ship covers in the same step as recording the approval, so a ship is never approved without its technical payout or paid without being approved. The ship's business time SHALL be paid separately, as `lite-earnings` describes.

#### Scenario: Approval and payout together
- **WHEN** Ari approves a ship covering 8 days
- **THEN** the ship is approved and the technical time of all 8 days is paid, or neither happens

#### Scenario: Business time waits
- **WHEN** Ari approves a ship whose business time hasn't been reviewed
- **THEN** its technical time is paid and its business time is not

### Requirement: Lite ships have their own admin list
The Lite admin area SHALL list submitted ships with the project name, owner's name, ship number, status, submit date, hours and coins, whether Ari has received the ship, whether its business time is waiting for review, and whether Ari reported something after deciding it, filterable by status and linking to the ship's admin page. Drafts SHALL NOT be listed. Lite ships SHALL NOT appear in the Fund admin list.

#### Scenario: Review queue
- **WHEN** an admin opens the Lite admin list filtered to submitted
- **THEN** they see every Lite ship waiting for Ari's decision, oldest first, and no Fund application or ship

#### Scenario: Ship Ari hasn't received
- **WHEN** a submitted ship could not be delivered to Ari
- **THEN** the list marks it as not sent

#### Scenario: Business time to review
- **WHEN** a ship under review or approved covers business time that no admin has reviewed
- **THEN** the list marks it as having business time to review

#### Scenario: Ari changed its mind
- **WHEN** Ari reverted or requeued a ship after deciding it
- **THEN** the list marks it as needing a look

### Requirement: The ship admin page shows the days being paid
The ship admin page SHALL show the project, its owner, every ship field and the screenshot, and a row per covered day with its Hackatime time, how much of it was recorded with Lapse, its business time and its technical time, each journal entry's kind, Lapse link if any, the time it carries and journal shown formatted, the day's multiplier, rate and coins, the total and the review history. It SHALL show whether and when Ari received the ship, Ari's decision, the technical time Ari approved when that is less than was claimed, anything Ari reported afterwards (a revert, a requeue or a fraud result), and the state of the business review. It SHALL NOT offer a way to approve, send back or reject the ship.

#### Scenario: Reviewing Lapse work
- **WHEN** an admin opens a submitted ship that covers three entries with Lapse links
- **THEN** each entry's link opens the recording, and its kind and journal are shown beside it

#### Scenario: Business and technical time
- **WHEN** an admin opens a submitted ship covering a day with 2 hours of Hackatime time, 40 minutes of it logged as business
- **THEN** that day's row shows 2 hours in total, 40 minutes of business time and 1 hour 20 minutes of technical time

#### Scenario: No decision form
- **WHEN** an admin opens a ship that is under review
- **THEN** the page has no control that approves, sends back or rejects it

#### Scenario: Deflated approval
- **WHEN** an admin opens a ship that claimed 9 hours of technical time and that Ari approved for 6
- **THEN** the page shows 9 hours claimed, 6 hours approved and the coins actually paid

### Requirement: The participant sees their ship history
The owner SHALL see each ship's number, status, submit date, days covered, coins paid, and the note Ari's reviewer wrote to them: the note to maker when the ship needs changes, the message when it is rejected, and any note that came with an approval. When Ari approved less technical time than the ship claimed, the owner SHALL see both amounts. When a ship is approved and its business time isn't paid yet, the owner SHALL see that it is still being reviewed. Internal justifications SHALL never be shown to the participant.

#### Scenario: After approval
- **WHEN** the owner opens their project after ship #2 was approved
- **THEN** they see ship #2 as approved with its days and coins, and no justification text

#### Scenario: Needs changes
- **WHEN** Ari sends ship #2 back with a note to maker
- **THEN** the owner sees ship #2 as needing changes with that note, and can edit and resubmit it

#### Scenario: Deflated approval
- **WHEN** Ari approves 6 of the 9 technical hours ship #2 claimed, with a note saying why
- **THEN** the owner sees ship #2 as approved for 6 of 9 hours, the coins paid for them, and the note

#### Scenario: Business time still under review
- **WHEN** Ari has approved ship #2 and its business time hasn't been reviewed
- **THEN** the owner sees the technical coins as paid and the business coins as still being reviewed

## ADDED Requirements

### Requirement: An admin reviews a ship's business time
For a ship that is under review or approved and covers business time, an admin SHALL be able to mark its business time as reviewed, recording who did and when. Marking SHALL NOT change the ship's status and SHALL NOT be possible for a ship that needs changes or is rejected. A ship that covers no business time SHALL need no business review.

#### Scenario: Marking reviewed
- **WHEN** an admin strikes one business entry of a submitted ship and marks its business time as reviewed
- **THEN** the review is recorded with the admin and the time, and the ship is still under review

#### Scenario: Not an admin
- **WHEN** a participant submits a business review for their own ship
- **THEN** it is refused and nothing changes

#### Scenario: Ship was sent back
- **WHEN** an admin tries to mark business time reviewed on a ship that needs changes
- **THEN** it is refused

### Requirement: A business review carries over a resubmit
When a ship that needed changes is resubmitted, its strikes SHALL be kept. Its business review SHALL be kept when the resubmit covers no business entry written after that review, and SHALL be cleared otherwise.

#### Scenario: Resubmit with nothing new
- **WHEN** a ship whose business time was reviewed is sent back by Ari and resubmitted with no new business entries
- **THEN** its business time is still marked reviewed

#### Scenario: Resubmit with new business work
- **WHEN** the same ship is resubmitted covering a business entry written after the review
- **THEN** its business time is waiting for review again and the earlier strikes are kept
