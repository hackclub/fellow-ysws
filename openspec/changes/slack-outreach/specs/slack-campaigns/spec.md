# Spec Delta

## Purpose

Lets an admin send targeted, personalized Slack DMs in bulk from the funnel page. The admin picks a segment of participants, writes a message with placeholders, previews who will get it, and tracks delivery.

## ADDED Requirements

### Requirement: Admin-only campaigns
Only admins SHALL be able to preview, create, or view campaigns. Campaign actions SHALL be refused for non-admins even if the request bypasses the user interface.

#### Scenario: Forged campaign send
- **WHEN** a non-admin submits a campaign send directly
- **THEN** the system refuses it and queues nothing

### Requirement: Segments
A campaign SHALL target exactly one segment from a fixed set: signed_in_not_started, started_not_submitted, app_needs_changes_unseen, prototype_needs_changes_unseen, and approved_no_prototype. Application and prototype segments SHALL target the founder.

#### Scenario: Segment membership
- **WHEN** the admin picks a segment
- **THEN** it contains, respectively: people signed in with no form started and no application; people who started the form but never submitted; founders of a live "Needs changes" application whose decision no member has viewed; founders whose prototype is in needs changes and whose note hasn't been viewed; founders of an approved application with no submitted prototype

#### Scenario: Signed in only
- **WHEN** a person signed in but never opened the application form
- **THEN** they are in signed_in_not_started and not in started_not_submitted

#### Scenario: Viewed the needs-changes decision
- **WHEN** a founder has opened their "Needs changes" decision since it was made
- **THEN** they are not in app_needs_changes_unseen

#### Scenario: New review resets seen
- **WHEN** a prototype the founder already viewed gets a new needs-changes review
- **THEN** the founder is in prototype_needs_changes_unseen again until they view it

### Requirement: Optional sign-in date filter
The admin SHALL be able to limit a campaign's segment to people whose first sign-in falls within the date range selected on the funnel page.

#### Scenario: Range applied
- **WHEN** the admin applies the funnel's date range to signed_in_not_started
- **THEN** only people who first signed in within that range are included

### Requirement: Exclusions
Banned users SHALL never be in a segment. Suppressed users SHALL be shown in the preview as skipped (suppressed), and nothing SHALL be queued for them.

#### Scenario: Banned founder
- **WHEN** a banned user would otherwise match a segment
- **THEN** they are not listed and get no DM

### Requirement: Message templates
A campaign message SHALL be plain text of at most 3000 characters. It MAY use the placeholders `{first_name}`, `{name}` and `{dashboard_url}`, filled in per recipient at send time. `{first_name}` SHALL fall back to the first word of the name, then to "there". A message with an unknown placeholder or an empty body SHALL be rejected before anything is queued.

#### Scenario: Personalized message
- **WHEN** the admin sends "hey {first_name}, your app is waiting: {dashboard_url}" to a person named Ada Lovelace
- **THEN** Ada receives "hey Ada, your app is waiting: <APP_URL>/submissions"

#### Scenario: Typo in a placeholder
- **WHEN** the message contains `{frist_name}`
- **THEN** the admin sees an error naming the unknown placeholder and nothing is queued

### Requirement: Preview before sending
Before sending, the admin SHALL see:
- how many people will get the DM
- how many are skipped, by reason (no Slack id, suppressed)
- the recipients' names
- the message rendered for one recipient

Sending SHALL require an explicit confirmation that states the recipient count.

#### Scenario: Preview
- **WHEN** the admin picks a segment and writes a message
- **THEN** they see the counts, the recipient names, and a rendered sample before any send button

### Requirement: Recipients are fixed at send time
When the admin confirms, the system SHALL record the campaign (segment, filter, template, admin, time) and queue one delivery per recipient computed at that moment. A person SHALL get at most one DM per campaign. Resubmitting the same confirmation SHALL NOT queue duplicates.

#### Scenario: Double-click on send
- **WHEN** the admin submits the same campaign confirmation twice
- **THEN** each recipient is queued once

#### Scenario: Person joins the segment after sending
- **WHEN** someone matches the segment only after the campaign was sent
- **THEN** they are not added to that campaign

### Requirement: Campaign results
The funnel page SHALL list past campaigns, newest first, with segment, sender, time, and counts of queued, sent, skipped by reason, and failed. It SHALL NOT show rendered message bodies per recipient.

#### Scenario: Campaign in progress
- **WHEN** the admin opens the funnel page while a campaign is still sending
- **THEN** they see its queued count go down and its sent count go up as the sender works
