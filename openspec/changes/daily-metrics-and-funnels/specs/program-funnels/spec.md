# Spec Delta

## Purpose

Shows admins how far people get in Fellows Fund and Fellows Lite, how that changes from week to week, and who has stopped at each step.

## ADDED Requirements

### Requirement: Lite funnel
The Lite funnel SHALL have these steps: visited, signed in, joined, connected Hackatime, created a project, logged a first hour, submitted a first ship, first ship approved, shipped again, ordered from the shop.

#### Scenario: Existing participant
- **WHEN** a person joined, created a project and shipped before this feature existed
- **THEN** those steps are counted on the dates they happened

#### Scenario: Refunded order
- **WHEN** a person's only shop order was refunded
- **THEN** they do not count as having ordered

### Requirement: Fund funnel
The Fund funnel SHALL have these steps: visited, signed in, connected Hackatime, started the form, submitted, invited to interview, selected, submitted a first ship, first ship approved, shipped again. Application and ship steps count for the founder.

#### Scenario: Aid applicant
- **WHEN** a person submits an aid application without connecting Hackatime
- **THEN** they count as submitted and not as connected

#### Scenario: Selected without an interview
- **WHEN** an application is approved without an interview
- **THEN** the founder counts as selected and not as interviewed

### Requirement: Programs are counted separately
Every recorded event SHALL belong to one program. Lite activity SHALL NOT change Fund funnel numbers or who receives Fund Slack outreach.

#### Scenario: Lite-only person
- **WHEN** a person signs in to Lite and never to Fund
- **THEN** they are in the Lite funnel only
- **AND** they are not in the Fund group "signed in, never started the form"

### Requirement: Lite visits
Opening Lite's home page or a public project page SHALL record at most one visit per browser per UTC day. Bots SHALL be skipped, and no IP address or user agent stored.

#### Scenario: Visitor signs in later
- **WHEN** a visitor opens the Lite home page and signs in to Lite the next day
- **THEN** the visit and the sign-in belong to one person

#### Scenario: Link preview
- **WHEN** a chat app fetches a public project page for a preview
- **THEN** no visit is recorded

### Requirement: Weekly groups
The funnel SHALL group people by the week, starting Monday UTC, of their first known step, and show for each week how many reached each step, as a count and a share of the group.

#### Scenario: Slow progress
- **WHEN** a person first visits in week 1 and ships in week 3
- **THEN** the ship counts in week 1's row

#### Scenario: Missing earlier step
- **WHEN** a person has a later step but no record of a required earlier one
- **THEN** they count as having reached the earlier one

#### Scenario: Optional step
- **WHEN** a Fund person has no record of connecting Hackatime or being interviewed
- **THEN** a later step does not imply it

### Requirement: Time between steps
The funnel SHALL show the median time from the previous required step, using only people with a recorded date for both.

#### Scenario: Unknown date
- **WHEN** a step is only implied by a later one
- **THEN** that person is left out of the median

### Requirement: Stuck lists
For each step after sign-in, an admin SHALL be able to list signed-in people whose furthest step it is, with name, date reached and a link to their admin page where one exists.

#### Scenario: Connected but never made a project
- **WHEN** an admin opens the list for "connected Hackatime" on Lite
- **THEN** it shows people who connected and went no further, longest waiting first

#### Scenario: Person left or was refused
- **WHEN** a person was cut, banned or left the program
- **THEN** they are not in any stuck list for that program

#### Scenario: Not an admin
- **WHEN** a non-admin requests a list
- **THEN** access is refused
