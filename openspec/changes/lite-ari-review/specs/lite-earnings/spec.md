# Spec Delta

## MODIFIED Requirements

### Requirement: Coins are paid only when a ship is approved
Coins SHALL enter a participant's balance only for the days of a ship that Ari has approved. The technical time of those days SHALL be paid when Ari's approval is applied. Their business time SHALL be paid only when Ari has approved the ship and an admin has reviewed its business time, at whichever of the two happens last. No action by an admin of this system SHALL pay technical time, and nothing SHALL pay a ship Ari sent back or rejected.

#### Scenario: Approval
- **WHEN** Ari approves a ship covering 12 days whose technical time is worth 180.00 coins
- **THEN** the participant's balance rises by 180.00 and the project's pending coins fall by 180.00

#### Scenario: Rejection
- **WHEN** Ari rejects a ship
- **THEN** the balance is unchanged and the days it covered are pending again

#### Scenario: Business reviewed first
- **WHEN** an admin marks a ship's business time reviewed while Ari is still reviewing it
- **THEN** nothing is paid, and the business coins are paid at the moment Ari approves

#### Scenario: Ari approves first
- **WHEN** Ari approves a ship whose business time is worth 40.00 coins and hasn't been reviewed
- **THEN** only the technical coins are paid, and the 40.00 are paid when an admin marks the business time reviewed

#### Scenario: Business reviewed, ship sent back
- **WHEN** an admin has marked a ship's business time reviewed and Ari then sends the ship back or rejects it
- **THEN** no business coins are paid

### Requirement: Paid days are recorded permanently
Each payment for a day SHALL be recorded once with the hours, rate, multiplier and coins used, and whether it paid the day's technical time or its business time. A paid record SHALL NOT be changed or deleted by anyone through any interface, and a later rate change, streak reset, strike or Hackatime change SHALL NOT alter it. A day's technical time SHALL be paid at most once and its business time at most once.

#### Scenario: Rate changes after payout
- **WHEN** the rate changes after a day was paid
- **THEN** that day's record and the participant's balance are unchanged

#### Scenario: Double payout attempt
- **WHEN** two approvals covering the same day are attempted
- **THEN** the day's technical time is paid once and the second is refused

#### Scenario: Two parts of one day
- **WHEN** a day's technical time is paid on Ari's approval and its business time three days later
- **THEN** the day has two records, one for each part, and neither changes the other

#### Scenario: Days paid before this change
- **WHEN** a day was paid in full before payouts were split
- **THEN** its single record stands for both parts and neither can be paid again

## ADDED Requirements

### Requirement: A deflated approval pays a share of the technical coins
When Ari approves less technical time than a ship claimed, the technical coins of every day the ship covers SHALL be multiplied by the approved time divided by the claimed time, rounded down to a hundredth of a coin per day. When Ari states no approved time, or one equal to or greater than the claim, the technical coins SHALL be paid in full. Business coins SHALL NOT be reduced by Ari's approved time.

#### Scenario: Two thirds approved
- **WHEN** a ship claims 9 hours of technical time worth 108.00 coins over its days and Ari approves 6 hours
- **THEN** 72.00 technical coins are paid

#### Scenario: Approved in full
- **WHEN** Ari approves a ship without stating an approved time
- **THEN** every day's technical coins are paid in full

#### Scenario: More than was claimed
- **WHEN** Ari states an approved time greater than the ship claimed
- **THEN** the technical coins are paid in full and no more

#### Scenario: Business coins are not deflated
- **WHEN** Ari approves 6 of 9 technical hours on a ship that also has business time worth 40.00 coins
- **THEN** the business time still pays 40.00 once it has been reviewed

### Requirement: Deflation does not touch the streak or multipliers
A deflated approval SHALL NOT change which days are productive, the participant's streak, or the multiplier of any day. Each day the ship covers SHALL keep the multiplier it had when the approval was applied, and the time counted toward the streak SHALL be the time the ship claimed.

#### Scenario: Streak survives a deflation
- **WHEN** a participant on a 5-day streak has a ship covering those days approved for half its technical time
- **THEN** their streak is still 5 days and each of those days was paid at the multiplier it had earned

#### Scenario: Later days
- **WHEN** a ship is approved for half its technical time and the participant works the next day
- **THEN** the next day's multiplier is what it would have been had the ship been approved in full
