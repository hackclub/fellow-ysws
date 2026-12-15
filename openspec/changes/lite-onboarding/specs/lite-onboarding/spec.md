# Spec Delta

## Purpose

Helps a new Fellows Lite participant understand what each place on the dashboard is for and get from joining to a first project, a first ship and a first purchase.

## ADDED Requirements

### Requirement: A first visit starts a tour of the places
The first time a participant opens the dashboard, the system SHALL start a tour with one step for each of HQ, facebook, amazon and YC, in that order. Each step SHALL name the place and say in one or two sentences what it is for. The tour SHALL NOT start by itself again once the participant has finished or skipped it, on any device.

#### Scenario: New participant
- **WHEN** a participant who has just joined opens the dashboard
- **THEN** the tour's first step is shown, about HQ, and says that it is where projects are started and work is logged

#### Scenario: Returning participant
- **WHEN** a participant who finished the tour yesterday opens the dashboard on a different device
- **THEN** no tour is shown

#### Scenario: YC step
- **WHEN** the participant reaches the YC step
- **THEN** it says that pitches will live there and that it is not open yet

### Requirement: The tour can be skipped at any step
Every step of the tour SHALL offer a way to skip the rest. Skipping SHALL close the tour at once, leave the dashboard usable, and count as having seen it. Pressing Escape SHALL skip.

#### Scenario: Skipping on the first step
- **WHEN** a participant chooses to skip on the first step and reloads the dashboard
- **THEN** the tour closes immediately and is not shown after the reload

#### Scenario: Leaving without choosing
- **WHEN** a participant closes the browser on the second step without finishing or skipping
- **THEN** the tour starts again from the first step on their next visit

### Requirement: The tour moves forward and back
A participant SHALL be able to go to the next step and back to the previous one, and SHALL be told which step of how many they are on.

#### Scenario: Going back
- **WHEN** a participant on step 3 of 4 chooses back
- **THEN** step 2 of 4 is shown

### Requirement: The tour ends by offering to start a project
The last step SHALL offer to start a project, leading to the new-project page, and a way to finish without doing so. Either choice SHALL count as having seen the tour.

#### Scenario: Starting a project from the tour
- **WHEN** a participant chooses to start a project on the last step
- **THEN** the new-project page opens and the tour does not start again on their next visit to the dashboard

### Requirement: The tour can be replayed
A participant who has seen the tour SHALL be able to start it again from the dashboard. Replaying SHALL NOT change anything else about their account.

#### Scenario: Replaying
- **WHEN** a participant who skipped the tour chooses to take it again
- **THEN** the tour starts from its first step

### Requirement: The tour points at the place it describes
Where the city is shown, each step SHALL mark the building it describes so it stands out from the rest. Where the plain dashboard is shown, each step SHALL mark that place's link instead. The words of each step SHALL be the same in both.

#### Scenario: City
- **WHEN** the tour is on the amazon step in the city
- **THEN** the amazon building is highlighted and the step's text is shown beside the city

#### Scenario: Phone
- **WHEN** the tour is on the amazon step on a 390-pixel-wide screen
- **THEN** the same text is shown, the amazon link is marked, and no city is drawn

### Requirement: The tour works without a pointer
The tour SHALL be operable by keyboard alone and SHALL be announced to assistive technology: opening it moves focus to it, each step's text is announced when it changes, and closing it returns focus to the dashboard.

#### Scenario: Keyboard only
- **WHEN** a participant uses only the keyboard
- **THEN** they can move through every step, go back, skip and start a project

### Requirement: A checklist shows the steps to a first purchase
The dashboard SHALL show a getting-started checklist with five steps: connect Hackatime, create a project, log a 30-minute day, ship, and spend coins. Each step SHALL link to the page where it is done, and the checklist SHALL say how many of the five are complete.

#### Scenario: Nothing done yet
- **WHEN** a participant who has only joined opens the dashboard
- **THEN** the checklist shows 0 of 5, and the first step links to connecting Hackatime

### Requirement: Checklist steps are ticked from what was actually done
A step SHALL be shown as complete exactly when the participant has done it: Hackatime is connected; they have at least one project; at least one of their days has counted as productive; they have submitted at least one ship; they have placed at least one shop order. A participant SHALL NOT be able to tick a step by hand.

#### Scenario: Project created
- **WHEN** a participant who has connected Hackatime and created a project opens the dashboard
- **THEN** the checklist shows 2 of 5 with those two steps complete

#### Scenario: Refunded order still counts
- **WHEN** a participant's only order has been refunded
- **THEN** the spend step still shows as complete

### Requirement: The checklist goes away when finished or dismissed
The checklist SHALL NOT be shown once all five steps are complete. A participant SHALL be able to dismiss it earlier, and a dismissed checklist SHALL stay dismissed on every device.

#### Scenario: All done
- **WHEN** a participant has completed all five steps
- **THEN** the dashboard shows no checklist

#### Scenario: Dismissed early
- **WHEN** a participant with 2 of 5 complete dismisses the checklist and signs in on another device
- **THEN** no checklist is shown

### Requirement: Onboarding is each participant's own
Marking the tour seen or the checklist dismissed SHALL require a signed-in participant and SHALL affect only that participant.

#### Scenario: Signed out
- **WHEN** a request to mark the tour seen arrives without a Lite session
- **THEN** nothing is recorded

### Requirement: The tour holds the page until it ends
While the tour is showing, everything on the dashboard other than the tour itself and the place the current step is about SHALL be dimmed and SHALL NOT respond to a pointer or the keyboard. Over the city that building SHALL stay lit inside a ring with the tour's words beside it; on the plain dashboard its link SHALL stay lit. Ending the tour SHALL restore the page at once.

#### Scenario: Clicking past the tour
- **WHEN** a participant on step 1 clicks the amazon building or its link
- **THEN** nothing opens and the tour is still on step 1

#### Scenario: Tabbing past the tour
- **WHEN** a participant presses Tab repeatedly during the tour
- **THEN** focus stays on the tour's controls

#### Scenario: The lit building follows the step
- **WHEN** a participant over the city moves from the HQ step to the amazon step
- **THEN** the ring of light moves from the HQ building to the amazon building and the words move beside it

#### Scenario: Skipping
- **WHEN** a participant chooses "Skip the tour"
- **THEN** the dimming is removed and every link and building works
