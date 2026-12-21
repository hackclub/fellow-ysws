# Spec Delta

## Purpose

Gives admins a day-by-day view of visits, coding and shipping for Fellows Fund and Fellows Lite, so they can see what changed since yesterday.

## ADDED Requirements

### Requirement: Admin daily view
Each site's admin area SHALL have a metrics page showing one row per UTC day for a chosen date range, with charts, for Fund, Lite or both. It SHALL default to the last 30 days and the site's own program.

#### Scenario: Open on Lite
- **WHEN** an admin opens the metrics page on the Lite site
- **THEN** they see Lite's last 30 days and can switch to Fund or both

#### Scenario: Quiet day
- **WHEN** nothing happened on a day in the range
- **THEN** that day is shown with zeros

#### Scenario: Not an admin
- **WHEN** anyone who is not an admin requests the page or its data
- **THEN** access is refused

### Requirement: Daily numbers
The view SHALL show, per day: unique visitors, first sign-ins, active coders, hours coded, new ships, resubmissions, approved ships, hours submitted and hours approved. Admin accounts SHALL be left out.

#### Scenario: Active coder
- **WHEN** a person has at least one minute of linked time on a day
- **THEN** they count once as an active coder that day

#### Scenario: Both programs
- **WHEN** a signed-in person is active in Fund and Lite on the same day and "both" is chosen
- **THEN** they count once and their overlapping time counts once

### Requirement: Comparisons
Headline numbers SHALL be for the latest complete day and compare it with the day before and with the average of the 7 days before it. Today SHALL be marked as unfinished and left out of comparisons.

#### Scenario: Yesterday against the day before
- **WHEN** 12 hours were coded yesterday and 8 the day before
- **THEN** the headline shows 12 hours, up 4

#### Scenario: Previous value is zero
- **WHEN** the earlier value is zero
- **THEN** the change is shown as an amount with no percentage

### Requirement: Every submission is kept
The system SHALL record each ship submission with its time and hours, in the same step that submits the ship, and never change it afterwards.

#### Scenario: Resubmission
- **WHEN** a ship submitted on Monday is sent back and resubmitted on Thursday
- **THEN** Monday still shows one new ship and Thursday shows one resubmission

#### Scenario: Submit fails
- **WHEN** a submission is refused
- **THEN** nothing is recorded

### Requirement: Hours submitted count once
A ship's hours SHALL count on the day it was first submitted. A resubmission SHALL add only the hours above the most that ship had submitted before.

#### Scenario: More hours the second time
- **WHEN** a ship is submitted with 10 hours and resubmitted with 13
- **THEN** the first day gets 10 hours and the second gets 3

#### Scenario: Fewer hours the second time
- **WHEN** a ship is submitted with 10 hours and resubmitted with 9
- **THEN** the second day gets 0 hours

### Requirement: Hours approved
Approved hours SHALL count on the day of approval: the hours put into a Fund ship, or a Lite ship's covered hours less any technical time the reviewer cut.

#### Scenario: Lite ship approved for less
- **WHEN** a Lite ship covers 10 hours and 2 technical hours are cut
- **THEN** 8 hours count as approved that day

### Requirement: Gaps in the data are visible
The view SHALL say how many linked people's hours are being read, how many must reconnect, when hours were last read, and which past figures are estimates.

#### Scenario: Some people have not reconnected
- **WHEN** 34 of 52 people with linked projects have stored access
- **THEN** the page says hours cover 34 of 52 people

#### Scenario: Submission from before this feature
- **WHEN** a ship had been resubmitted before submissions were recorded
- **THEN** its submission is shown on the last known date and marked as an estimate
