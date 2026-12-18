# Spec Delta

## ADDED Requirements

### Requirement: HQ has a masthead naming Fellows Lite
HQ SHALL show a masthead above everything else with the name "Hack Club Fellows Lite™", the line "the workshop. your company, one day at a time.", and the current streak, the multiplier today earns and the balance. HQ SHALL NOT show the name "Fellows Fund" anywhere in the masthead, the controls or the panels.

#### Scenario: The name
- **WHEN** a participant opens HQ
- **THEN** the masthead reads "Hack Club Fellows Lite™" and the page does not contain "Fellows Fund" above the footer

#### Scenario: The figures
- **WHEN** a participant on a 1-day streak with a balance of 120 coins opens HQ
- **THEN** the masthead shows "1 day", "1.00×" and "120.00 coins"

### Requirement: The controls are a bar above the room
The labelled controls SHALL be shown as one bar between the masthead and the room. The masthead and the bar together SHALL take no more than an eighth of a 900-pixel-tall window, so the room has the rest. The controls SHALL be in the room's object order, each showing its object's name. The control of the open panel SHALL be marked as current, visibly and for assistive technology. When the room isn't drawn, each control SHALL also show what it opens.

#### Scenario: Open panel is marked
- **WHEN** a participant opens the calendar
- **THEN** the "calendar" control is marked as current and no other control is

#### Scenario: Fellows Lite objects only
- **WHEN** a participant opens HQ
- **THEN** the bar holds the workbench, packing table, whiteboard, boxes, trophy shelf, coin jar, calendar, fuse box and garage door, and nothing else

#### Scenario: No room
- **WHEN** a participant opens HQ in a desktop browser without WebGL while ship #2 is under review
- **THEN** the packing table control shows "ship #2 is with the reviewer" under its name

### Requirement: Today's meters sit in a band at the foot of the room
HQ SHALL show a band along the foot of the room with today's technical time and business time, each as a meter and as minutes out of 30, whether today counts yet, and when Hackatime was last read.

#### Scenario: One source done
- **WHEN** a participant with no technical time and 30 minutes of business time today opens HQ
- **THEN** the band reads "0 / 30 min" for technical, "30 / 30 min" for business and "today counts."

#### Scenario: Never read
- **WHEN** a participant whose Hackatime has never been read opens HQ
- **THEN** the band says Hackatime hasn't been read yet

### Requirement: HQ stays light whatever the room's condition
The masthead, the controls, the band and the panels SHALL be drawn dark on light at every room condition and without power, and SHALL meet the same contrast at condition 0 as at condition 7. Only the room itself SHALL show the condition.

#### Scenario: Neglected garage
- **WHEN** a participant at condition 0 opens the whiteboard
- **THEN** the room is dark with one bulb lit, and the masthead, controls, band and whiteboard panel look as they do at condition 7

## MODIFIED Requirements

### Requirement: Each object opens one part of the participant's work
Clicking an object SHALL open its panel beside the room: workbench (today's log, the Lapse form, the active project's days and entries), packing table (the next ship), whiteboard (projects), boxes (past ships), trophy shelf (approved ships), coin jar (balance, pending coins and payouts), calendar (streak and condition), fuse box (Hackatime). The panel SHALL NOT cover the room: the room SHALL keep the space to its side, where the view moves in on the object that was opened. One panel SHALL be open at a time, and closing it SHALL return the room to the full width.

#### Scenario: Opening the boxes
- **WHEN** a participant with three submitted ships clicks the boxes
- **THEN** a panel lists the three ships with their project, number, status, submit date, days, coins and the reviewer's note

#### Scenario: Opening a second object
- **WHEN** the workbench panel is open and the participant opens the coin jar
- **THEN** the coin jar panel is shown and the workbench panel is not

#### Scenario: Closing
- **WHEN** a participant presses Escape with a panel open
- **THEN** the panel closes and the room is shown at the full width

#### Scenario: Room beside an open panel
- **WHEN** a participant opens the trophy shelf in a 1440-pixel-wide window
- **THEN** the panel is on the right, and the room fills the space to its left with the trophy shelf in view

#### Scenario: A long panel
- **WHEN** the workbench panel is taller than the window
- **THEN** the panel scrolls on its own and the masthead, controls, band and room stay where they are
