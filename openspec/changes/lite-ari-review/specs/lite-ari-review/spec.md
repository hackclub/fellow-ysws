# Spec Delta

## Purpose

Hands the review of Fellows Lite ships to Ari: sends each submitted ship there, accepts only authentic decisions back, and applies each decision to the ship exactly once.

## ADDED Requirements

### Requirement: Every submitted ship is sent to Ari
When a ship is submitted, the system SHALL send it to Ari's ingest endpoint under the project's identifier, with the maker's name, email and Slack id, the project's name, the ship's code URL, playable URL, screenshot and description, and the ship's technical time stated as time the program vouches for. The identifier Ari returns for the submission SHALL be recorded on the ship.

#### Scenario: First submit
- **WHEN** a participant submits ship #1 covering 6 hours of technical time
- **THEN** Ari receives one request for that project naming the maker, the ship's links and 6 hours of program-vouched time, and Ari's identifier for it is recorded

#### Scenario: Resubmit after needs changes
- **WHEN** a participant resubmits a ship Ari sent back
- **THEN** Ari receives a new request under the same project identifier, marked as an update, and the new Ari identifier replaces the old one on the ship

### Requirement: Business work is not sent to Ari
The request to Ari SHALL NOT include business time, journal entries, Lapse recordings or the project's Hackatime project as a source of time. The time it states SHALL exclude all business time.

#### Scenario: Mixed ship
- **WHEN** a ship covers 5 hours of technical time and 2 hours of business time
- **THEN** the request to Ari states 5 hours and contains no journal text or recording links

### Requirement: Reviewers in Ari are given context
The request to Ari SHALL tell the reviewer, as notes beside the ship, the ship's number, the days it covers, the name of its Hackatime project, and how much time the owner has claimed in Fellows Fund on the same Hackatime account and project.

#### Scenario: Owner has a Fund claim
- **WHEN** a ship is sent for a project whose owner has claimed 10 hours in Fellows Fund on the same Hackatime project
- **THEN** the request to Ari carries a note of a 10 hour Fund claim

#### Scenario: No Fund claim
- **WHEN** a ship is sent for a project with no Fund claim on its Hackatime project
- **THEN** the request to Ari carries a note that there is no Fund claim

### Requirement: A maker needs a Slack id to submit
Ari requires the maker's Slack id and email. A submit by a participant whose account has no Slack id or no email SHALL be refused before anything is locked, with a message asking them to sign in again with their Slack id included in what they share. The draft SHALL be kept.

#### Scenario: No Slack id
- **WHEN** a participant whose account has no Slack id submits a ship
- **THEN** the submit is refused with a message asking them to include their Slack id when signing in, and the draft is unchanged

#### Scenario: Saving a draft
- **WHEN** the same participant saves the ship as a draft without submitting
- **THEN** the draft is saved

### Requirement: Requests to Ari are signed
Every request to Ari SHALL be signed with the program's signing secret so Ari can verify it came from this system. The secret SHALL be read from configuration and SHALL NOT appear in the repository, in logs or in any page.

#### Scenario: Signed request
- **WHEN** a ship is sent to Ari
- **THEN** the request carries the time it was made and a signature made with the signing secret over that time and its body

### Requirement: Sending never blocks or loses a submission
A failure to reach Ari SHALL NOT refuse the participant's submit. A submission Ari has not yet accepted SHALL be sent again automatically until Ari accepts it or says it already has it. A request Ari refuses as invalid SHALL NOT be repeated automatically and SHALL be shown to admins with the reason Ari gave.

#### Scenario: Ari is down at submit
- **WHEN** a participant submits while Ari can't be reached
- **THEN** the ship is submitted and its days are locked, and it is sent to Ari once Ari can be reached again

#### Scenario: Ari already has it
- **WHEN** a ship is sent again and Ari answers that a ship for that project is already open
- **THEN** the ship is recorded as received by Ari with the identifier Ari gave, and is not sent again

#### Scenario: Ari refuses the request as invalid
- **WHEN** Ari answers that a field of the request is invalid
- **THEN** the ship is shown to admins as not sent with the field Ari named, and is not retried until an admin resends it

#### Scenario: Ari is not configured
- **WHEN** a ship is submitted while no ingest endpoint is configured
- **THEN** the ship is submitted, nothing is sent, and it is shown to admins as not sent

### Requirement: Decisions arrive at one authenticated endpoint
The system SHALL accept Ari's deliveries at `/api/webhooks/ari` on the Lite host. A delivery SHALL be acted on only when its signature is valid for the program's outbound secret and it was made within the last five minutes. Anything else SHALL be refused and SHALL change nothing.

#### Scenario: Valid decision
- **WHEN** Ari posts a decision with a valid signature
- **THEN** it is applied and acknowledged

#### Scenario: Wrong signature
- **WHEN** a request arrives with a missing or wrong signature
- **THEN** it is refused as unauthorised and no ship changes

#### Scenario: Replayed request
- **WHEN** a correctly signed request is delivered again long after it was made
- **THEN** it is refused and no ship changes

#### Scenario: Malformed body
- **WHEN** a correctly signed request has a body that can't be read
- **THEN** it is refused as invalid and no ship changes

### Requirement: Ari's decision decides the ship
A decision from Ari SHALL be one of approved, changes or rejected, and SHALL set the ship to approved, needs changes or rejected, recording when it was decided, that Ari decided it and who reviewed it. Ari's note to the maker SHALL be stored for the participant; when Ari sends changes or a rejection with no note, a standard sentence SHALL be stored in its place. Ari's internal notes SHALL be stored and never shown to the participant.

#### Scenario: Approve
- **WHEN** Ari approves a submitted ship
- **THEN** the ship is approved and its technical time is paid

#### Scenario: Needs changes
- **WHEN** Ari asks for changes with a note to maker
- **THEN** the ship needs changes, the note is stored for the participant, nothing is paid and the covered days are released

#### Scenario: Reject
- **WHEN** Ari rejects a ship with a note
- **THEN** the ship is rejected, the note is stored for the participant, nothing is paid and the covered days are released

#### Scenario: Changes without a note
- **WHEN** Ari asks for changes and sends an empty note
- **THEN** the ship needs changes and the participant sees a standard sentence saying the reviewer asked for changes

### Requirement: Each submission is decided once
A decision SHALL apply only to the ship of the named project that is waiting for a decision, and only when Ari's identifier matches the one recorded for that submission, if one was recorded. A repeated delivery of a decision already applied, a decision for an earlier submission, and a decision for a project with no ship under review SHALL be acknowledged and SHALL change nothing.

#### Scenario: Delivered twice
- **WHEN** Ari delivers the same approval twice
- **THEN** the ship is paid once and both deliveries are acknowledged

#### Scenario: Late decision for an old submission
- **WHEN** a decision carrying the Ari identifier of a ship's first submission arrives after the participant has resubmitted it and Ari has returned a new identifier
- **THEN** it is acknowledged and the resubmitted ship stays under review

#### Scenario: Unknown project
- **WHEN** a correctly signed decision names a project this system doesn't have
- **THEN** it is acknowledged and nothing changes

### Requirement: Ari's other events never change a ship by themselves
When Ari reports that a decision was reverted or requeued, or the result of a fraud check, the system SHALL acknowledge it, SHALL record it against the project's latest ship for admins to see, and SHALL NOT change the ship's status, its days or any coins. A report that a reviewer edited the ship's details in Ari SHALL be acknowledged and SHALL change nothing.

#### Scenario: Approval requeued in Ari
- **WHEN** Ari requeues a ship that was approved and paid
- **THEN** the ship stays approved, the coins stay paid, and admins see that Ari requeued it

#### Scenario: Reviewer edits the title in Ari
- **WHEN** Ari reports that a reviewer changed the ship's title
- **THEN** the delivery is acknowledged and the project's name here is unchanged

### Requirement: An admin can send a ship to Ari again
An admin SHALL be able to send a ship that is under review to Ari again.

#### Scenario: Resend
- **WHEN** an admin resends a ship that Ari never received
- **THEN** Ari receives it and the ship is recorded as received

#### Scenario: Resend of a ship Ari has
- **WHEN** an admin resends a ship that Ari already holds open
- **THEN** nothing changes in Ari and the ship stays recorded as received
