# Spec Delta

## Purpose

Lets an accepted team ask the program for a meeting or for a resource or connection, and lets admins and the team talk it through on the platform, with admin replies also reaching the team's Slack.

## ADDED Requirements

### Requirement: Opening a request
Any member of a team in the program SHALL be able to open a request of kind "meeting" or "resource" with a non-empty text message. The request SHALL become a thread visible to every member of the team and to admins. A team that has left the program SHALL NOT be able to open requests.

#### Scenario: Partner requests a connection
- **WHEN** a partner opens a resource request asking for an intro to a game publisher
- **THEN** a resource thread is created with their message, every team member can see it, and the team is flagged in the admin program list

#### Scenario: Meeting request
- **WHEN** a founder opens a meeting request with a message
- **THEN** a meeting thread is created and flagged for admins

#### Scenario: Blank request refused
- **WHEN** a member submits a request with an empty message
- **THEN** the system refuses it

#### Scenario: Not in the program
- **WHEN** someone who isn't a member of a team in the program, or whose team has left, tries to open a request
- **THEN** the system refuses it

### Requirement: Thread conversation
Team members and admins SHALL be able to reply in a thread with non-empty text. Messages SHALL be shown oldest first with the author's name and time; admin authors SHALL be labeled as the program team. Updates SHALL arrive on page load or after posting; no live push is required.

#### Scenario: Back and forth
- **WHEN** an admin replies and a team member later replies again
- **THEN** both messages appear in order in the thread for the team and for admins

#### Scenario: Only the team and admins can read a thread
- **WHEN** a user who is not on the team and not an admin requests a thread
- **THEN** they get not found

### Requirement: Thread state
A thread SHALL be open or resolved. Admins SHALL be able to resolve and reopen a thread. A team reply on a resolved thread SHALL reopen it. When the team leaves the program, every thread SHALL be closed for good and become read-only for everyone.

#### Scenario: Admin resolves
- **WHEN** an admin resolves a meeting thread after the meeting is booked
- **THEN** it shows as resolved to the team and admins

#### Scenario: Team reply reopens
- **WHEN** a team member replies on a resolved thread
- **THEN** it becomes open and the team is flagged for admins

### Requirement: Unread indicators
Admins SHALL see which threads have team messages no admin has read since they were posted; opening the thread as an admin SHALL mark them read. Team members SHALL see which threads have admin replies the team has not opened since; any member opening the thread SHALL mark them read for the team.

#### Scenario: Admin reads a thread
- **WHEN** an admin opens a flagged thread
- **THEN** it is no longer unread, and the team stops being flagged if nothing else flags it

#### Scenario: Team sees a new reply
- **WHEN** an admin replies to a thread
- **THEN** the team's portal marks that thread as having a new reply until a member opens it

### Requirement: Slack mirroring of admin replies
When Slack is configured and an admin replies, the system SHALL post the reply's full text plus a link to the thread into one Slack group DM between the token owner and every team member who has a Slack ID. The post SHALL be made with the token owner's user token, so it appears to come from them, not from a bot.

#### Scenario: Reply reaches the team on Slack
- **WHEN** the admin who owns the Slack token replies in a thread of a 3-person team whose members all have Slack IDs
- **THEN** one group DM with the admin and those 3 people receives the reply text followed by a link back to the thread

#### Scenario: One member on Slack
- **WHEN** only one team member has a Slack ID
- **THEN** the reply goes to a direct message with that member

### Requirement: Slack sender must match the replying admin
A reply SHALL only be mirrored to Slack when the replying admin's Slack ID matches the Slack user who owns the configured token. Replies from other admins SHALL be saved on the platform only and marked as not sent to Slack, so no admin's words appear in Slack under another admin's name.

#### Scenario: Another admin replies
- **WHEN** an admin whose Slack ID differs from the token owner's replies
- **THEN** the reply is saved and shown, nothing is posted to Slack, and the CRM shows it was not sent to Slack

### Requirement: Slack delivery never blocks a reply
A reply SHALL be saved even if Slack is not configured, no team member has a Slack ID, or the Slack post fails. Each admin reply SHALL record its Slack outcome (sent, skipped with a reason, or failed), shown to admins only, and admins SHALL be able to retry a failed post. Team member messages SHALL NOT be posted to Slack.

#### Scenario: Slack is down
- **WHEN** an admin replies and the Slack post fails
- **THEN** the reply is saved and visible to the team on the platform, and admins see "Slack delivery failed" with a retry action

#### Scenario: Members missing from Slack
- **WHEN** some team members have no Slack ID
- **THEN** the DM goes to those who do, and admins see which members were not reached on Slack

#### Scenario: Slack not configured
- **WHEN** no Slack token is configured
- **THEN** replies work normally and are marked as not sent to Slack
