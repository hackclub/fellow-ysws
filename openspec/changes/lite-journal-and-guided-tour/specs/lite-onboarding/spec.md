# Spec Delta

## MODIFIED Requirements

### Requirement: A first visit starts a tour of the places
The first time a participant opens the dashboard on a desktop browser, the system SHALL start a guided first run of five steps, in this order: go to HQ; connect Hackatime at the fuse box; start a project at the packing table; see how a day is logged at the workbench; explore the city. Each step SHALL say in one or two sentences what the thing is for in the program. The tour SHALL NOT start by itself again once the participant has finished or skipped it, on any device.

#### Scenario: New participant
- **WHEN** a participant who has just joined opens the dashboard
- **THEN** the first step is shown over the city, pointing at HQ and saying it is their garage, where everything they build is logged and shipped

#### Scenario: Returning participant
- **WHEN** a participant who finished the tour yesterday opens the dashboard on a different device
- **THEN** no tour is shown

#### Scenario: Fuse box step
- **WHEN** the participant reaches the fuse box step
- **THEN** it says that Hackatime tracks the time they spend building, that connecting it turns the lights on, and it offers to connect

#### Scenario: Packing table step
- **WHEN** the participant reaches the packing table step
- **THEN** it says that a project starts as a box on this table, and that the garage fills up as they ship and keep shipping

#### Scenario: Workbench step
- **WHEN** the participant reaches the workbench step
- **THEN** it explains, one part at a time, today's time, the journal, the business or technical choice, the optional Lapse link and the no-AI rule

#### Scenario: Last step
- **WHEN** the participant reaches the last step
- **THEN** it tells them to explore the city and start building, and finishing it leaves them free to go anywhere

#### Scenario: Phone
- **WHEN** a participant who has never seen the tour opens the dashboard on a 390-pixel-wide screen
- **THEN** no tour starts, and it still starts the first time they open the dashboard on a desktop browser

### Requirement: The tour can be skipped at any step
Every step of the tour SHALL offer a way to skip the rest. Choosing it, or pressing Escape, SHALL ask the participant to confirm before anything is skipped, saying that the tour can be taken again later. Confirming SHALL close the tour at once, leave the page usable, and count as having seen it. Declining SHALL return to the same step.

#### Scenario: Confirming on the first step
- **WHEN** a participant chooses to skip on the first step, confirms, and reloads the dashboard
- **THEN** the tour closes immediately and is not shown after the reload

#### Scenario: Changing their mind
- **WHEN** a participant chooses to skip on the third step and then declines the confirmation
- **THEN** the tour is still on the third step and nothing is recorded

#### Scenario: Escape
- **WHEN** a participant presses Escape during the tour
- **THEN** the confirmation is shown and the tour has not been skipped

#### Scenario: Leaving without choosing
- **WHEN** a participant closes the browser on the second step without finishing or skipping
- **THEN** the tour resumes on their next visit at the first step they haven't completed

### Requirement: The tour can be replayed
A participant who has seen the tour SHALL be able to start it again from the dashboard. A replay SHALL walk all five steps, offering to move on from any step whose action is already done. Replaying SHALL NOT change anything else about their account.

#### Scenario: Replaying
- **WHEN** a participant who skipped the tour chooses to take it again
- **THEN** the tour starts from its first step

#### Scenario: Replaying with everything done
- **WHEN** a participant with Hackatime connected and a project replays the tour
- **THEN** the fuse box and packing table steps are shown with a way to continue, and nothing asks them to connect or create again

### Requirement: The tour points at the place it describes
Each step SHALL mark the thing it is about so it stands out from the rest: the HQ building over the city, and the fuse box, packing table, workbench and garage door in the garage. Where the city or the room isn't drawn, the step SHALL mark that thing's link or labelled control instead. The words of each step SHALL be the same either way.

#### Scenario: City
- **WHEN** the tour is on its first step in the city
- **THEN** the HQ building is highlighted and the step's text is shown beside it

#### Scenario: Garage
- **WHEN** the tour is on the packing table step in the garage
- **THEN** the packing table is highlighted and the step's text is shown beside it

#### Scenario: No WebGL
- **WHEN** the tour is on the packing table step in a desktop browser that can't draw the room
- **THEN** the same text is shown and the "packing table" control is marked

### Requirement: The tour works without a pointer
The tour SHALL be operable by keyboard alone and SHALL be announced to assistive technology: opening it moves focus to it, each step's text is announced when it changes, the thing a step is about can be reached and activated from the keyboard, the skip confirmation holds focus while it is open, and closing the tour returns focus to the page.

#### Scenario: Keyboard only
- **WHEN** a participant uses only the keyboard
- **THEN** they can enter HQ, open each object the tour points at, complete every step, and skip with confirmation

### Requirement: The tour holds the page until it ends
While the tour is showing, everything other than the tour itself, the thing the current step is about and the panel that thing opens SHALL be dimmed and SHALL NOT respond to a pointer or the keyboard. Ending the tour SHALL restore the page at once.

#### Scenario: Clicking past the tour
- **WHEN** a participant on the first step clicks the amazon building or its link
- **THEN** nothing opens and the tour is still on the first step

#### Scenario: Using what the step opens
- **WHEN** a participant on the packing table step opens the packing table
- **THEN** its panel is fully usable and the other objects in the room still don't respond

#### Scenario: Tabbing past the tour
- **WHEN** a participant presses Tab repeatedly during the tour
- **THEN** focus stays within the tour's controls, the thing the step is about and its panel

#### Scenario: Skipping
- **WHEN** a participant confirms skipping the tour
- **THEN** the dimming is removed and every link, building and object works

## ADDED Requirements

### Requirement: A step is finished by doing it
Each step that asks for an action SHALL be complete exactly when that action has happened: the participant is in HQ; Hackatime is connected; they have at least one project. The tour SHALL move to the next step by itself when the action is done, and SHALL NOT let a first-time participant move past such a step any other way than doing it or skipping the tour. The workbench and last steps ask for nothing and SHALL be moved past with a control.

#### Scenario: Entering HQ
- **WHEN** a participant on the first step clicks the HQ building
- **THEN** HQ opens with the tour on the fuse box step

#### Scenario: Connecting Hackatime
- **WHEN** a participant on the fuse box step connects Hackatime and is returned to HQ
- **THEN** the room is lit and the tour is on the packing table step

#### Scenario: Starting a project
- **WHEN** a participant on the packing table step creates their first project
- **THEN** the tour is on the workbench step

#### Scenario: Already connected
- **WHEN** a participant who connected Hackatime before joining starts the tour and enters HQ
- **THEN** the tour goes straight to the packing table step

### Requirement: The tour resumes where the participant is
A tour that hasn't been finished or skipped SHALL be shown on the dashboard and in HQ, at the first step the participant hasn't completed, whichever page they open and after any reload. On the dashboard that SHALL be the first step for as long as any later step remains.

#### Scenario: Reload in the garage
- **WHEN** a participant with Hackatime connected and no project reloads HQ during the tour
- **THEN** the tour is on the packing table step

#### Scenario: Back to the city mid-tour
- **WHEN** that participant goes back to the dashboard without finishing
- **THEN** the tour points at HQ again

#### Scenario: Another place
- **WHEN** a participant with an unfinished tour opens the shop by its address
- **THEN** the shop is shown without the tour

### Requirement: Finishing the tour sends the participant to explore
Finishing the last step SHALL count as having seen the tour, close it, and leave the participant in the garage with the garage door marked as the way to the city.

#### Scenario: Finishing
- **WHEN** a participant finishes the last step and later opens the dashboard
- **THEN** no tour is shown and every building can be entered

## REMOVED Requirements

### Requirement: The tour moves forward and back
**Reason**: Steps are now finished by doing them in two different places, so there is no earlier step to go back to. The tour still says which step of how many it is on.
**Migration**: None. A participant who wants to see a step again replays the tour from the dashboard.

### Requirement: The tour ends by offering to start a project
**Reason**: Starting a project is now the third step of the tour, done at the packing table, instead of an offer at the end.
**Migration**: None. Participants who already finished or skipped the old tour are not shown the new one unless they replay it.
