# Spec Delta

## Purpose

Lets Fellows Lite participants show appreciation for each other's public projects with a like, and shows everyone how many likes a project has, without paying for likes or revealing who gave them.

## ADDED Requirements

### Requirement: A participant can like a public project
A signed-in participant SHALL be able to like a public project from the feed and from the project's public page. A participant SHALL have at most one like on a project. Liking a project that they already like SHALL change nothing.

#### Scenario: Liking
- **WHEN** a participant likes a public project that has 3 likes and that they haven't liked
- **THEN** the project shows 4 likes and shows the participant that they like it

#### Scenario: Liking twice
- **WHEN** the same like is submitted twice, one straight after the other
- **THEN** the project's count has gone up by one, not two

### Requirement: A like can be taken back
A participant SHALL be able to remove their like at any time. Removing a like they don't have SHALL change nothing.

#### Scenario: Unliking
- **WHEN** a participant removes their like from a project that has 4 likes
- **THEN** the project shows 3 likes and the participant can like it again

#### Scenario: Unliking twice
- **WHEN** the same removal is submitted twice
- **THEN** the count has gone down by one, not two

### Requirement: Only participants can like
A like SHALL be accepted only from a signed-in person who has joined Fellows Lite. The server SHALL refuse a like from anyone else and store nothing. A signed-out visitor SHALL be offered a way to sign in that returns them to the project, and a signed-in person who hasn't joined SHALL be offered the join step.

#### Scenario: Visitor
- **WHEN** a signed-out visitor looks at a public project
- **THEN** they see the like count and a link to sign in, and no like control

#### Scenario: Signed in but not joined
- **WHEN** a signed-in person who hasn't joined Fellows Lite looks at a public project
- **THEN** they see the like count and a link to the join step

#### Scenario: Forged like
- **WHEN** a like is submitted by someone who is signed out or hasn't joined
- **THEN** it is refused and the count does not change

### Requirement: A participant cannot like their own project
The owner of a project SHALL NOT be able to like it. The owner SHALL see the like count without a like control, and the server SHALL refuse a like from the owner.

#### Scenario: Looking at their own project
- **WHEN** a participant opens the public page of their own project
- **THEN** they see how many likes it has and no like control

#### Scenario: Forged own like
- **WHEN** the owner submits a like for their own project
- **THEN** it is refused and the count does not change

### Requirement: Only public projects can be liked
A like SHALL be accepted only for a project that is public at that moment: not hidden, and with at least one approved ship. A like for any other project SHALL be refused in the same way as a like for a project that doesn't exist.

#### Scenario: Hidden project
- **WHEN** a participant submits a like for a project its owner has hidden
- **THEN** it is refused, nothing is stored, and the answer is the same as for a project that doesn't exist

#### Scenario: Nothing approved yet
- **WHEN** a participant submits a like for a project with no approved ship
- **THEN** it is refused and nothing is stored

### Requirement: Everyone sees the count and nobody sees the names
The number of likes on a public project SHALL be shown to everyone, signed in or not, on the feed, in search results and on the project's public page. Who liked a project SHALL NOT be shown or made available to anyone, including the project's owner. A participant SHALL be shown only whether they themselves like it.

#### Scenario: Count for a visitor
- **WHEN** a signed-out visitor opens a public project with 12 likes
- **THEN** they see that 12 fellows like it

#### Scenario: One like
- **WHEN** a project has exactly one like
- **THEN** the count is worded for one person

#### Scenario: The owner looks for names
- **WHEN** the owner of a liked project opens its public page or their own project page
- **THEN** no name or other detail of anyone who liked it is shown

### Requirement: Likes change nothing else
A like SHALL NOT pay coins to anyone, SHALL NOT count toward a streak or a multiplier, and SHALL NOT change the order of the feed or of search results.

#### Scenario: Order of the feed
- **WHEN** an older project has more likes than a newer one
- **THEN** the newer project is still shown first

#### Scenario: Balance
- **WHEN** a participant's project is liked
- **THEN** their balance and pending coins are unchanged

### Requirement: Likes follow the project and the person
A project's likes SHALL be kept while it is hidden and shown again when it is made public again. When a project is deleted, or a participant leaves Fellows Lite or their account is deleted, the likes on that project and the likes given by that participant SHALL be removed.

#### Scenario: Hidden, then shown
- **WHEN** an owner hides a project with 5 likes and later shows it again
- **THEN** it shows 5 likes

#### Scenario: A participant's account is deleted
- **WHEN** a participant who liked a project has their account deleted
- **THEN** that project's count goes down by one

### Requirement: Liking works without scripting
The like and unlike controls SHALL work with scripting unavailable, returning the participant to the project they acted on. With scripting available the count and control SHALL update in place without leaving the participant's position in the feed, and SHALL go back to their true state if the server refuses.

#### Scenario: Without scripting
- **WHEN** a participant with scripting unavailable likes the fourth project in the feed
- **THEN** the page they return to shows that project with the new count

#### Scenario: In place
- **WHEN** a participant likes the fourth project in the feed
- **THEN** the count goes up where they are, and the feed does not jump

#### Scenario: Session ended
- **WHEN** a participant whose session has ended presses like
- **THEN** the count returns to what it was and they are told to sign in again
