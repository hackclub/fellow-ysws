# Spec Delta

## Purpose

Gives the public Fellows Lite projects their own place to be browsed: a frame in the look of a 2005 social network, a feed that shows one project at a time, search by project name, and a profile layout for each project's public page.

## ADDED Requirements

### Requirement: The public project pages share their own frame
The projects page and every public project page SHALL be drawn inside one frame: a header carrying a text wordmark and links, a side column carrying a quick search box and a menu, and content in titled boxes. The frame SHALL be shown to everyone, signed in or not. The owner's own project pages SHALL NOT use it.

#### Scenario: Opening the projects page
- **WHEN** anyone opens the projects page
- **THEN** the frame's header, quick search box and menu are shown around the feed

#### Scenario: Opening a public project page
- **WHEN** anyone opens a public project's page
- **THEN** the same header, quick search box and menu are shown around it

#### Scenario: The owner's own page
- **WHEN** a participant opens the page where they log and ship their own project
- **THEN** the frame is not shown

### Requirement: The frame's menu fits who is looking
For a signed-in participant the frame SHALL link to the projects feed, to their own work in HQ and back to the city. For anyone else it SHALL link to the projects feed and to signing in. The frame SHALL NOT show any link that leads a signed-out visitor to a page they can't open without first being told to sign in.

#### Scenario: Participant
- **WHEN** a signed-in participant opens the projects page
- **THEN** the frame links to the feed, to HQ and to the city

#### Scenario: Visitor
- **WHEN** a signed-out visitor opens the projects page
- **THEN** the frame links to the feed and to signing in, and has no link to HQ or the city

### Requirement: The feed shows one project at a time
The projects page SHALL present public projects one at a time in the frame's content column. Each project SHALL show its latest screenshot, name, maker's first name, number of releases, date of its latest release, the start of its description, its like count and a link to its public page. Scrolling SHALL come to rest on a whole project, never between two.

#### Scenario: Scrolling the feed
- **WHEN** a visitor scrolls down the feed and lets go
- **THEN** the view settles with the next project filling the column

#### Scenario: A project with no screenshot
- **WHEN** a public project's latest ship has no screenshot
- **THEN** the project is shown with an empty picture box in the same place, and the rest of its details as usual

#### Scenario: Nothing released yet
- **WHEN** a visitor opens the projects page and there are no public projects
- **THEN** the frame is shown with a message that nothing has been released yet

### Requirement: The feed can be moved through without scrolling
Each project in the feed SHALL show its position among all public projects and controls for the previous and next project. The up and down arrow keys and the K and J keys SHALL move one project back and forward when focus is not in a text field. For a visitor who asks for reduced motion, moving between projects SHALL NOT be animated.

#### Scenario: Next control
- **WHEN** a visitor on the third of 27 projects activates "next"
- **THEN** the fourth project is shown and its position reads 4 of 27

#### Scenario: Keyboard
- **WHEN** a visitor presses J with focus outside any text field
- **THEN** the next project is shown

#### Scenario: Typing in quick search
- **WHEN** a visitor types the letter J into the quick search box
- **THEN** the letter is typed and the feed does not move

#### Scenario: Reduced motion
- **WHEN** a visitor who asks for reduced motion activates "next"
- **THEN** the next project is shown at once, with no scrolling animation

### Requirement: The feed loads in parts
The projects page SHALL NOT need every public project to be loaded before it is shown. It SHALL show the newest projects first and load older ones as the visitor nears the end of what is loaded. With scripting unavailable, the end of what is loaded SHALL carry a link that opens the next older projects.

#### Scenario: Reaching the end of the first part
- **WHEN** there are more public projects than the first part holds and a visitor reaches its last project
- **THEN** the next older projects are added below it, in order, with none repeated or skipped

#### Scenario: A project is approved while someone is browsing
- **WHEN** a new ship is approved while a visitor is partway down the feed, and the visitor keeps scrolling
- **THEN** the older projects that follow are still shown once each

#### Scenario: Without scripting
- **WHEN** a visitor with scripting unavailable reaches the last loaded project
- **THEN** an "older projects" link opens the next ones

#### Scenario: The last project
- **WHEN** a visitor reaches the oldest public project
- **THEN** the feed shows that there are no more, and nothing further is requested

### Requirement: Projects can be searched by name
The quick search box SHALL find public projects whose name contains the text typed, ignoring case and surrounding spaces. Only the project's name SHALL be matched: not its description, its maker, its ships or its journal. Results SHALL be shown as a list in the frame, newest approved ship first, each linking to the project's public page. Hidden projects and projects with no approved ship SHALL never appear.

#### Scenario: Part of a name
- **WHEN** a visitor searches for "syn" and a public project is named "Tiny Synth"
- **THEN** Tiny Synth is listed and links to its public page

#### Scenario: A maker's name
- **WHEN** a visitor searches for the first name of someone whose public project's name does not contain it
- **THEN** that project is not listed

#### Scenario: A hidden project
- **WHEN** a visitor searches for the exact name of a hidden project
- **THEN** it is not listed

#### Scenario: Nothing found
- **WHEN** a visitor searches for text no public project's name contains
- **THEN** the frame says no projects matched, repeats what was searched for, and links back to the feed

#### Scenario: Empty search
- **WHEN** a visitor submits the quick search box with nothing but spaces in it
- **THEN** the feed is shown

### Requirement: Search is bounded
A search SHALL use at most the first 80 characters of what was typed, and SHALL list at most 50 projects. When more than 50 match, the page SHALL say that only the first 50 are shown.

#### Scenario: Very long text
- **WHEN** a visitor submits 500 characters to the quick search box
- **THEN** the search runs on the first 80 and the page is shown as normal

#### Scenario: Many matches
- **WHEN** 60 public projects match a search
- **THEN** the 50 with the newest approved ships are listed, with a note that only the first 50 are shown

### Requirement: A public project page is laid out as a profile
A public project page SHALL be laid out as a profile in the frame: a Picture box with the latest screenshot; an Information box with the project's name, the maker's first name, the dates of its first and latest approved ships, the number of approved ships and its description; and a Wall listing each approved ship newest first with its description, links, screenshot and paid journal entries. It SHALL show nothing that a public project page is not allowed to show.

#### Scenario: Viewing a profile
- **WHEN** a visitor opens the public page of a project with two approved ships
- **THEN** the Picture, Information and Wall boxes are shown, the Information box reads 2 releases, and the Wall lists ship 2 above ship 1

#### Scenario: Private details stay private
- **WHEN** a visitor opens any public project page
- **THEN** the maker's family name, email, Hackatime details, coins, drafts, ships under review, rejected ships and struck entries are not shown anywhere in the frame

### Requirement: The frame works on a phone
On a narrow screen the frame SHALL fit the width of the screen with no sideways scrolling. The quick search box and the menu's links SHALL stay reachable, and each project in the feed SHALL use the full width.

#### Scenario: Phone
- **WHEN** a visitor opens the projects page on a screen 390 pixels wide
- **THEN** nothing overflows sideways, the quick search box can be used, and one project fills the width

### Requirement: The frame's look does not depend on colour, size or outside files
Text in the frame SHALL be no smaller than 12 CSS pixels and SHALL meet a contrast ratio of at least 4.5 to 1 against its background. The frame SHALL use fonts already on the visitor's device and SHALL NOT load images, fonts or scripts from another site. The wordmark SHALL be text.

#### Scenario: Small print
- **WHEN** the frame is shown at the browser's default text size
- **THEN** no text in it is smaller than 12 CSS pixels

#### Scenario: Nothing fetched from elsewhere
- **WHEN** a visitor opens the projects page
- **THEN** the frame's own look causes no request to any other site
