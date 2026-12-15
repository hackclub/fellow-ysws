# Spec Delta

## MODIFIED Requirements

### Requirement: The participant's numbers stay visible over the city
The city view SHALL show the participant's spendable coin balance, and no other figure, in the bottom-left corner of the city, without the participant having to open a building. Pending coins, streak and today's multiplier SHALL be shown in HQ and not on the dashboard.

#### Scenario: Participant with a streak
- **WHEN** a participant with a balance of 40.00 coins, 12.50 pending coins and a 7-day streak opens the city
- **THEN** 40.00 is shown in the bottom-left corner of the city, and the pending coins, streak and multiplier are not shown on the dashboard

#### Scenario: The rest is in HQ
- **WHEN** that participant opens HQ
- **THEN** the pending coins, the streak and today's multiplier are shown there

## ADDED Requirements

### Requirement: The balance is shown with a coin
Wherever the dashboard or the shop header shows the participant's balance, it SHALL be shown beside a coin bearing a dollar sign. The coin SHALL be decorative: the balance SHALL be readable and announced as a number of coins without it. The coin SHALL NOT move for a participant who asks for reduced motion.

#### Scenario: Balance on the dashboard
- **WHEN** a participant with 17.60 coins opens the dashboard
- **THEN** a coin and "17.60" are shown together, and a screen reader announces the balance as 17.60 coins

#### Scenario: Reduced motion
- **WHEN** a participant who asks for reduced motion opens the dashboard
- **THEN** the coin is shown and does not turn

### Requirement: Clicking a building goes inside it
When a participant clicks a named building that leads somewhere, the view SHALL move in toward that building, the screen SHALL then be covered in that building's colour, and the building's page SHALL open. The whole move SHALL take no longer than one second before the page is allowed to appear.

#### Scenario: Entering the shop
- **WHEN** a participant clicks the amazon building
- **THEN** the view moves in on it, the screen is covered, and the shop opens

#### Scenario: The locked building
- **WHEN** a participant clicks the YC building
- **THEN** the view does not move in, nothing opens, and the building shows that it is locked

### Requirement: A loading mark covers the wait between pages
The cover SHALL close over the screen in the building's colour and carry the place's name. If the destination is not ready when the cover is complete, a loading mark SHALL be shown on the cover until it is. The cover SHALL be removed once the destination is shown, and SHALL be removed in any case after a few seconds so a participant is never left looking at it.

#### Scenario: Slow page
- **WHEN** the shop takes two seconds to load after the amazon building is clicked
- **THEN** the loading mark is shown on the cover until the shop appears

#### Scenario: Navigation fails
- **WHEN** the destination never loads
- **THEN** the cover is removed within a few seconds and the participant can use the page they are on

### Requirement: The links enter without the camera move
Following a place's ordinary link, by pointer or keyboard, SHALL open its page without moving the view first. Where the city is shown, the cover and loading mark SHALL still bridge the page change.

#### Scenario: Keyboard
- **WHEN** a participant focuses the amazon link and presses Enter
- **THEN** the shop opens with no camera move

### Requirement: Returning to the city shows it arriving
When the dashboard opens in a browser that can show the city, a still picture of the city SHALL be shown where the city will be, with every building where the live city will draw it, until the city has drawn; the still SHALL then fade into the live city. If the participant came back from a building they entered from the city, the view SHALL start close to that building and pull back to the whole city. The balance and the ordinary links SHALL stay usable throughout.

#### Scenario: Back from the shop
- **WHEN** a participant who entered the shop from the amazon building returns to the dashboard
- **THEN** the still picture of the city is shown, then the live city appears close to the amazon building and pulls back to the full view

#### Scenario: Links during loading
- **WHEN** the city is still loading
- **THEN** the balance is shown and the links to projects, shop and HQ work

### Requirement: The city's layout is used from the first paint where it was shown before
In a browser that showed the city on a previous visit, the dashboard SHALL open in the city's layout immediately, without first showing the plain dashboard's layout. If that browser can no longer show the city, the plain dashboard SHALL be shown.

#### Scenario: Second visit on a desktop
- **WHEN** a participant opens the dashboard in a browser that showed the city last time
- **THEN** the page opens in the city's layout with the still picture of the city, and the plain layout is never shown

#### Scenario: Window made narrow
- **WHEN** that participant opens the dashboard in the same browser with a 390-pixel-wide window
- **THEN** the plain dashboard is shown and no city is drawn or downloaded

### Requirement: Signed-in pages have no navigation bar
Once signed in, no Lite page other than the home page SHALL show the site's navigation bar. The dashboard and the join step SHALL have nothing above them. Every other signed-in page, including projects, the shop, HQ and the review area, SHALL show one link back to the city as part of the page itself: in the shop's own bar in the shop, and above the heading elsewhere. A signed-out visitor SHALL see the site's navigation on every page.

#### Scenario: Inside the shop
- **WHEN** a signed-in participant opens the shop
- **THEN** there is no navigation bar, and a "Back to the city" link opens the dashboard

#### Scenario: The city itself
- **WHEN** a signed-in participant opens the dashboard
- **THEN** nothing is shown above the city

#### Scenario: A visitor
- **WHEN** a signed-out visitor opens the projects page
- **THEN** the site's navigation, with "Sign in", is shown
