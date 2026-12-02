# Spec Delta

## Purpose

How an accepted team leaves the program: only the founder can do it, they must explain why and acknowledge what they gave up, and leaving ends the program for the whole team.

## ADDED Requirements

### Requirement: Founder-only exit
Only the founder of a team in the program SHALL be able to leave it. Partners SHALL NOT see a leave action and SHALL be refused if they attempt it directly. A team SHALL be able to leave only once.

#### Scenario: Partner can't leave
- **WHEN** a partner on an accepted team submits the leave action directly
- **THEN** the system refuses it and the team stays in the program

#### Scenario: Already left
- **WHEN** a founder whose team has already left submits the leave action again
- **THEN** the system refuses it and the original exit record is unchanged

### Requirement: Exit reason and acknowledgement
To leave, the founder SHALL give a non-empty reason and SHALL tick an acknowledgement that they cannot unship their project and cannot ship it anywhere else. The system SHALL refuse the exit if either is missing, even if the request bypasses the user interface. The reason, the founder, the time and the acknowledgement SHALL be recorded.

#### Scenario: Founder leaves
- **WHEN** a founder enters a reason, ticks the acknowledgement and confirms
- **THEN** the team is recorded as having left, with the reason, the time and the acknowledgement

#### Scenario: Missing acknowledgement
- **WHEN** a founder submits a reason without ticking the acknowledgement
- **THEN** the system refuses the exit and the team stays in the program

#### Scenario: Missing reason
- **WHEN** a founder ticks the acknowledgement with an empty reason
- **THEN** the system refuses the exit

### Requirement: Leaving ends the team's program
When the founder leaves, the whole team SHALL leave. All threads SHALL close and become read-only, no new requests SHALL be possible, and milestones SHALL freeze except that an admin SHALL still be able to record an already hit milestone as paid. The application SHALL stay approved, and nothing SHALL be removed.

#### Scenario: Team after exit
- **WHEN** the founder has left
- **THEN** every member's portal says the team left the program, shows milestones and threads read-only, and offers no request or leave actions

#### Scenario: Owed payout after exit
- **WHEN** a milestone was hit but not paid before the team left
- **THEN** an admin can still record it as paid, but cannot add, edit or mark hit any milestone

### Requirement: Admins see the exit
Admins SHALL see on the team's CRM page that the team left, who left, when, and the reason. The team SHALL be flagged in the program list until an admin opens its page.

#### Scenario: Admin reviews an exit
- **WHEN** an admin opens the page of a team that left
- **THEN** they see the founder's name, the date and the reason, and the team stops being flagged for the exit
