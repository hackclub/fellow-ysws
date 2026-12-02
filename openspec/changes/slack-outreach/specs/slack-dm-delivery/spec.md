# Spec Delta

## Purpose

How the platform delivers one-to-one Slack DMs to participants from the admin's personal Slack account. Messages are queued, throttled, and recorded, and every send enforces the person's opt-out (a STOP reply or a deleted application).

## ADDED Requirements

### Requirement: DMs are queued, not sent inline
Every participant DM SHALL first be recorded as a queued delivery with its kind (welcome, review_update, campaign, stop_confirm), recipient, and earliest send time. Queuing SHALL never make the action that triggered it fail or wait on Slack. A delivery that is queued as part of a database change SHALL exist only if that change commits.

#### Scenario: Slack is down during a decision
- **WHEN** an admin decides an application while Slack is unreachable
- **THEN** the decision is saved, and a review_update delivery is queued for later

#### Scenario: Rolled-back action queues nothing
- **WHEN** an action that would queue a DM fails and its database change rolls back
- **THEN** no delivery is recorded for it

### Requirement: Background sender
When `SLACK_WORKER` is on, the running app SHALL work through due deliveries about once a minute, sending at most about one DM per second. At most one sender SHALL run at a time across all app processes, and each delivery SHALL be sent at most once. When `SLACK_WORKER` is off, deliveries SHALL stay queued.

#### Scenario: Two app processes
- **WHEN** two app processes run the sender at the same moment
- **THEN** only one of them sends, and no recipient gets the same delivery twice

#### Scenario: Restart mid-batch
- **WHEN** the app restarts while deliveries are still queued
- **THEN** the remaining deliveries are sent after it comes back, and none that were already sent are re-sent

### Requirement: Delivery outcome is recorded
Each delivery SHALL end as exactly one of: sent (with its Slack message timestamp), skipped (with a reason), or failed (with a non-secret error code). The skip reasons are not_configured, no_slack_id, suppressed, banned, self, and expired. A failed delivery SHALL be retried up to 3 times with backoff, then left as failed. The token SHALL never appear in any recorded detail.

#### Scenario: Recipient has no Slack id
- **WHEN** a delivery's recipient has no Slack id in their profile
- **THEN** it is recorded as skipped with reason no_slack_id and nothing is sent

#### Scenario: Recipient is the token owner
- **WHEN** a delivery's recipient is the owner of the Slack token
- **THEN** it is recorded as skipped with reason self

#### Scenario: Stale delivery
- **WHEN** a queued delivery is picked up more than 24 hours after its earliest send time
- **THEN** it is recorded as skipped with reason expired and nothing is sent

#### Scenario: Transient Slack error
- **WHEN** Slack returns an error for a delivery
- **THEN** it is retried later, and after its 3rd failure it stays failed with the error code

### Requirement: Sent as the admin, one person per DM
Each DM SHALL be posted from the Slack account that owns the configured user token, in a one-to-one DM between that account and the recipient, with link unfurling off. A participant DM SHALL never go to a group DM.

#### Scenario: Welcome DM appearance
- **WHEN** a welcome DM is sent
- **THEN** it shows in the recipient's DMs as a message from the admin's own Slack account, with no link preview

### Requirement: STOP reply opts out forever
The system SHALL read new replies in DMs it has sent to participants. A reply from the recipient containing the word "stop" or "unsubscribe" as a whole word, case-insensitive, SHALL permanently suppress that person. Nothing SHALL ever lift this. The system SHALL NOT store the text of any reply it reads.

#### Scenario: Participant replies STOP TEXTING ME
- **WHEN** a participant replies "STOP TEXTING ME" to any DM from the platform
- **THEN** within a few minutes they are suppressed, and their queued deliveries are skipped with reason suppressed

#### Scenario: Ordinary reply
- **WHEN** a participant replies "thanks, I'll check it out"
- **THEN** nothing changes and the reply text is not stored

#### Scenario: Word inside another word
- **WHEN** a participant replies "nonstop excitement"
- **THEN** they are not suppressed

#### Scenario: Admin's own message
- **WHEN** the admin's own message in the DM contains "stop"
- **THEN** it is ignored

### Requirement: STOP confirmation
After a STOP suppression, the system SHALL send that person exactly one confirmation DM saying they won't get more messages. It SHALL be the only DM ever sent to a suppressed person.

#### Scenario: Confirmation after STOP
- **WHEN** a participant is suppressed by a STOP reply
- **THEN** they get one confirmation DM, and later replies of "stop" don't trigger another

### Requirement: Deleting an application suppresses the deleter
When a person deletes a pending application, the system SHALL suppress that person (not their partners) from every DM. The suppression SHALL be lifted when that same person later submits an application. A STOP suppression SHALL take precedence and is never lifted by submitting.

#### Scenario: Founder deletes their application
- **WHEN** a founder deletes their pending application
- **THEN** they get no further DMs of any kind, including review_update, and their partners are unaffected

#### Scenario: Deleter submits again
- **WHEN** a person who deleted an application submits a new one
- **THEN** they can receive DMs again

#### Scenario: Deleter who also said STOP
- **WHEN** a person who replied STOP and deleted an application submits a new one
- **THEN** they stay suppressed

### Requirement: Opt-out survives account changes
Suppression SHALL be tied to the person's Hack Club identity, so it holds even if their account record is recreated. Every send SHALL re-check suppression immediately before posting.

#### Scenario: Suppressed during a running campaign
- **WHEN** a person replies STOP while a campaign that includes them is still queued
- **THEN** their campaign delivery is skipped with reason suppressed

### Requirement: Works without Slack configured or reply access
With no Slack token, deliveries SHALL be recorded as skipped with reason not_configured, and the rest of the platform SHALL work as before. If the token can't read DM history, sending SHALL continue, and admins SHALL see that STOP detection is failing.

#### Scenario: Token lacks the history scope
- **WHEN** the reply check fails because the token is missing the history scope
- **THEN** the admin funnel page shows that STOP detection is not working and why
