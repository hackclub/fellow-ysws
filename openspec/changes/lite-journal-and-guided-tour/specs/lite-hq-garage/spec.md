# Spec Delta

## MODIFIED Requirements

### Requirement: Today's numbers are always on screen in HQ
HQ SHALL always show, whether or not a panel is open: today's technical time and business time against the 30-minute mark, the current streak, the multiplier today earns, the balance, and when Hackatime was last read. These SHALL be the figures read when the page was loaded; HQ SHALL NOT re-read them on a timer.

#### Scenario: Partway through a day
- **WHEN** a participant on a 5-day streak with 10 minutes of technical time today opens HQ
- **THEN** the strip shows 10 of 30 technical minutes, a 5-day streak, 1.05x, the balance and the time of the read

#### Scenario: Panel open
- **WHEN** that participant opens the packing table
- **THEN** the strip is still shown with the same figures

#### Scenario: Left open
- **WHEN** HQ is left open for an hour
- **THEN** the figures do not change until the participant reloads or completes an action

## ADDED Requirements

### Requirement: The workbench holds the journal
The workbench panel SHALL show today's technical and business time on the active project, the journal form, the active project's days with each day's total, business and technical time, and every journal entry with its kind, its Lapse link if any, and its journal shown formatted.

#### Scenario: Opening the workbench
- **WHEN** a participant with a project opens the workbench
- **THEN** the journal form is shown with no duration field, above the project's days and entries

#### Scenario: An entry the reviewer reclassified
- **WHEN** a reviewer has changed one of the participant's entries from business to technical
- **THEN** the workbench lists that entry as technical

### Requirement: The monitor shows the journal as it is written
While the workbench panel is open and the room has power, the workbench monitor SHALL show the text in the journal field, updating as the participant types, with the end of the text in view. It SHALL show the text as typed, not formatted. With an empty field it SHALL show a prompt to start writing. What is typed SHALL NOT leave the browser until the entry is added.

#### Scenario: Typing
- **WHEN** a participant types "talked to three users today" in the journal field
- **THEN** those words appear on the monitor in the room

#### Scenario: Long entry
- **WHEN** the journal is longer than the monitor can show
- **THEN** the most recent lines are shown

#### Scenario: No power
- **WHEN** a participant with no Hackatime connection types in the journal field
- **THEN** the monitor stays dark and the form works as usual

#### Scenario: Panel closed
- **WHEN** the participant closes the workbench with text still in the field
- **THEN** the monitor returns to how it looks for the room's condition, and the text is still in the field when the panel is reopened

### Requirement: Starting a project is done on a box
While the form that starts a project is open at the packing table, the room SHALL show an open, unmarked box on the table with the camera moved in on it. The project name SHALL appear written on the box as it is typed, and the chosen Hackatime project SHALL appear beneath it.

#### Scenario: Naming the box
- **WHEN** a participant types "pocket synth" as the project name
- **THEN** "pocket synth" is written on the box on the table

#### Scenario: Clearing the name
- **WHEN** the participant deletes the name
- **THEN** the box is unmarked again

#### Scenario: Created
- **WHEN** the project is created
- **THEN** the box stays on the table with its name on it, ready to be packed

### Requirement: Packing a ship is done on the box
While a ship is being packed, the room SHALL show the project's box with the camera moved in on it, and each stage SHALL change the box: the links stage puts a slip in the box naming where the code and the playable version are; the photo stage fixes the chosen screenshot to the box; the label stage writes the description on its label as it is typed; the seal stage closes the box and tapes it. Going back a stage SHALL undo that stage's change.

#### Scenario: Writing the label
- **WHEN** the owner on the label stage types a description
- **THEN** the words appear on the box's label as they are typed

#### Scenario: Choosing a photo
- **WHEN** the owner chooses a screenshot on the photo stage
- **THEN** that picture is shown fixed to the box before anything is uploaded

#### Scenario: Reaching the seal
- **WHEN** the owner moves from the label stage to the seal stage
- **THEN** the box is shown closed and taped, with its label and photo still on it

#### Scenario: Going back
- **WHEN** the owner goes back from the seal stage to the label stage
- **THEN** the box is open again

#### Scenario: A later ship
- **WHEN** the owner starts ship #2 of a project
- **THEN** the box already carries the previous ship's photo and description

### Requirement: Live objects never get in the way of the form
What the box and the monitor show SHALL be decoration only: every field, message and action SHALL be in the panel and SHALL work the same whether or not the room is drawn. For a participant who asks for reduced motion, the box and the monitor SHALL show the same content with no camera move and nothing animated. The text drawn in the room SHALL be hidden from assistive technology.

#### Scenario: No WebGL
- **WHEN** a participant packs a ship in a desktop browser that can't draw the room
- **THEN** every stage works and the ship can be sent

#### Scenario: Reduced motion
- **WHEN** a participant who asks for reduced motion types a description on the label stage
- **THEN** the words are on the box, the camera has not moved and the box does not animate when sealed

#### Scenario: Screen reader
- **WHEN** a screen reader user types in the journal field
- **THEN** only the field is announced, not a second copy from the room

### Requirement: The garage hosts the tour
While a guided first run is unfinished, HQ SHALL show its current step over the room, with the object that step is about marked and every other object unresponsive. The door SHALL stay usable throughout.

#### Scenario: Arriving from the city
- **WHEN** a participant enters HQ from the first step of the tour without Hackatime connected
- **THEN** the fuse box is marked, the tour's fuse box step is shown, and clicking the workbench opens nothing

#### Scenario: Leaving mid-tour
- **WHEN** that participant clicks the garage door
- **THEN** the dashboard opens
