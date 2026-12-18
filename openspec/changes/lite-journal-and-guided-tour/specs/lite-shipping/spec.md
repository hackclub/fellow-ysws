# Spec Delta

## MODIFIED Requirements

### Requirement: The reviewer can strike Lapse entries
Before deciding a submitted ship, an admin SHALL be able to strike any journal entry it covers, and to undo a strike. The time a struck entry carries SHALL pay nothing and SHALL NOT count toward a productive day, so the multipliers of the ship's days SHALL be worked out again without it. Striking an entry that has no Lapse link SHALL change no time.

#### Scenario: Striking an entry
- **WHEN** an admin strikes the business entry for a 60-minute Lapse recording that was the only work on its day
- **THEN** that day is worth 0 coins, isn't productive, and later days in the ship are re-priced with the shorter streak

#### Scenario: Striking one of two
- **WHEN** a day has a 45-minute recording and a 15-minute recording, each linked from its own entry, and an admin strikes the entry for the 15-minute one
- **THEN** 15 minutes of that day pay nothing and the other 45 minutes are unchanged

#### Scenario: After the decision
- **WHEN** an admin tries to strike an entry in an approved ship
- **THEN** it is refused

### Requirement: The ship admin page shows the days being paid
The ship admin page SHALL show the project, its owner, every ship field and the screenshot, and a row per covered day with its Hackatime time, how much of it was recorded with Lapse, its business time and its technical time, each journal entry's kind, Lapse link if any, the time it carries and journal shown formatted, the day's multiplier, rate and coins, the total, the review history and the review form while it is submitted.

#### Scenario: Reviewing Lapse work
- **WHEN** an admin opens a submitted ship that covers three entries with Lapse links
- **THEN** each entry's link opens the recording, and its kind and journal are shown beside it

#### Scenario: Business and technical time
- **WHEN** an admin opens a submitted ship covering a day with 2 hours of Hackatime time, 40 minutes of it logged as business
- **THEN** that day's row shows 2 hours in total, 40 minutes of business time and 1 hour 20 minutes of technical time

## ADDED Requirements

### Requirement: The reviewer can change an entry's kind
Before deciding a submitted ship, an admin SHALL be able to change any journal entry it covers from business to technical or back. The day's business time, its productive status and the multipliers of the ship's days SHALL be worked out again with the new kind. The participant SHALL see the kind the reviewer set.

#### Scenario: Business work that was really coding
- **WHEN** an admin changes the only business entry on a day, linked to a 45-minute recording, to technical
- **THEN** that day's business time is 0 and its technical time is 45 minutes higher

#### Scenario: Pay is unchanged
- **WHEN** an admin changes an entry's kind on a day that is productive either way
- **THEN** the day's coins are the same as before

#### Scenario: After the decision
- **WHEN** an admin tries to change the kind of an entry in an approved ship
- **THEN** it is refused

#### Scenario: Not an admin
- **WHEN** a participant submits a change to the kind of an entry that is in a submitted ship
- **THEN** it is refused and nothing changes
