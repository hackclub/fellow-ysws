# Spec Delta

## Purpose

Gives a Fellows Lite participant a garage at HQ: a room whose objects open their daily log, ships, projects and coins, and whose state shows how steadily they have been working.

## ADDED Requirements

### Requirement: HQ is a garage
For a participant on a desktop browser, HQ SHALL show a room drawn in the same style and from the same fixed angle as the city, with a workbench, a packing table, a whiteboard, boxes, a trophy shelf, a coin jar, a calendar, a fuse box and a garage door. The room SHALL NOT be draggable or rotatable.

#### Scenario: Opening HQ on a laptop
- **WHEN** a participant opens HQ in a 1440-pixel-wide window
- **THEN** the garage is drawn with all nine objects in view

#### Scenario: Not a participant
- **WHEN** a signed-in user who hasn't joined Fellows Lite opens HQ
- **THEN** they are sent to the join step and no garage is shown

### Requirement: Each object opens one part of the participant's work
Clicking an object SHALL open its panel over the room: workbench (today's log, the Lapse form, the active project's days and entries), packing table (the next ship), whiteboard (projects), boxes (past ships), trophy shelf (approved ships), coin jar (balance, pending coins and payouts), calendar (streak and condition), fuse box (Hackatime). One panel SHALL be open at a time, and closing it SHALL return to the room.

#### Scenario: Opening the boxes
- **WHEN** a participant with three submitted ships clicks the boxes
- **THEN** a panel lists the three ships with their project, number, status, submit date, days, coins and the reviewer's note

#### Scenario: Opening a second object
- **WHEN** the workbench panel is open and the participant opens the coin jar
- **THEN** the coin jar panel is shown and the workbench panel is not

#### Scenario: Closing
- **WHEN** a participant presses Escape with a panel open
- **THEN** the panel closes and the room is shown

### Requirement: The garage door leads back to the city
The garage door SHALL open the dashboard. It SHALL be the way back to the city from HQ.

#### Scenario: Leaving
- **WHEN** a participant clicks the garage door
- **THEN** the dashboard opens

### Requirement: Objects respond to the pointer
An object under the pointer SHALL be marked and SHALL show what it opens. Parts of the room that open nothing SHALL NOT respond.

#### Scenario: Hovering the workbench
- **WHEN** the pointer is over the workbench
- **THEN** the workbench is marked and labelled "today's work"

#### Scenario: Clicking the floor
- **WHEN** a participant clicks the floor
- **THEN** nothing opens

### Requirement: The garage can be used without a pointer
Every object SHALL also be offered as a labelled control that can be reached and activated by keyboard and is announced by a screen reader. Opening a panel SHALL move focus into it, and closing it SHALL return focus to the control that opened it. The drawing itself SHALL be hidden from assistive technology.

#### Scenario: Keyboard only
- **WHEN** a participant tabs to "packing table" and presses Enter
- **THEN** the packing table panel opens with focus inside it

#### Scenario: Focus returns
- **WHEN** that participant closes the panel
- **THEN** focus is back on the "packing table" control

### Requirement: A panel can be linked to
Each panel SHALL have its own address, so a link or a completed action can open HQ with that panel showing. Opening or closing a panel SHALL NOT re-read Hackatime.

#### Scenario: Link from the checklist
- **WHEN** a participant follows the checklist's "Ship it" step
- **THEN** HQ opens with the packing table panel showing

#### Scenario: After adding a Lapse entry
- **WHEN** a participant adds a Lapse entry at the workbench
- **THEN** HQ is shown with the workbench panel open, the new entry listed and a message that it was added

### Requirement: The garage shows one active project
The workbench and the packing table SHALL act on one project, the active project. The whiteboard SHALL list every project the participant owns with its pending coins and let them make another one active, start a new one while under the limit, edit the active project's details, and hide or show it. The choice of active project SHALL be remembered for the participant across visits and browsers.

#### Scenario: Switching
- **WHEN** a participant with projects A (active) and B picks B on the whiteboard
- **THEN** the workbench and packing table show B, and still show B on their next visit from another browser

#### Scenario: One project
- **WHEN** a participant with one project opens the whiteboard
- **THEN** that project is shown as active with nothing to switch to

#### Scenario: Someone else's project
- **WHEN** a request tries to make active a project the participant doesn't own
- **THEN** it is refused and the active project is unchanged

### Requirement: A default active project
When the participant has never chosen an active project, or the chosen one no longer exists, the active project SHALL be the project with the most recent recorded day, or the newest project when none has a recorded day.

#### Scenario: Never chosen
- **WHEN** a participant with project A (last worked Monday) and project B (last worked Wednesday) opens HQ for the first time
- **THEN** B is the active project

### Requirement: A garage with no project
For a participant with no project, the workbench and packing table SHALL offer to start a project instead of their usual content, and every other object SHALL still open.

#### Scenario: New participant
- **WHEN** a participant with no project clicks the packing table
- **THEN** the panel says there is nothing to ship yet and links to starting a project

### Requirement: The old project page leads into the garage
The owner's project address SHALL open HQ showing that project, without changing the remembered active project. For anyone who doesn't own the project it SHALL respond as not found.

#### Scenario: Old bookmark
- **WHEN** the owner of project B, whose active project is A, opens the old address of project B
- **THEN** HQ opens with the workbench and packing table showing B

#### Scenario: Not the owner
- **WHEN** another participant opens that address
- **THEN** they get a not-found page

### Requirement: The room has a condition worked out from the day history
The room SHALL have a condition from 0 to 7. Starting at 0 on the participant's first day with any work, each productive day SHALL raise it by one and each day that isn't productive SHALL lower it by one, never below 0 or above 7. Productive SHALL mean what it means for the streak. The condition SHALL follow the recorded days, so a change to them changes it.

#### Scenario: A first week
- **WHEN** a participant has been productive on each of their first 7 days
- **THEN** the condition is 7

#### Scenario: One missed day
- **WHEN** a participant at condition 7 with a 40-day streak misses one day
- **THEN** the condition is 6, and the streak and multiplier reset as they always have

#### Scenario: A long absence
- **WHEN** a participant at condition 7 misses 10 days in a row
- **THEN** the condition is 0, and after their next productive day it is 1

#### Scenario: Already full
- **WHEN** a participant at condition 7 has another productive day
- **THEN** the condition stays 7

#### Scenario: Late Hackatime data
- **WHEN** a day recorded as 20 minutes is later read as 50 minutes
- **THEN** the condition is worked out again with that day as productive

### Requirement: Today doesn't lower the condition until it ends
While the current day is in progress and not yet productive, it SHALL NOT lower the condition. Once today is productive it SHALL raise it.

#### Scenario: Morning
- **WHEN** a participant at condition 5 opens HQ before doing anything today
- **THEN** the condition is 5

#### Scenario: After 30 minutes
- **WHEN** that participant reaches 30 minutes of Hackatime time and opens HQ again
- **THEN** the condition is 6

### Requirement: The room looks like its condition
Each of the eight conditions SHALL look different from the ones beside it, getting brighter, cleaner and more alive from 0 to 7. At 0 the room SHALL be dark with a single bare bulb. At 7 every light SHALL be on. The calendar panel SHALL state the condition, the streak, and what tomorrow brings if today is or isn't productive.

#### Scenario: Neglected garage
- **WHEN** a participant at condition 0 opens HQ
- **THEN** the room is dark with one bulb lit, and every object can still be found and opened

#### Scenario: Reading it as text
- **WHEN** a participant at condition 4 opens the calendar
- **THEN** it says the room is at 4 of 7, that a productive day today brings it to 5, and that a missed day brings it to 3

### Requirement: Shipped hours add permanent things to the room
Hours paid by approved ships SHALL add furniture at 10, 25, 50 and 100 hours, and each approved ship SHALL add a trophy to the shelf. These SHALL NOT be removed by a low condition, a broken streak or anything else the participant does or fails to do. The trophy shelf panel SHALL list the approved ships and say how many hours remain to the next mark.

#### Scenario: First mark
- **WHEN** a participant's approved ships have paid 10 hours in total
- **THEN** the room has the 10-hour item

#### Scenario: Kept through neglect
- **WHEN** a participant with 60 paid hours falls to condition 0
- **THEN** the 10, 25 and 50-hour items and every trophy are still in the room

#### Scenario: Unapproved work
- **WHEN** a participant has 30 logged hours and no approved ship
- **THEN** the room has none of the permanent items

### Requirement: No Hackatime connection means no power
When the participant has no working Hackatime connection, the room SHALL be drawn unlit whatever its condition, the fuse box SHALL be marked, and its panel SHALL offer to connect Hackatime. The condition itself SHALL NOT change. If Hackatime is connected but couldn't be reached, the room SHALL keep its lights and a message SHALL say the read failed and when the last one succeeded.

#### Scenario: Not connected
- **WHEN** a participant at condition 6 with no Hackatime connection opens HQ
- **THEN** the room is unlit, the fuse box is marked, and the calendar still says 6 of 7

#### Scenario: Reconnected
- **WHEN** that participant connects Hackatime from the fuse box
- **THEN** they return to HQ and the room is lit at its condition

#### Scenario: Hackatime unreachable
- **WHEN** Hackatime can't be reached while HQ loads
- **THEN** the room is lit at its condition and a message gives the time of the last successful read

### Requirement: Today's numbers are always on screen in HQ
HQ SHALL always show, whether or not a panel is open: today's Hackatime time and Lapse time against the 30-minute mark, the current streak, the multiplier today earns, the balance, and when Hackatime was last read. These SHALL be the figures read when the page was loaded; HQ SHALL NOT re-read them on a timer.

#### Scenario: Partway through a day
- **WHEN** a participant on a 5-day streak with 10 minutes of Hackatime time today opens HQ
- **THEN** the strip shows 10 of 30 minutes from Hackatime, a 5-day streak, 1.05x, the balance and the time of the read

#### Scenario: Panel open
- **WHEN** that participant opens the packing table
- **THEN** the strip is still shown with the same figures

#### Scenario: Left open
- **WHEN** HQ is left open for an hour
- **THEN** the figures do not change until the participant reloads or completes an action

### Requirement: The room shows where the active project's ship stands
Without opening a panel, the room SHALL show the state of the active project's latest ship: a draft as an open box on the packing table, a ship under review as gone from the table, and a ship that needs changes as a box sent back with a note on it. The packing table control SHALL say the same in words.

#### Scenario: Under review
- **WHEN** the active project's ship #2 is submitted
- **THEN** the table is empty and its control reads "ship #2 is with the reviewer"

#### Scenario: Sent back
- **WHEN** the reviewer asks for changes to ship #2
- **THEN** a box with a note is on the table and its control reads "ship #2 needs changes"

### Requirement: HQ is for desktop browsers
In a window narrower than the city's minimum width, HQ SHALL show a message that it is built for a desktop, with a link back to the dashboard, and SHALL NOT draw the room or download its code. No panel SHALL be offered there.

#### Scenario: Phone
- **WHEN** a participant opens HQ in a 390-pixel-wide window
- **THEN** the desktop message and a link to the dashboard are shown, with no room and no panels

#### Scenario: Deep link on a phone
- **WHEN** that participant follows a link to the packing table panel
- **THEN** the same desktop message is shown

### Requirement: The garage holds still for reduced motion
For a participant who asks for reduced motion, the room SHALL be drawn and fully usable with nothing moving: no flicker, no camera move, no vehicle.

#### Scenario: Reduced motion
- **WHEN** a participant who asks for reduced motion opens HQ at condition 3
- **THEN** the room is drawn at condition 3, nothing in it moves, and every object opens

### Requirement: The controls work when the room can't be drawn
On a desktop browser that can't draw the room, or where drawing it fails, HQ SHALL still show the strip, the labelled controls and the panels, so a participant is never kept from logging or shipping.

#### Scenario: No WebGL
- **WHEN** a participant opens HQ in a desktop browser without WebGL
- **THEN** the controls are shown without the room and every panel opens

#### Scenario: The room fails while loading
- **WHEN** the room's code fails to load
- **THEN** the controls and panels are still usable

### Requirement: The garage is each participant's own
HQ SHALL show only the signed-in participant's projects, days, ships, coins and condition, and every panel SHALL be refused to a signed-out visitor.

#### Scenario: Signed out
- **WHEN** a signed-out visitor opens a link to the workbench panel
- **THEN** they are asked to sign in and return to that panel afterwards
