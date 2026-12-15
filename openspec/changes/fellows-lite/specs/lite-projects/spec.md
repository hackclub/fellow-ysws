# Spec Delta

## Purpose

Lets a Fellows Lite participant start and manage solo projects, ties each project to one Hackatime project that hasn't been claimed in Fellows Fund, and publishes approved work on public project pages the owner can hide.

## ADDED Requirements

### Requirement: A participant creates solo projects
A participant SHALL be able to create a project with a name (up to 80 characters) and a description (up to 2000 characters), with no application or approval. A project SHALL have exactly one owner and no other members. A participant SHALL be able to have up to 5 projects.

#### Scenario: Creating a project
- **WHEN** a participant submits a name, a description and a Hackatime project
- **THEN** the project is created and appears on their dashboard

#### Scenario: Sixth project
- **WHEN** a participant with 5 projects tries to create another
- **THEN** it is refused with a message that 5 is the limit

#### Scenario: Not a participant
- **WHEN** a signed-in person who hasn't joined Lite tries to create a project
- **THEN** it is refused and nothing is stored

### Requirement: Each project is linked to one Hackatime project
Creating a project SHALL require choosing one of the participant's own Hackatime projects, read from Hackatime with the participant's own connection during their request. The link SHALL NOT be changeable afterwards, and a participant SHALL NOT link the same Hackatime project to two Lite projects.

#### Scenario: Hackatime not connected
- **WHEN** a participant opens the new-project form without a Hackatime connection
- **THEN** they are asked to connect Hackatime, and return to the Lite form after connecting

#### Scenario: A project that isn't theirs
- **WHEN** the submitted Hackatime project isn't one of the participant's projects
- **THEN** creation is refused with a field error

#### Scenario: Already linked
- **WHEN** the chosen Hackatime project is already linked to another of the participant's Lite projects
- **THEN** creation is refused with a field error

#### Scenario: Hackatime unreachable
- **WHEN** Hackatime can't be reached while creating a project
- **THEN** creation is refused with a message to try again, and nothing is stored

### Requirement: A Hackatime project claimed in Fund cannot be linked
A Hackatime project SHALL NOT be linked to a Lite project when the same person has already claimed hours on that Hackatime account and project in Fellows Fund. Lite SHALL only read Fund's records for this check and SHALL NOT change them.

#### Scenario: Claimed in Fund
- **WHEN** a participant picks the Hackatime project they used on an approved Fund application
- **THEN** creation is refused with a message that this project's hours are already counted in Fellows Fund

#### Scenario: Not claimed in Fund
- **WHEN** a participant who is on a Fund team picks a Hackatime project they never claimed in Fund
- **THEN** the project is created

### Requirement: Only the owner manages a project
Only a project's owner SHALL be able to edit its name and description, change its visibility, log to it or ship it. The server SHALL refuse every such write from anyone else.

#### Scenario: Forged edit
- **WHEN** a signed-in person submits an edit for a project they don't own
- **THEN** it is refused and nothing changes

### Requirement: Projects are public by default once a ship is approved
A project SHALL have a public page from the moment its first ship is approved, unless the owner has hidden it. A project with no approved ship SHALL NOT be visible to anyone but its owner and admins.

#### Scenario: First approval
- **WHEN** a project's first ship is approved and the owner hasn't hidden the project
- **THEN** the project's public page is reachable by anyone, signed in or not

#### Scenario: Nothing approved yet
- **WHEN** a visitor requests the public page of a project with no approved ship
- **THEN** they get a not-found page

### Requirement: The owner can hide a project
The owner SHALL be able to hide a project and show it again at any time. Hiding SHALL take effect immediately: the public page becomes not found and the project leaves the public directory. A hidden project SHALL still be able to log, ship and earn.

#### Scenario: Hiding
- **WHEN** the owner hides a public project
- **THEN** its public page is not found on the next request and it is no longer listed

#### Scenario: Showing again
- **WHEN** the owner shows a hidden project that has an approved ship
- **THEN** its public page is reachable again

### Requirement: Public pages show only approved work
A public project page SHALL show the project's name and description, the owner's first name, each approved ship's description, links and screenshot, and the journal entries paid by approved ships. It SHALL NOT show the owner's family name, email, Hackatime details, coins, drafts, ships under review, rejected ships or struck entries.

#### Scenario: Viewing a public project
- **WHEN** a visitor opens a public project page
- **THEN** they see the approved ships newest first with their journal entries, and the owner's first name only

#### Scenario: Ship under review
- **WHEN** a public project has a newer ship that is submitted but not decided
- **THEN** that ship and the journal entries it covers are not shown

### Requirement: The Lite projects page lists public projects
The Lite projects page at `/projects` SHALL list public projects, most recently approved ship first, each linking to its public page. Hidden projects and projects with no approved ship SHALL NOT be listed. The Lite home page does not list projects.

#### Scenario: Directory
- **WHEN** a visitor opens the Lite projects page
- **THEN** they see public projects ordered by their latest approved ship, and no hidden project
