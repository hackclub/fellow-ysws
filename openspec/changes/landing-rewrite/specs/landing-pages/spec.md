# Spec Delta

## Purpose

The public home pages of Fellows Fund and Fellows Lite: what each shows a first-time visitor, how the two programs are compared and linked, and the header and footer the two sites share.

## ADDED Requirements

### Requirement: Shared page structure
The Fund home page and the Lite home page SHALL each show, in this order: a hero, a photo strip, a "why" list, "How it works", a comparison of the two programs, "Who is behind this?", and a FAQ. The Fund page SHALL end with a "Ready?" section. Each page SHALL have exactly one top-level heading.

#### Scenario: Fund home page
- **WHEN** any visitor opens the Fund site root
- **THEN** the sections appear in that order, ending with "Ready?", under the heading "We back teenage hackers like you."

#### Scenario: Lite home page
- **WHEN** any visitor opens the Lite site root
- **THEN** the sections appear in that order under the heading "We back every teenage hacker. Including you."

### Requirement: Hero
Each hero SHALL show a one-line eyebrow, the headline, a short description, a primary button, a "Join the Slack" button, a Slack pill, a photo, and a callout card about the other program. The Fund eyebrow SHALL read "Ten weeks. Funded. 5% acceptance rate." and the Lite eyebrow "Open to every teenager. No application. No fee."

#### Scenario: Fund hero actions
- **WHEN** a visitor views the Fund hero
- **THEN** "Apply to FELLOWS FUND™" leads to the apply page and "Join the Slack" leads to the Hack Club Slack

#### Scenario: Lite hero, signed out
- **WHEN** a signed-out visitor views the Lite hero
- **THEN** "Join FELLOWS LITE™" starts Lite sign-in and returns them to their dashboard

#### Scenario: Lite hero, signed in
- **WHEN** a signed-in visitor views the Lite hero
- **THEN** the primary button reads "Go to your dashboard" and leads there

#### Scenario: Hero on one screen
- **WHEN** a visitor opens either home page on a 1280 by 720 screen
- **THEN** the headline, both buttons and the Slack pill are visible without scrolling

### Requirement: Slack pill
Each hero SHALL show a rounded pill reading "join", three small round photos followed by a "100k+" bubble, then "teenagers who build, on slack", linking to the Hack Club Slack. The photos SHALL be decorative, so the pill is announced as "join 100k+ teenagers who build, on slack".

#### Scenario: Pill
- **WHEN** a visitor views either hero
- **THEN** the pill shows three round photos and "100k+", and activating it opens the Hack Club Slack

### Requirement: Photos have placeholders
Where a photo has not been supplied, the page SHALL show a grey placeholder of the same size and shape with a short label, and the layout SHALL be the same as with a photo.

#### Scenario: Hero photo missing
- **WHEN** no hero photo has been supplied for a page
- **THEN** a labelled placeholder fills the hero photo's place and nothing else moves

#### Scenario: Lite photo strip
- **WHEN** no Lite strip photos have been supplied
- **THEN** the Lite photo strip shows labelled placeholders

### Requirement: Program comparison
Each home page SHALL show a table comparing the two programs on six rows: who gets in, cost to join, team, length, what you get, and the pace. The page's own program SHALL be the first column. Both pages SHALL show the same facts for each program.

#### Scenario: Column order
- **WHEN** a visitor views the comparison on the Lite page
- **THEN** Fellows Lite is the first column and Fellows Fund the second, and on the Fund page the order is reversed

#### Scenario: Same facts
- **WHEN** the two pages' tables are compared
- **THEN** every cell for a given program and row reads the same on both

#### Scenario: Narrow screen
- **WHEN** a visitor views the comparison on a 375 pixel wide screen
- **THEN** every cell is readable and the page does not scroll sideways

### Requirement: Each page links to the other program
The Fund home page SHALL link to the Lite site from its hero callout, its why list or comparison note, and its "Ready?" section. The Lite home page SHALL link to the Fund site from its hero callout, its why list and its comparison note, and to the Fund apply page from the comparison note.

#### Scenario: Fund to Lite
- **WHEN** a visitor on the Fund home page activates "start with FELLOWS LITE™"
- **THEN** they arrive on the Lite home page

#### Scenario: Lite to Fund
- **WHEN** a visitor on the Lite home page activates "apply to the fund"
- **THEN** they arrive at the Fund apply page

### Requirement: Fund page without Lite
When no Lite address is configured, the Fund home page, header and footer SHALL NOT show any link to Lite, and SHALL NOT show the hero callout or the second "Ready?" button. The comparison table SHALL still be shown.

#### Scenario: Lite switched off
- **WHEN** no Lite address is configured and a visitor opens the Fund home page
- **THEN** there is no link to Lite anywhere on the page and no empty space where one would be

### Requirement: Who is behind this
Each home page SHALL say the program is run by Hack Club, a 501(c)(3) nonprofit and network of 100k+ technical high schoolers, show three things Hack Club has done, and name three publications that have covered it. Each of the three things and each publication SHALL link to its source.

#### Scenario: Sources
- **WHEN** a visitor activates one of the three things or a publication name
- **THEN** the video or article it refers to opens

### Requirement: Landing FAQ
The Fund FAQ SHALL ask: what is Fellows Fund, how selective is it, am I too early, why does it cost 2 hours per person, what happens in San Francisco, what is financial aid, and what is Hack Club. The Lite FAQ SHALL ask: is there really no application, what does it cost, can I work in a team, what counts as work, will my project be public, how is this different from Fellows Fund, does this lead to Fellows Fund, and what is Hack Club. The first entry SHALL start open.

#### Scenario: First entry open
- **WHEN** a visitor reaches the FAQ on either page
- **THEN** the first answer is showing and the rest are collapsed

#### Scenario: Does Lite lead to the Fund
- **WHEN** a visitor opens "Does this lead to Fellows Fund?"
- **THEN** the answer says there is no automatic path: they still apply, and the Fund accepts 5% of applicants

### Requirement: Lite home page says nothing false about payment
The Lite home page SHALL NOT mention coins, rates or the streak, and SHALL NOT say or imply that participants receive money or funding from Lite.

#### Scenario: What you get
- **WHEN** a visitor reads the Lite column's "what you get" row
- **THEN** it reads "a reviewed, public project and a community of builders."

### Requirement: Header navigation
The Fund header SHALL link to Apply, How it works, Fund or Lite?, and FAQ, plus Submissions for a signed-in person and Review for an admin. The Lite header SHALL link to How it works, Lite or Fund?, and FAQ, plus Sign in for a signed-out visitor, Dashboard for a signed-in one, and Review for an admin. The three in-page links SHALL work from any page of their site.

#### Scenario: Visitor on the Fund site
- **WHEN** a signed-out visitor views any Fund page
- **THEN** the header links are Apply, How it works, Fund or Lite?, FAQ

#### Scenario: In-page link from another page
- **WHEN** a visitor on the Fund apply page activates "How it works"
- **THEN** they arrive at the "How it works" section of the Fund home page

#### Scenario: Signed-in applicant
- **WHEN** a signed-in non-admin views any Fund page
- **THEN** the header also shows Submissions

### Requirement: Footer
Every page on both sites SHALL end with a footer holding one line about Hack Club with a link to its Slack, and three link columns: Fellows, Community, and Hack Club. The Fellows column SHALL be specific to the site: on Fund, apply, Fellows Lite, docs and FAQ; on Lite, join, projects, Fellows Fund and FAQ. The Hack Club column SHALL keep a link to the privacy policy and terms.

#### Scenario: Fund footer
- **WHEN** a visitor views the footer of any Fund page
- **THEN** the Fellows column links to the apply page, the Lite site, the docs and the FAQ

#### Scenario: Lite footer
- **WHEN** a visitor views the footer of any Lite page
- **THEN** the Fellows column links to joining Lite, the project list, the Fund site and the FAQ

### Requirement: Lite project list has its own page
Public Lite projects SHALL be listed on a page of the Lite site at `/projects`, most recently approved first, each linking to its public page. Hidden projects and projects with no approved release SHALL NOT be listed. The Lite home page SHALL NOT list projects.

#### Scenario: Listed
- **WHEN** a project's first release is approved and a visitor opens the Lite project list
- **THEN** the project is listed and links to its public page

#### Scenario: Hidden
- **WHEN** the owner hides the project
- **THEN** it is no longer on the list

#### Scenario: Nothing yet
- **WHEN** no project has an approved release
- **THEN** the page says nothing has been released yet

### Requirement: Background and small screens
Both home pages SHALL keep the soft background orbs, and SHALL be usable at 375 pixels wide: the hero stacks into one column, nothing overlaps text, and the page does not scroll sideways.

#### Scenario: Phone
- **WHEN** a visitor opens either home page on a 375 by 667 screen
- **THEN** the hero is one column with the photo below the text, and the page does not scroll sideways
