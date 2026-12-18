# Spec Delta

## MODIFIED Requirements

### Requirement: Business work is logged with a Lapse link and a journal
A participant SHALL be able to add a journal entry to one of their projects: a kind, either business or technical; a journal of 300 to 8000 characters, written in markdown, about what they got done, what they learned and how they thought about it; and optionally a Lapse link. An entry SHALL NOT ask for or accept a duration. An entry without a kind or without a journal SHALL be refused. Hackatime days SHALL NOT need a journal.

#### Scenario: Complete entry
- **WHEN** a participant submits a business entry with a Lapse link and a 600-character journal
- **THEN** the entry is saved on today's day for that project

#### Scenario: Technical entry without a recording
- **WHEN** a participant submits a technical entry with a 400-character journal and no Lapse link
- **THEN** the entry is saved

#### Scenario: Missing journal
- **WHEN** a participant submits an entry with no journal
- **THEN** it is refused with a field error on the journal

#### Scenario: Too short
- **WHEN** a participant submits a 120-character journal
- **THEN** it is refused with a field error saying at least 300 characters are needed

#### Scenario: Missing kind
- **WHEN** a participant submits an entry without saying whether it is business or technical
- **THEN** it is refused with a field error on the kind

#### Scenario: Not a Lapse link
- **WHEN** a link is given that isn't an https link on an accepted Lapse address
- **THEN** it is refused with a field error on the link

#### Scenario: A duration is sent anyway
- **WHEN** a request includes a number of minutes
- **THEN** it is ignored and changes nothing about the entry or the day

#### Scenario: Hackatime-only day
- **WHEN** a participant codes for an hour and adds no entry
- **THEN** the day is recorded without asking for a journal

### Requirement: A Lapse entry belongs to the day it is added
A journal entry SHALL be dated to the current day in the participant's timezone when it is added, and SHALL NOT be backdated or moved. The same Lapse link SHALL NOT be used in more than one entry by anyone. The participant SHALL be able to delete an entry until it is in a submitted ship.

#### Scenario: Backdating
- **WHEN** a request tries to add an entry for an earlier day
- **THEN** the entry is dated today regardless

#### Scenario: Reused link
- **WHEN** a Lapse link that is already in any entry is submitted again
- **THEN** it is refused with a field error

#### Scenario: Two entries without links
- **WHEN** a participant adds two entries on the same day, neither with a Lapse link
- **THEN** both are saved

#### Scenario: Deleting after submit
- **WHEN** a participant tries to delete an entry that is in a ship under review or an approved ship
- **THEN** it is refused

### Requirement: A productive day needs 30 minutes from one source
A participant's day SHALL be productive when their technical time that day, across their projects, is 30 minutes or more, or when their business time that day is 30 minutes or more. Technical time SHALL be the day's Hackatime time less its business time and less any time the reviewer struck. The two SHALL NOT be added together to reach 30 minutes.

#### Scenario: Coding day
- **WHEN** a participant has 35 minutes of Hackatime time, none of it from Lapse, on a day
- **THEN** the day is productive

#### Scenario: Business day
- **WHEN** a participant's only time on a day is a 30-minute Lapse recording, logged in a business entry
- **THEN** the day is productive

#### Scenario: Split across the two
- **WHEN** a participant has 20 minutes of technical time and 20 minutes of business time on a day
- **THEN** the day is not productive

### Requirement: The dashboard shows the streak and today's progress
The dashboard SHALL show the participant's current streak length, the multiplier today would earn, today's technical minutes and business minutes against the 30-minute mark, and when Hackatime was last read.

#### Scenario: Partway through a day
- **WHEN** a participant on a 5-day streak has 10 minutes of technical time today
- **THEN** the dashboard shows a 5-day streak, a multiplier of 1.05 for today, and 10 of 30 technical minutes

## ADDED Requirements

### Requirement: Lapse time is read from Hackatime
Each read of a project's days SHALL also record, for every day it may change, how much of that day's Hackatime time was recorded with Lapse. That time SHALL already be part of the day's Hackatime time and SHALL NOT be added to it. Days in a ship under review and paid days SHALL NOT change.

#### Scenario: A lapsed hour
- **WHEN** a participant codes for one hour in their editor and records one hour with Lapse on the same project and day
- **THEN** the day shows 2 hours of Hackatime time, 1 hour of it from Lapse

#### Scenario: No Lapse
- **WHEN** a participant only codes in their editor
- **THEN** the day's Lapse time is 0

#### Scenario: Hackatime unreachable for either read
- **WHEN** Hackatime answers the time read but not the read that tells Lapse time apart
- **THEN** the days already recorded are kept unchanged and a message says the read failed

### Requirement: Business time comes from entries marked as business
An entry with a Lapse link SHALL carry the time of the recording it links to, on the day or days that time was recorded, when that recording was sent to Hackatime under the entry's project. A day's business time SHALL be the time carried on that day by entries marked business that aren't struck. Lapse time that no entry links to SHALL count as technical. An entry without a Lapse link SHALL carry no time.

#### Scenario: One business recording
- **WHEN** a participant records 40 minutes with Lapse on a project and adds a business entry linking to that recording
- **THEN** the day's business time is 40 minutes

#### Scenario: A technical recording
- **WHEN** a participant records 40 minutes with Lapse and adds a technical entry linking to it
- **THEN** the day's business time is 0 and all of its time is technical

#### Scenario: Mixed day
- **WHEN** a day has a 45-minute recording linked from a business entry and a 15-minute recording linked from a technical entry
- **THEN** the day's business time is 45 minutes

#### Scenario: Recording with no entry
- **WHEN** a day has 40 minutes of Lapse time and no entry
- **THEN** the day's business time is 0 and all of its time is technical

#### Scenario: Business entry with no recording
- **WHEN** a day's only entry is a business entry without a Lapse link
- **THEN** the day's business time is 0

#### Scenario: Journal written the next day
- **WHEN** a participant records 40 minutes with Lapse on Monday and adds a business entry linking to it on Tuesday
- **THEN** Monday's business time is 40 minutes and Tuesday's is unchanged

#### Scenario: Recording on another project
- **WHEN** an entry on project A links to a recording that was sent to Hackatime under project B
- **THEN** the entry carries no time

#### Scenario: Not a recording's address
- **WHEN** a Lapse link is given that isn't the address of a recording
- **THEN** it is refused with a field error on the link

### Requirement: The form says how time is counted and that the writing is the participant's own
The journal form SHALL say that time is counted automatically through Hackatime, including time recorded with Lapse, and that nothing needs to be typed for it. It SHALL say that the entry must be written by the participant themselves, with no AI, and that business time only counts when it was recorded with Lapse and the entry links to that recording. It SHALL prompt for what they got done, what they learned and how they thought about it.

#### Scenario: Opening the form
- **WHEN** a participant opens the workbench with a project
- **THEN** the form shows no duration field, and states the Hackatime, no-AI and recording-link rules beside the fields they apply to

### Requirement: Journals are shown as formatted text
Wherever a journal is read, its markdown SHALL be shown formatted: paragraphs, emphasis, lists, headings, quotes, code and links. Raw HTML in a journal SHALL be shown as text and never interpreted. Images SHALL NOT be loaded. Links SHALL open in a new tab without passing the page's address. The form SHALL let the participant see the entry formatted before adding it.

#### Scenario: A list
- **WHEN** a journal contains three lines starting with "- "
- **THEN** it is shown as a three-item list

#### Scenario: Script in a journal
- **WHEN** a journal contains a script tag
- **THEN** the tag is shown as text and nothing runs

#### Scenario: Image in a journal
- **WHEN** a journal contains markdown for an image on another site
- **THEN** no request is made to that site

#### Scenario: Preview
- **WHEN** a participant switches the form to its preview
- **THEN** what they have typed is shown formatted, and switching back keeps the text
