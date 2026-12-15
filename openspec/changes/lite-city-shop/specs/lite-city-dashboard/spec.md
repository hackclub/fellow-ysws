# Spec Delta

## Purpose

Presents the Fellows Lite dashboard as a clickable isometric city whose buildings lead to the program's pages, with a plain dashboard for phones and for anyone the city can't or shouldn't be drawn for.

## ADDED Requirements

### Requirement: The desktop dashboard is a city
On a wide screen with WebGL available and no reduced-motion preference, a signed-in participant's dashboard SHALL show a low-poly isometric city drawn in three dimensions from a fixed viewpoint. The participant SHALL NOT be able to rotate, pan or zoom the view.

#### Scenario: Participant opens the dashboard on a laptop
- **WHEN** a participant opens the dashboard on a screen at least 900 pixels wide with WebGL available
- **THEN** the city is shown from a fixed isometric viewpoint

#### Scenario: Dragging the city
- **WHEN** the participant drags or scrolls over the city
- **THEN** the viewpoint does not change and the page scrolls as normal

### Requirement: Named buildings lead to pages
The city SHALL contain four named buildings, each carrying its name as a sign: `facebook` leading to the public project list, `amazon` leading to the shop, the participant's HQ leading to their own projects and daily log, and `YC`. Activating a building that has a destination SHALL open that destination.

#### Scenario: Clicking facebook
- **WHEN** the participant clicks the `facebook` building
- **THEN** the public project list opens

#### Scenario: Clicking amazon
- **WHEN** the participant clicks the `amazon` building
- **THEN** the shop opens

#### Scenario: Clicking the HQ
- **WHEN** the participant clicks their HQ
- **THEN** their own projects, streak and daily log are shown

#### Scenario: Clicking scenery
- **WHEN** the participant clicks a building, road or tree that is not one of the four named buildings
- **THEN** nothing happens

### Requirement: Buildings respond to the pointer
A named building under the pointer SHALL be visibly highlighted and SHALL show a label naming where it leads. The pointer SHALL become a hand over a building that has a destination.

#### Scenario: Hovering amazon
- **WHEN** the pointer is over the `amazon` building
- **THEN** the building is highlighted, a label reading "shop" is shown, and the pointer is a hand

#### Scenario: Leaving a building
- **WHEN** the pointer moves off the building
- **THEN** the highlight and label are removed

### Requirement: The YC building is locked
The `YC` building SHALL be shown as locked. Hovering it SHALL show "opening soon", and activating it SHALL NOT navigate anywhere.

#### Scenario: Clicking YC
- **WHEN** the participant clicks the `YC` building
- **THEN** the page stays on the dashboard and "opening soon" is shown

### Requirement: The participant's numbers stay visible over the city
The city view SHALL show the participant's coin balance, pending coins, streak and today's multiplier without the participant having to open a building.

#### Scenario: Participant with a streak
- **WHEN** a participant with a balance of 40.00 coins, 12.50 pending coins and a 7-day streak opens the city
- **THEN** all three figures and today's multiplier are visible alongside the city

### Requirement: The city can be used without a pointer
Every named building's destination SHALL also be reachable as an ordinary link on the dashboard that works with a keyboard and is announced by a screen reader. The locked building SHALL be announced as unavailable.

#### Scenario: Keyboard only
- **WHEN** a participant tabs through the dashboard and presses Enter on "shop"
- **THEN** the shop opens

#### Scenario: Screen reader
- **WHEN** a screen reader reads the dashboard
- **THEN** it announces links for projects, shop and the participant's HQ, and announces YC as opening soon

### Requirement: Phones get a plain dashboard
On a screen narrower than 900 pixels the dashboard SHALL show a plain view with the same destinations and the same figures as the city, and SHALL NOT draw or download the three-dimensional city.

#### Scenario: Participant on a phone
- **WHEN** a participant opens the dashboard on a phone
- **THEN** they see their figures and links to projects, shop and their own work, with YC marked as opening soon, and no city is drawn

#### Scenario: Nothing is lost on a phone
- **WHEN** a participant uses the plain dashboard
- **THEN** every page reachable from the city is reachable from it

### Requirement: The plain dashboard is the fallback
The plain dashboard SHALL also be shown, at any screen width, when the browser cannot draw the city or when the participant has asked for reduced motion.

#### Scenario: No WebGL
- **WHEN** a participant opens the dashboard in a browser where WebGL is unavailable
- **THEN** the plain dashboard is shown and no error is displayed

#### Scenario: Reduced motion
- **WHEN** a participant whose device asks for reduced motion opens the dashboard on a laptop
- **THEN** the plain dashboard is shown

#### Scenario: The city fails while loading
- **WHEN** the city fails to load or crashes while drawing
- **THEN** the plain dashboard replaces it

### Requirement: The city does not block the dashboard
The participant's figures and the ordinary links SHALL be usable before the city has finished loading, and the city SHALL NOT redraw continuously while nothing in it is changing.

#### Scenario: Slow connection
- **WHEN** the city is still loading
- **THEN** the participant's figures and the links to projects, shop and their own work are already shown and usable

### Requirement: The city is only for Fellows Lite
The city and the plain dashboard SHALL appear only on the Fellows Lite dashboard. No Fellows Fund page SHALL change.

#### Scenario: Fund dashboard
- **WHEN** a Fund applicant opens their Fund pages
- **THEN** they look and behave as they did before this change
