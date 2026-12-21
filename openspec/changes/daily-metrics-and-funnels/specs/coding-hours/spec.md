# Spec Delta

## Purpose

Measures how long participants code each day on the projects they linked to a program, using the Hackatime access they gave, without needing them to be on the site.

## ADDED Requirements

### Requirement: Hackatime access is kept encrypted
When background reading is on and a person connects Hackatime on either site, the system SHALL store their access encrypted and bound to their account. It MUST NOT appear in logs, pages or error messages.

#### Scenario: Person connects
- **WHEN** a person finishes connecting Hackatime on Fund or Lite
- **THEN** their access is stored encrypted and a first read is due

#### Scenario: Person connects again
- **WHEN** a person who already has stored access connects again
- **THEN** the new access replaces the old one

#### Scenario: Background reading is off
- **WHEN** a person connects while background reading is switched off
- **THEN** no access is stored and connecting works as it does today

### Requirement: People are told before they connect
Every place that starts a Hackatime connection SHALL say that we keep access to read time on linked projects in the background, and that they can disconnect.

#### Scenario: Connect prompt
- **WHEN** a person sees a button or link that connects Hackatime while background reading is on
- **THEN** the notice is shown next to it

### Requirement: People can disconnect
A signed-in person SHALL be able to disconnect Hackatime on either site. Disconnecting deletes the stored access and stops background reads for both programs. Signing out SHALL NOT disconnect.

#### Scenario: Disconnect
- **WHEN** a person disconnects
- **THEN** their stored access is deleted and no further background read happens
- **AND** daily hours already recorded stay

#### Scenario: Sign out
- **WHEN** a connected person signs out
- **THEN** background reads continue

### Requirement: Only linked projects are read
The system SHALL read time only for Hackatime projects linked to a program, and SHALL NOT store project names or time from any other project.

#### Scenario: Unlinked project
- **WHEN** a person codes on a Hackatime project they never linked
- **THEN** that time is not requested, stored or counted

#### Scenario: Lite project
- **WHEN** a Lite project is linked to several Hackatime projects
- **THEN** each is read from the moment it was linked

#### Scenario: Fund project
- **WHEN** a person's project is on a live Fund application, a partner's saved project or a Fund ship
- **THEN** it is read from their first Fund sign-in or their application, whichever is earlier

#### Scenario: No longer in the Fund
- **WHEN** a person's application is cut or rejected for fraud, or their team leaves the program
- **THEN** their Fund projects are no longer read and their past hours stay

### Requirement: Hours are recorded per UTC day
The system SHALL record whole seconds per person, per program and per UTC day, plus a combined figure across both programs.

#### Scenario: Session crosses midnight
- **WHEN** a person codes from 23:30 to 00:30 UTC
- **THEN** each of the two days gets 30 minutes

#### Scenario: Overlapping projects
- **WHEN** two linked projects of one person have time in the same minutes
- **THEN** those minutes count once

### Requirement: Recent days are read again
The system SHALL read each connected person at least every 6 hours while the service is healthy, replacing the last 7 days each time. The first read SHALL cover their whole linked history.

#### Scenario: Time arrives late
- **WHEN** time for three days ago reaches Hackatime today
- **THEN** the next read adds it to that earlier day

#### Scenario: Hackatime loses time
- **WHEN** a day inside the window no longer has time in Hackatime
- **THEN** that day becomes zero

### Requirement: Failed reads never change numbers
If any part of a person's read fails, the system SHALL leave all their recorded hours unchanged and try again later with growing gaps.

#### Scenario: Hackatime is down
- **WHEN** one project read succeeds and the next fails
- **THEN** none of that person's days change and a retry is scheduled

#### Scenario: Access refused
- **WHEN** Hackatime says the stored access is no longer valid
- **THEN** the stored access is deleted and the person counts as needing to reconnect

### Requirement: Background hours never affect pay
Background reading SHALL NOT change Lite days, streaks, coins, ship contents or review amounts.

#### Scenario: Day already in a ship
- **WHEN** a background read finds more time on a day a Lite ship covers
- **THEN** the daily metric may change and the ship and its pay do not
