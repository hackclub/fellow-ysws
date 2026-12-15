# Spec Delta

## Purpose

Decides whether a person is new to Hack Club by looking them up in the unified database, and gives a team with a new member financial aid on the Fellows Fund application without a self-reported request.

## ADDED Requirements

### Requirement: Newcomer check by email
The system SHALL check whether a signed-in person is new to Hack Club by looking up the email from their Hack Club Auth sign-in in the unified database. A person with no matching record SHALL be recorded as new, and a person with at least one matching record SHALL be recorded as not new. Matching SHALL ignore letter case and SHALL use the email only.

#### Scenario: No record in the unified database
- **WHEN** a person signs in with an email that has no record in the unified database
- **THEN** they are recorded as new to Hack Club

#### Scenario: Record found
- **WHEN** a person signs in with an email that has one or more records in the unified database
- **THEN** they are recorded as not new to Hack Club

#### Scenario: Email differs only by case
- **WHEN** a person signs in as `Ana@Example.com` and the unified database holds `ana@example.com`
- **THEN** they are recorded as not new to Hack Club

#### Scenario: Email containing a quote character
- **WHEN** a person's email contains an apostrophe
- **THEN** the lookup matches that exact email and no other record

### Requirement: Result is stored once
The system SHALL store each person's newcomer result together with the time it was checked, and SHALL NOT look the person up again once a result is stored.

#### Scenario: Later sign-in
- **WHEN** a person with a stored result signs in again
- **THEN** no lookup is made and the stored result is unchanged

#### Scenario: Person gains a record later
- **WHEN** a person recorded as new later gets a record in the unified database
- **THEN** their stored result still says new

### Requirement: Failed lookups never grant aid
A lookup that fails for any reason (timeout, rate limit, rejected token, unexpected response, or the unified database not being configured) SHALL store no result and SHALL NOT be treated as new. The system SHALL try the lookup again the next time the person signs in or opens the application flow. A failed lookup SHALL NOT block signing in or applying.

#### Scenario: Unified database times out at sign-in
- **WHEN** the lookup times out while a person is signing in
- **THEN** sign-in completes, no result is stored, and the person is not treated as new

#### Scenario: Retry after a failure
- **WHEN** a person whose earlier lookup failed opens the apply page and the unified database is reachable
- **THEN** the lookup runs and its result is stored

#### Scenario: Sign-in gave no email
- **WHEN** Hack Club Auth returns no email for a person
- **THEN** no lookup is made, no result is stored, and the person is not treated as new

#### Scenario: Not configured
- **WHEN** the unified database settings are missing
- **THEN** no lookups are made and the application behaves as it does without this capability

### Requirement: Read-only access to the unified database
The system SHALL only read from the unified database, using credentials separate from those used to write YSWS records, and SHALL NOT write the person's email or lookup outcome to logs.

#### Scenario: Lookup makes no writes
- **WHEN** a newcomer check runs
- **THEN** the only request sent to the unified database is a read that matches on the email field

### Requirement: Team-wide automatic aid
A team SHALL be eligible for automatic financial aid when at least one of its current members, founder or partner, has a stored result of new. Eligibility SHALL cover every member of the team, including members who are not new. A solo applicant counts as a team of one.

#### Scenario: New solo founder
- **WHEN** a founder recorded as new opens the apply form with no partners
- **THEN** the form offers financial aid with no reason to write and no fee

#### Scenario: One new partner on a team of returning members
- **WHEN** a team has a founder recorded as not new and one partner recorded as new
- **THEN** the team is eligible for automatic aid

#### Scenario: Nobody is new
- **WHEN** every member of a team is recorded as not new
- **THEN** the team is not eligible for automatic aid

#### Scenario: Unknown members
- **WHEN** a team's only members have no stored result
- **THEN** the team is not eligible for automatic aid

### Requirement: Automatic aid application
An eligible team's founder SHALL be able to submit on the aid path with the video and "how did you hear" answer only: no aid reason, no "new to Hack Club" acknowledgement and no "once only" acknowledgement. Automatic aid SHALL NOT require the founder's one-time aid request to be unused and SHALL NOT use it up. An eligible team SHALL still be able to apply with a Hackatime project instead.

#### Scenario: Submit with automatic aid
- **WHEN** the founder of an eligible team submits on the aid path with a valid video link, a "how did you hear" answer and the video acknowledgement
- **THEN** the application is accepted with no fee and no aid reason

#### Scenario: Founder already used their aid request
- **WHEN** the founder of an eligible team has used their one self-reported aid request before
- **THEN** they can still submit with automatic aid

#### Scenario: Eligible team pays anyway
- **WHEN** the founder of an eligible team chooses to apply with a Hackatime project
- **THEN** the project path works as it does for any team

### Requirement: Eligibility is decided at submission
The system SHALL decide automatic aid from the team as it stands when the application is submitted. If the team is no longer eligible at that moment, the system SHALL refuse an aid submission that has no reason and tell the founder why, without storing anything.

#### Scenario: New partner leaves before submit
- **WHEN** the only new member leaves the team after the founder opened the form, and the founder then submits with automatic aid
- **THEN** the submission is refused with a message that the team changed, and no application is stored

#### Scenario: Resubmission after "Needs changes"
- **WHEN** an automatic-aid application is marked "Needs changes" and the founder resubmits
- **THEN** eligibility is decided again from the team at the new submission

### Requirement: Self-reported aid stays as the fallback
A team that is not eligible for automatic aid SHALL be able to request financial aid exactly as before: a written reason, all acknowledgements, and the one-request-per-person rule, reviewed by an admin.

#### Scenario: Returning member requests aid
- **WHEN** a founder recorded as not new, on a team with no new member, checks "Request financial aid"
- **THEN** the form asks for the aid reason and every acknowledgement, and the one-request rule applies

#### Scenario: Lookup failed
- **WHEN** a founder with no stored result, on a team with no new member, opens the apply form
- **THEN** the self-reported aid path and the project path are both available as before

### Requirement: Aid basis is recorded and shown to reviewers
Each aid application SHALL record whether aid was automatic or self-reported, and each automatic-aid application SHALL record which members were new at submission. The admin view of an application SHALL show both. Automatic aid SHALL NOT change how an application is reviewed: it goes through the same decisions and interview round as any other.

#### Scenario: Reviewer opens an automatic-aid application
- **WHEN** an admin opens an application submitted with automatic aid by a team whose partner Ben was new
- **THEN** the view says aid was automatic and names Ben as new to Hack Club, and shows no aid reason

#### Scenario: Reviewer opens a self-reported aid application
- **WHEN** an admin opens an aid application submitted with a written reason
- **THEN** the view says aid was self-reported and shows the reason

#### Scenario: Review of an automatic-aid application
- **WHEN** an admin decides an automatic-aid application
- **THEN** the same decisions are available as for any aid application
