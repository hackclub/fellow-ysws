# Spec Delta

## Purpose

Records what a Fellows Lite participant did each day, from Hackatime time and from Lapse recordings with a business journal, and turns consecutive productive days into a streak multiplier.

## ADDED Requirements

### Requirement: Daily Hackatime time is read per project
When a participant with a Hackatime connection opens their dashboard, the system SHALL read, for each of their projects, the time Hackatime reports on the linked project for each unpaid day since the project was created, using the participant's own connection. Time from before the project was created in Lite SHALL NOT be recorded.

#### Scenario: Catching up after days away
- **WHEN** a participant who coded on Monday, Tuesday and Wednesday first opens their dashboard on Thursday
- **THEN** each of those three days shows its own Hackatime time

#### Scenario: Time from before the project existed
- **WHEN** a participant links a Hackatime project that already has 40 hours logged
- **THEN** none of those 40 hours appear in the daily log

#### Scenario: Hackatime not connected
- **WHEN** a participant opens their dashboard without a Hackatime connection
- **THEN** the days already recorded are shown with when they were last read, and they are asked to connect Hackatime

#### Scenario: Hackatime unreachable
- **WHEN** Hackatime can't be reached during the read
- **THEN** the days already recorded are kept unchanged and a message says the read failed

### Requirement: Unpaid days follow Hackatime; paid days never change
Each read SHALL replace the recorded Hackatime time of every unpaid day that isn't in a ship under review with what Hackatime now reports. Days in a ship under review and days already paid SHALL NOT change.

#### Scenario: Late heartbeats
- **WHEN** Hackatime now reports 50 minutes for an unpaid day previously recorded as 20 minutes
- **THEN** that day shows 50 minutes and the streak is worked out again

#### Scenario: Paid day
- **WHEN** Hackatime now reports a different time for a day that was already paid
- **THEN** the paid day keeps the time it was paid on

### Requirement: Business work is logged with a Lapse link and a journal
A participant SHALL be able to add a Lapse entry to one of their projects: a Lapse link, a stated duration of 1 to 480 minutes, and a journal entry of 100 to 4000 characters about what they learned about the business. An entry without a journal SHALL be refused. Hackatime days SHALL NOT need a journal.

#### Scenario: Complete entry
- **WHEN** a participant submits a Lapse link, 45 minutes and a 300-character journal
- **THEN** the entry is saved on today's day for that project

#### Scenario: Missing journal
- **WHEN** a participant submits a Lapse link and a duration with no journal
- **THEN** it is refused with a field error on the journal

#### Scenario: Not a Lapse link
- **WHEN** the link isn't an https link on an accepted Lapse address
- **THEN** it is refused with a field error on the link

#### Scenario: Hackatime-only day
- **WHEN** a participant codes for an hour and adds no Lapse entry
- **THEN** the day is recorded without asking for a journal

### Requirement: A Lapse entry belongs to the day it is added
A Lapse entry SHALL be dated to the current day in the participant's timezone when it is added, and SHALL NOT be backdated or moved. The same Lapse link SHALL NOT be used in more than one entry by anyone. The participant SHALL be able to delete an entry until it is in a submitted ship.

#### Scenario: Backdating
- **WHEN** a request tries to add a Lapse entry for an earlier day
- **THEN** the entry is dated today regardless

#### Scenario: Reused link
- **WHEN** a Lapse link that is already in any entry is submitted again
- **THEN** it is refused with a field error

#### Scenario: Deleting after submit
- **WHEN** a participant tries to delete an entry that is in a ship under review or an approved ship
- **THEN** it is refused

### Requirement: A productive day needs 30 minutes from one source
A participant's day SHALL be productive when their Hackatime time that day, across their projects, is 30 minutes or more, or when their Lapse durations that day, not counting struck entries, total 30 minutes or more. The two sources SHALL NOT be added together to reach 30 minutes.

#### Scenario: Hackatime day
- **WHEN** a participant has 35 minutes of Hackatime time and no Lapse entry on a day
- **THEN** the day is productive

#### Scenario: Lapse day
- **WHEN** a participant has no Hackatime time and one 30-minute Lapse entry on a day
- **THEN** the day is productive

#### Scenario: Split across sources
- **WHEN** a participant has 20 minutes of Hackatime time and a 20-minute Lapse entry on a day
- **THEN** the day is not productive

### Requirement: Days are measured in the participant's timezone
A day SHALL run from midnight to midnight in the participant's timezone, for Hackatime time, Lapse entries and the streak alike.

#### Scenario: Late-night work
- **WHEN** a participant in Los Angeles codes from 11:00 pm to 11:45 pm local time
- **THEN** those 45 minutes belong to that local day, not the next day

### Requirement: The streak multiplier grows by 0.01 per productive day
A day's multiplier SHALL be 1.00 on the first productive day of a streak and 0.01 higher on each consecutive productive day after it, never above 2.00. A day that isn't productive SHALL have a multiplier of 1.00 and SHALL end the streak, so the next productive day starts again at 1.00.

#### Scenario: Building a streak
- **WHEN** a participant has 10 productive days in a row
- **THEN** the multipliers for those days are 1.00, 1.01, up to 1.09

#### Scenario: Cap
- **WHEN** a participant has 150 productive days in a row
- **THEN** day 101 and every day after it has a multiplier of 2.00

#### Scenario: Missed day
- **WHEN** a participant with a 40-day streak has a day that isn't productive, then a productive day
- **THEN** the missed day's multiplier is 1.00 and the next productive day's multiplier is 1.00

#### Scenario: Earlier days keep their multiplier
- **WHEN** a streak resets
- **THEN** the multipliers of the days before the reset are unchanged

### Requirement: Today doesn't break the streak until it ends
While the current day is still in progress and not yet productive, the streak shown SHALL be the streak through yesterday, and the day SHALL count as missed only once it has ended.

#### Scenario: Morning of a streak day
- **WHEN** a participant with a 12-day streak opens the dashboard before doing anything today
- **THEN** it shows a 12-day streak and that today still needs 30 minutes

### Requirement: The dashboard shows the streak and today's progress
The dashboard SHALL show the participant's current streak length, the multiplier today would earn, today's minutes from Hackatime and from Lapse against the 30-minute mark, and when Hackatime was last read.

#### Scenario: Partway through a day
- **WHEN** a participant on a 5-day streak has 10 minutes of Hackatime time today
- **THEN** the dashboard shows a 5-day streak, a multiplier of 1.05 for today, and 10 of 30 minutes from Hackatime
