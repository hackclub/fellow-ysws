# Spec Delta

## MODIFIED Requirements

### Requirement: A day is worth its hours times the rate times its multiplier
A day's coins for a project SHALL be that project's hours on that day (its Hackatime time, which includes time recorded with Lapse, less any time the reviewer struck), times the rate for that day, times the participant's multiplier for that day, rounded down to a hundredth of a coin. Business time and technical time SHALL be paid at the same rate. Days that aren't productive SHALL still earn, at a multiplier of 1.00.

#### Scenario: Streak day
- **WHEN** a project has 2 hours of Hackatime time on a day with a multiplier of 1.20 and a rate of 10
- **THEN** the day is worth 24.00 coins

#### Scenario: Lapse time is not counted twice
- **WHEN** a project has 1 hour 30 minutes of Hackatime time on a day, 30 minutes of it a Lapse recording linked from a business entry, with a multiplier of 1.00 and a rate of 10
- **THEN** the day is worth 15.00 coins

#### Scenario: Struck time
- **WHEN** that day's business entry is struck by the reviewer
- **THEN** the day is worth 10.00 coins

#### Scenario: Short day
- **WHEN** a project has 15 minutes of Hackatime time on a day that isn't productive, at a rate of 10
- **THEN** the day is worth 2.50 coins
