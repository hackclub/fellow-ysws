# Spec Delta

## Purpose

Makes Fellows Lite reachable as its own program on its own address, separate from Fellows Fund, and lets anyone with a Hack Club account sign in and join it without an application.

## ADDED Requirements

### Requirement: Lite is served only on its own address
Lite pages SHALL be served only on the configured Lite address. The Fund address SHALL NOT serve any Lite page, and the Lite address SHALL NOT serve any Fund page. When no Lite address is configured, Lite SHALL NOT be reachable at all.

#### Scenario: Lite home on the Lite address
- **WHEN** a visitor opens the root of the Lite address
- **THEN** they see the Lite home page

#### Scenario: Lite page requested on the Fund address
- **WHEN** a visitor requests a Lite page's path on the Fund address
- **THEN** they get a not-found page

#### Scenario: Fund page requested on the Lite address
- **WHEN** a visitor requests `/apply`, `/submissions` or a Fund sign-in path on the Lite address
- **THEN** they get a not-found page and no Fund sign-in starts

#### Scenario: Lite not configured
- **WHEN** no Lite address is configured and any Lite path is requested
- **THEN** it is not found and the Fund site behaves exactly as before

### Requirement: Lite pages carry only Lite branding
Every page on the Lite address SHALL use the Lite header, navigation, page title and description, and the header SHALL NOT show the Fund name or any Fund navigation link. The Lite home page and footer MAY name and link to Fund, as the `landing-pages` capability defines; no other Lite page SHALL.

#### Scenario: Lite shell
- **WHEN** a visitor opens any Lite page
- **THEN** the header and browser tab title are Lite's, and no Fund navigation link is in the header

### Requirement: Fund is unchanged
On the Fund address, the apply form, applicant portal, docs and admin area SHALL behave and read the same as before Lite existed, whether or not a Lite address is configured, and SHALL NOT mention Lite. The Fund home page, header and footer are defined by the `landing-pages` capability and MAY link to Lite.

#### Scenario: Fund pages after Lite ships
- **WHEN** a visitor uses the apply form, applicant portal, docs and admin area with a Lite address configured
- **THEN** each behaves as it did before, and nothing in their content mentions Lite

### Requirement: Sign-in on the Lite address
A visitor SHALL be able to sign in with their Hack Club account from the Lite address and land back on the Lite page they came from. The same Hack Club account SHALL be the same person in Lite and in Fund. A first sign-in through Lite SHALL NOT send any Fund message to that person.

#### Scenario: Signing in from a Lite page
- **WHEN** a signed-out visitor opens a Lite page that needs sign-in and completes Hack Club sign-in
- **THEN** they are returned to that Lite page, signed in

#### Scenario: Existing Fund applicant
- **WHEN** someone who has a Fund application signs in on the Lite address
- **THEN** they are recognised as the same person, and their Fund application is unaffected

#### Scenario: Brand-new account
- **WHEN** someone signs in for the first time ever through the Lite address
- **THEN** no Fund welcome message is queued for them

#### Scenario: Failed sign-in
- **WHEN** Hack Club sign-in fails or is cancelled
- **THEN** the visitor lands on the Lite home page with a message that sign-in failed

### Requirement: Sign-out stays on Lite
Signing out from a Lite page SHALL end the session and return the person to the Lite home page.

#### Scenario: Signing out
- **WHEN** a signed-in participant signs out from the Lite dashboard
- **THEN** they are signed out and see the Lite home page

### Requirement: Joining needs no application
A signed-in person SHALL become a Lite participant by confirming their timezone, with no application, review or approval. A person banned from Fund for fraud SHALL NOT be able to join.

#### Scenario: Joining
- **WHEN** a signed-in person who isn't a participant opens the Lite dashboard and confirms their timezone
- **THEN** they are a participant and can create a project straight away

#### Scenario: Banned person
- **WHEN** a person banned from Fund for fraud tries to join Lite
- **THEN** joining is refused with a message that they can't take part

### Requirement: The participant's timezone is fixed at joining
The timezone a participant confirms when joining SHALL be a valid named timezone, prefilled from their browser, and SHALL decide where each of their days begins and ends. The participant SHALL NOT be able to change it afterwards; only an admin can.

#### Scenario: Invalid timezone
- **WHEN** a join request carries a timezone that isn't a valid named timezone
- **THEN** it is refused and the person is not joined

#### Scenario: Trying to change it later
- **WHEN** a participant submits a different timezone after joining
- **THEN** it is refused and their timezone is unchanged

### Requirement: Lite admin pages are for admins only
Lite admin pages SHALL be available only to the same admins as the Fund admin area, on the Lite address. Anyone else SHALL get a not-found page, and every admin read or write SHALL be refused for a non-admin.

#### Scenario: Non-admin
- **WHEN** a signed-in participant who isn't an admin requests a Lite admin page
- **THEN** they get a not-found page

#### Scenario: Signed out
- **WHEN** a signed-out visitor requests a Lite admin page
- **THEN** they are sent to Lite sign-in and no admin data is read
