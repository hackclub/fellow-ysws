# Spec Delta

## Purpose

Gives the Fellows Lite city life in its streets: traffic, police patrols and random car chases that a participant can watch or set off, kept small, silent and cheap enough that the city stays a backdrop to the dashboard.

## ADDED Requirements

### Requirement: Traffic and police drive the streets
While the city is shown and running, civilian cars and police cars SHALL drive along its roads, keep to their lanes and turn at intersections. Police cars SHALL be recognisable as police and SHALL carry a light bar.

#### Scenario: Watching the city
- **WHEN** a participant opens the dashboard on a laptop and watches the city for twenty seconds without touching anything
- **THEN** cars are seen driving along roads and turning at intersections, and at least one police car is among them

#### Scenario: Cars stay on the roads
- **WHEN** traffic is driving with no chase under way
- **THEN** no car drives through a building, over a pavement or across a park

### Requirement: Chases break out on their own
From time to time a car SHALL become wanted and police SHALL pursue it with their light bars flashing. Only one chase SHALL run at a time, and a stretch of ordinary traffic SHALL separate one chase from the next. The first chase SHALL begin within thirty seconds of the city appearing.

#### Scenario: First chase
- **WHEN** a participant opens the dashboard on a laptop and waits thirty seconds
- **THEN** a chase has begun: one car is fleeing and at least one police car with a flashing light bar is following it

#### Scenario: One at a time
- **WHEN** a chase is under way
- **THEN** no second chase begins until that one has ended and ordinary traffic has resumed

### Requirement: Chases are random
Which car is chased, where the chase starts, the route it takes and how it ends SHALL be chosen at random, so that two visits do not show the same chase.

#### Scenario: Two visits
- **WHEN** a participant watches the first chase on two separate visits
- **THEN** the chases differ in at least their starting place or their route

### Requirement: A long chase escalates
The longer a chase runs, the more force SHALL join it, in this order: more police cars, then police vans and a roadblock, then a helicopter with a searchlight that follows the wanted car. No tank or other military vehicle SHALL ever appear.

#### Scenario: Escalation
- **WHEN** a chase runs long enough to reach its highest level
- **THEN** a helicopter with a searchlight is following the wanted car, and police vans are among the pursuers

#### Scenario: Short chase
- **WHEN** a chase ends soon after it begins
- **THEN** no helicopter appeared

### Requirement: Every chase ends and the city recovers
A chase SHALL end within forty-five seconds, by the wanted car crashing, exploding, being boxed in or escaping out of view. Wrecks, smoke, skid marks and scorch marks SHALL fade away afterwards, leaving the city as it was before the chase.

#### Scenario: A chase ends in an explosion
- **WHEN** the wanted car is destroyed
- **THEN** an explosion is shown, the wreck and smoke fade, and within thirty seconds no trace of the chase remains

#### Scenario: A chase never drags on
- **WHEN** forty-five seconds have passed since a chase began
- **THEN** the chase has ended

### Requirement: Chases have small silent effects
A chase MAY show gunfire, as tracer streaks and muzzle flashes between vehicles, and explosions, as a flash, debris and smoke. No people SHALL be drawn. The city SHALL make no sound, and the viewpoint SHALL NOT move or shake because of anything in a chase.

#### Scenario: Gunfire
- **WHEN** police fire on the wanted car
- **THEN** short streaks and flashes are shown between the vehicles, and no person is shown

#### Scenario: Explosion
- **WHEN** a vehicle explodes
- **THEN** the viewpoint stays exactly where it was and no sound is played

### Requirement: The chaos never gets in the dashboard's way
Nothing in the streets SHALL change a building's appearance, cover a named building's sign or hover label, or cover the participant's balance. Hovering and clicking the four named buildings SHALL work the same during a chase as at any other time.

#### Scenario: Opening the shop during a chase
- **WHEN** a participant clicks the amazon building while a chase is under way
- **THEN** the view moves in on the building and the shop opens, as it does when the city is calm

#### Scenario: Buildings are never damaged
- **WHEN** a vehicle explodes beside a building
- **THEN** the building looks the same afterwards as it did before

### Requirement: Clicking a car makes it wanted
Clicking a moving civilian car while no chase is under way SHALL make that car the wanted car and start a chase at once. The pointer SHALL NOT change and nothing SHALL be highlighted when it is over a car. Clicking a police car, a parked car, or any car while a chase is already under way SHALL do nothing.

#### Scenario: Setting off a chase
- **WHEN** a participant clicks a moving civilian car while the city is calm
- **THEN** that car speeds away and police begin to pursue it

#### Scenario: No hint
- **WHEN** the pointer is over a moving car
- **THEN** the pointer is the ordinary arrow and no label or highlight is shown

#### Scenario: Already chasing
- **WHEN** a participant clicks a civilian car while a chase is under way
- **THEN** nothing changes

### Requirement: The streets hold still for the tour and for going inside
While the onboarding tour is pointing at a building, and while the view is moving into a building, nothing in the streets SHALL move and no chase SHALL begin.

#### Scenario: During the tour
- **WHEN** a new participant is on a step of the dashboard tour
- **THEN** the cars are still and no chase effects are shown

#### Scenario: After the tour
- **WHEN** the participant finishes or skips the tour
- **THEN** traffic starts moving again

### Requirement: The city comes to rest when nobody is there
The city SHALL stop moving and stop redrawing while the browser tab is hidden. When the participant has not moved the pointer or pressed a key for sixty seconds, the city SHALL let a chase under way finish, start no new one, and then stop moving and redrawing. It SHALL resume when the participant next moves the pointer or presses a key.

#### Scenario: Tab in the background
- **WHEN** the participant switches to another tab
- **THEN** the city draws no further frames until they come back

#### Scenario: Left alone
- **WHEN** the participant leaves the dashboard open without touching it and any chase has finished
- **THEN** the cars stop and the city draws no further frames

#### Scenario: Coming back
- **WHEN** the participant moves the pointer after the city has come to rest
- **THEN** traffic resumes from where it stopped

### Requirement: Moving the streets does not redraw the city
The street life SHALL be drawn on its own layer over the city. While only the streets are moving, the buildings SHALL NOT be redrawn; the city SHALL redraw only when something about it changes. The street layer SHALL redraw no more than sixty times a second, and vehicles SHALL move smoothly between the simulation's steps.

#### Scenario: Frame rate cap
- **WHEN** a chase is under way on a fast machine
- **THEN** the street layer redraws no more than sixty times in any second

#### Scenario: The city is left alone
- **WHEN** traffic is moving and the participant is not hovering a building, on the tour, or entering a building
- **THEN** the buildings are not redrawn

#### Scenario: Behind a building
- **WHEN** a car drives behind a building as seen from the fixed view
- **THEN** the building hides it

### Requirement: A slow machine degrades gracefully
If the participant's machine cannot keep the street life drawing, the city SHALL first drop its costliest visual pass, and if that is not enough SHALL stop the street life altogether and stand still. The balance, the links and the four buildings SHALL stay usable in every case.

#### Scenario: Slow machine
- **WHEN** the city cannot keep up on a participant's machine even with its costliest pass dropped
- **THEN** any chase ends, the cars stop, no further chases begin, and hovering and clicking the buildings still work

### Requirement: The plain dashboard has no street life
Where the plain dashboard is shown in place of the city, including on phones and for participants who ask for reduced motion, none of the street life SHALL be shown, run or downloaded.

#### Scenario: Reduced motion
- **WHEN** a participant whose device asks for reduced motion opens the dashboard on a laptop
- **THEN** the plain dashboard is shown and nothing on it moves

#### Scenario: Phone
- **WHEN** a participant opens the dashboard on a phone
- **THEN** no code for the city or its street life is downloaded
