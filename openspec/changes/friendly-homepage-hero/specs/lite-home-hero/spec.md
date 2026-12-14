# Spec Delta

## Purpose

The top of the Fellows Lite home page: the headline, a Slack invitation with faces, and a count of people who have signed up, shown so a first-time visitor sees them without scrolling.

## ADDED Requirements

### Requirement: Hero headline
The Lite home page SHALL show "the realest thing you can do is start a business" as its main heading, and it SHALL be the only top-level heading on the page.

#### Scenario: Visitor opens the Lite home page
- **WHEN** any visitor, signed in or not, opens the Lite site root
- **THEN** the main heading reads "the realest thing you can do is start a business"

### Requirement: Slack pill
Under the headline the Lite home page SHALL show a rounded pill reading "Join", then three small round photos of fellows followed by a "100k+" bubble, then "likeminded teens on slack". The whole pill SHALL link to the Hack Club Slack. The photos SHALL be decorative, so the pill is announced as "Join 100k+ likeminded teens on slack".

#### Scenario: Visitor sees the pill
- **WHEN** a visitor opens the Lite home page
- **THEN** the pill shows three round photos and "100k+", and activating it opens the Hack Club Slack

#### Scenario: Screen reader
- **WHEN** a screen reader reaches the pill
- **THEN** it is announced as a link named "Join 100k+ likeminded teens on slack", with no photo descriptions

### Requirement: Signup count
The hero SHALL show the line "join N teenagers who've signed up for fellows", where N is the real number of people who have signed up for Fellows Fund or Fellows Lite. A person who has signed in on both, or more than once, SHALL be counted once.

#### Scenario: Count covers both programs
- **WHEN** 40 people have signed up, one more signs in on the Fund site, another signs in on Lite, and a visitor then opens the Lite home page
- **THEN** the hero reads "join 42 teenagers who've signed up for fellows"

#### Scenario: Same person signs in again
- **WHEN** a person who has already signed up signs in again on either site
- **THEN** the count does not change

### Requirement: Count changes only on reload
The count SHALL be taken when the page is loaded and SHALL NOT change while the page stays open.

#### Scenario: New signup while the page is open
- **WHEN** a visitor has the Lite home page open showing 40 and two more people sign up
- **THEN** the page still shows 40, and shows 42 after a reload

### Requirement: Signup floor
The signup line SHALL be shown whenever the count is at or above a configured floor and hidden below it. The floor SHALL be 0, so the line shows the real number however small.

#### Scenario: Small number
- **WHEN** 3 people have signed up and a visitor opens the Lite home page
- **THEN** the hero reads "join 3 teenagers who've signed up for fellows"

### Requirement: Hero fits one screen
On a 375 by 667 phone screen and on a 1280 by 720 desktop screen, the headline, the Slack pill, the signup line and the start button SHALL be visible without scrolling, and the page SHALL NOT scroll sideways.

#### Scenario: Phone and desktop
- **WHEN** a visitor opens the Lite home page on a 375 by 667 or a 1280 by 720 screen
- **THEN** the headline, the Slack pill, the signup line and the start button are inside the first screen
