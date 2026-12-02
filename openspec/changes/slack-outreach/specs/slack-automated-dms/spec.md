# Spec Delta

## Purpose

The Slack DMs the platform sends on its own, with no admin action: a welcome when someone first signs in, and a neutral nudge to check the dashboard whenever their application or prototype is reviewed.

## ADDED Requirements

### Requirement: Welcome DM on first sign-in
When a person signs in with Hack Club for the first time, the system SHALL queue one welcome DM to them, due right away. It says the admin is excited to see what they ship, that applications are still open, and that we're looking for cool ideas to fund, with a link to apply. Signing in again SHALL NOT queue another.

#### Scenario: New person signs in
- **WHEN** someone with no existing account completes Hack Club sign-in
- **THEN** a welcome DM is queued for them and sent on the sender's next run

#### Scenario: Returning person signs in
- **WHEN** someone who already has an account signs in again
- **THEN** no welcome DM is queued

#### Scenario: Concurrent first sign-ins
- **WHEN** the same person completes two first sign-ins at the same moment
- **THEN** exactly one welcome DM is queued

### Requirement: Review update after an application decision
When an admin records any application decision in either round, the system SHALL queue a review_update DM to every member of that application. This covers interview, approve, select, needs changes, cut and fraud.

#### Scenario: Team gets needs changes
- **WHEN** an admin marks a team's application as needs changes
- **THEN** the founder and each partner on that application get a review_update DM

#### Scenario: Interview round decision
- **WHEN** an admin records the final decision after an interview
- **THEN** every member of the application gets a review_update DM

### Requirement: Review update after a prototype review
When an admin reviews a prototype (approve or needs changes), the system SHALL queue a review_update DM to the founder of its application.

#### Scenario: Prototype needs changes
- **WHEN** an admin marks a prototype as needs changes
- **THEN** the founder gets a review_update DM

### Requirement: Review update reveals nothing
A review_update DM SHALL say only that there's an update on their dashboard, with a link to it. It SHALL NOT include or hint at the decision, the status, the reviewer, or any note or justification.

#### Scenario: Fraud rejection
- **WHEN** an application is rejected for fraud
- **THEN** its members' review_update DM reads the same as one for an approval

### Requirement: No duplicate review updates
If a person already has a review_update DM queued and not yet sent, the system SHALL NOT queue another for them.

#### Scenario: Two reviews within a minute
- **WHEN** an admin decides a team's application and reviews its prototype before the sender runs
- **THEN** the founder gets one review_update DM, not two

#### Scenario: Second review after the first was sent
- **WHEN** a person's first review_update has been sent and a later review happens
- **THEN** a new review_update is queued for them
