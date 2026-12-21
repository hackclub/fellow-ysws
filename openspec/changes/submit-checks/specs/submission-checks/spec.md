## Purpose

The checks a project must pass when it's submitted, beyond its fields being well-formed: its repository must not already be shipped to a Hack Club program, and the submitter must confirm that the screenshot shows the project running.

## ADDED Requirements

### Requirement: A repository already in the unified database is refused
When a project is submitted, the server SHALL ask the unified database whether its code URL's repository already has a record. If it does, the submit SHALL be refused with an error on the code URL field, and nothing SHALL be saved as submitted. There SHALL be no way for the submitter to submit past this error.

#### Scenario: Repository shipped to another program
- **WHEN** someone submits a project whose repository has a record in the unified database
- **THEN** the submit is refused with an error on the code URL field and the form keeps what they typed

#### Scenario: Repository not in the unified database
- **WHEN** someone submits a project whose repository has no record in the unified database
- **THEN** the check passes and the submit carries on to its other rules

#### Scenario: No override
- **WHEN** someone submits the same refused repository again without changing the code URL
- **THEN** it's refused again

### Requirement: The error names the program
The error for a repository already in the unified database SHALL name the program its record was shipped to, when that name can be read. When it can't be read, the error SHALL say the project was already submitted to another Hack Club program, without a name.

#### Scenario: Program name readable
- **WHEN** the matching record names its program as "Arcade"
- **THEN** the error says the project was already submitted to Arcade

#### Scenario: Program name not readable
- **WHEN** the matching record's program can't be read, or no program field is configured
- **THEN** the error says the project was already submitted to another Hack Club program

### Requirement: The check runs wherever a project is submitted
The repository check SHALL run when an application with a project is submitted, when a partner saves their own project, when an accepted team's ship is submitted, and when a Lite ship is submitted. Saving a ship as a draft SHALL NOT run it. Aid applications have no code URL and SHALL NOT be checked.

#### Scenario: Application project
- **WHEN** a founder submits a project application with a repository that's in the unified database
- **THEN** the application isn't submitted and the code URL field shows the error

#### Scenario: Partner project
- **WHEN** a partner saves their own project with a repository that's in the unified database
- **THEN** the project isn't saved and the code URL field shows the error

#### Scenario: Ship draft
- **WHEN** a founder saves a ship draft with a repository that's in the unified database
- **THEN** the draft is saved, and the error appears only when they submit it

#### Scenario: Lite ship
- **WHEN** a Lite participant submits a ship with a repository that's in the unified database and isn't one they already shipped here
- **THEN** the ship isn't submitted and the code URL field shows the error

### Requirement: Repositories are matched by identity, not by text
Two code URLs SHALL count as the same repository when they name the same host, owner and repository, ignoring letter case, a trailing slash, a `.git` ending, `http` versus `https`, a `www.` prefix, and anything after the repository name. A repository whose name only begins with another's SHALL NOT match it.

#### Scenario: Different spelling of the same repository
- **WHEN** the unified record holds `http://www.github.com/You/App.git` and someone submits `https://github.com/you/app/tree/main`
- **THEN** it's treated as the same repository and refused

#### Scenario: Similar name
- **WHEN** the unified record holds `https://github.com/you/app` and someone submits `https://github.com/you/app-2`
- **THEN** it isn't a match and the check passes

### Requirement: A repository already approved here for the same team is exempt
The repository check SHALL be skipped when the repository is one the submitter's team already had approved here: for an accepted team's ship, the project on its accepted application, a partner's own project on it, or one of its earlier approved ships; for a Lite ship, an earlier approved ship of the same Lite project. Any other match SHALL be refused, including a repository shipped to this program by someone else.

#### Scenario: Shipping the same prototype again
- **WHEN** an accepted team submits ship #2 with the same repository as its approved ship #1
- **THEN** the check is skipped and the ship is submitted

#### Scenario: Shipping the application's project
- **WHEN** an accepted team's first ship uses the repository from its accepted application
- **THEN** the check is skipped and the ship is submitted

#### Scenario: Another team's repository
- **WHEN** a team submits a repository that a different team already shipped to this program and that's in the unified database
- **THEN** the submit is refused, naming this program

#### Scenario: Lite project shipped again
- **WHEN** a Lite participant submits another ship for a project whose earlier ship with the same repository was approved
- **THEN** the check is skipped and the ship is submitted

### Requirement: An unanswered check lets the submit through
When the unified database can't be asked or doesn't give a well-formed answer (the lookup isn't configured, the request times out or fails, or the response is unexpected), the repository check SHALL count as passed. Nothing SHALL be recorded about the check not having run, and it SHALL NOT be run again later for that submission. The check SHALL give up after a few seconds so a slow answer doesn't hold up the submit.

#### Scenario: Unified database unreachable
- **WHEN** someone submits a project while the unified database can't be reached
- **THEN** the submit goes through exactly as if no record had been found

#### Scenario: Lookup not configured
- **WHEN** the unified token, base or table isn't set
- **THEN** every submit skips the check and no request is made

### Requirement: The check reads only what it needs
The repository check SHALL be read-only. Each request SHALL ask the unified database only for the code URL field and, when configured, the program field, and SHALL send nothing about the submitter. Nothing SHALL be written to the unified database.

#### Scenario: What a request carries
- **WHEN** the check runs for a submitted repository
- **THEN** the request names that repository and asks for the code URL and program fields only, with no name, email or account id of the submitter

### Requirement: The submitter confirms what the screenshot shows
Every form that takes a project screenshot SHALL show, directly under the screenshot field, a checkbox reading "this is a screenshot of my project running, not of my code or a text editor." It SHALL start unticked each time the form is opened. The form SHALL NOT let the project be submitted while it's unticked, and SHALL say the confirmation is what's missing.

#### Scenario: Checkbox under the screenshot field
- **WHEN** someone opens the application's project form, a partner project form, a ship form or a Lite ship form
- **THEN** the checkbox appears directly under the screenshot field, unticked

#### Scenario: Submitting without ticking
- **WHEN** someone fills in everything else and leaves the checkbox unticked
- **THEN** they can't submit, and the form tells them to confirm the screenshot

### Requirement: The server requires the screenshot confirmation
The server SHALL refuse a project submit that doesn't carry the screenshot confirmation, with an error shown at the checkbox. This SHALL apply to an application's project, a partner's project, a ship and a Lite ship, every time one is submitted, including when the screenshot is kept from an earlier draft, ship or application. Saving a ship as a draft SHALL NOT require it.

#### Scenario: Request without the confirmation
- **WHEN** a submit reaches the server without the confirmation, however it was sent
- **THEN** it's refused with an error at the checkbox and nothing is submitted

#### Scenario: Kept screenshot
- **WHEN** a founder submits a ship that keeps the previous ship's screenshot
- **THEN** the confirmation is still required

#### Scenario: Draft save
- **WHEN** a founder saves a ship as a draft without ticking the checkbox
- **THEN** the draft is saved
