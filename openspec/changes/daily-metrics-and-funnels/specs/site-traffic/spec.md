# Spec Delta

## Purpose

Sends basic page traffic for both sites to Hackatrack, Hack Club's analytics service, without giving away private links or tying visits to accounts.

## ADDED Requirements

### Requirement: Page views are sent for listed pages
When a site has a Hackatrack key, the system SHALL send one page view for each listed page opened, including moves between pages without a full load. Pages not on the list, and admin, sign-in callback and test pages, SHALL NOT be sent.

#### Scenario: Moving between pages
- **WHEN** a visitor goes from the home page to the apply page inside the site
- **THEN** one page view is sent for each

#### Scenario: Admin page
- **WHEN** an admin opens any admin page
- **THEN** nothing is sent

#### Scenario: New page nobody listed
- **WHEN** a page is added to the site and not to the list
- **THEN** nothing is sent for it

### Requirement: Private parts of addresses are never sent
Page views SHALL use the page's pattern instead of its real address, with no query string or fragment. This applies to the page and to the page the visitor came from.

#### Scenario: Team invite
- **WHEN** someone opens a team invite link and then moves to another page
- **THEN** neither page view contains the invite token

#### Scenario: Arriving from another site
- **WHEN** a visitor arrives from another site
- **THEN** only that site's origin is sent as the referrer

### Requirement: Visits are not tied to accounts
The visitor id sent SHALL be random, made in the browser and used for nothing else. No name, email, account id, funnel cookie or timezone SHALL be sent.

#### Scenario: Signed-in person
- **WHEN** a signed-in person opens a page
- **THEN** what is sent looks the same as for a signed-out visitor

### Requirement: Opt-out signals are respected
The system SHALL NOT send page views or create a visitor id when the browser sends Global Privacy Control or Do Not Track.

#### Scenario: Global Privacy Control
- **WHEN** a browser has Global Privacy Control on
- **THEN** nothing is sent and no visitor id is stored

### Requirement: Traffic tracking never gets in the way
A missing key, blocked request or Hackatrack outage SHALL NOT delay or break any page.

#### Scenario: Hackatrack is blocked
- **WHEN** a content blocker stops the request
- **THEN** the page works normally and shows no error

#### Scenario: No key
- **WHEN** a site has no key set
- **THEN** that site sends nothing and the other site is unaffected
