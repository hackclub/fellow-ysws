# Spec Delta

## Purpose

Turns a Fellows Lite participant's logged days into coins: an admin sets the hourly rate, unpaid days show as pending coins, and approved ships move them into a permanent ledger that makes up the participant's balance.

## ADDED Requirements

### Requirement: An admin sets the hourly rate
An admin SHALL be able to set the number of coins paid per hour. A new rate SHALL apply only to days that begin after it is set; a day SHALL be priced at the rate in force when that day began for the participant. Every rate SHALL be kept with who set it and when. Until a rate is set, days SHALL be worth 0 coins.

#### Scenario: Raising the rate
- **WHEN** an admin changes the rate from 10 to 12 coins per hour on Wednesday
- **THEN** unpaid days up to and including Wednesday are still priced at 10, and Thursday onward at 12

#### Scenario: Non-admin
- **WHEN** a non-admin submits a rate change
- **THEN** it is refused and the rate is unchanged

#### Scenario: Invalid rate
- **WHEN** an admin submits a negative or non-numeric rate
- **THEN** it is refused with a field error

### Requirement: A day is worth its hours times the rate times its multiplier
A day's coins for a project SHALL be that project's hours on that day (Hackatime time plus Lapse durations that aren't struck), times the rate for that day, times the participant's multiplier for that day, rounded down to a hundredth of a coin. Days that aren't productive SHALL still earn, at a multiplier of 1.00.

#### Scenario: Streak day
- **WHEN** a project has 2 hours of Hackatime time on a day with a multiplier of 1.20 and a rate of 10
- **THEN** the day is worth 24.00 coins

#### Scenario: Both sources
- **WHEN** a project has 1 hour of Hackatime time and a 30-minute Lapse entry on a day with a multiplier of 1.00 and a rate of 10
- **THEN** the day is worth 15.00 coins

#### Scenario: Short day
- **WHEN** a project has 15 minutes of Hackatime time on a day that isn't productive, at a rate of 10
- **THEN** the day is worth 2.50 coins

### Requirement: Pending coins are shown before shipping
The dashboard SHALL show each project's pending coins, the total value of its unpaid days, clearly labelled as not yet paid and with a note that an approved ship pays them out.

#### Scenario: Before the first ship
- **WHEN** a participant has 12 unpaid days worth 180.00 coins on a project they haven't shipped
- **THEN** the dashboard shows 180.00 pending coins for that project and a balance that doesn't include them

### Requirement: Coins are paid only when a ship is approved
Coins SHALL enter a participant's balance only when a ship of that project is approved, and only for the days that ship covers. Nothing else SHALL add to the balance in this change.

#### Scenario: Approval
- **WHEN** a ship covering 12 days worth 180.00 coins is approved
- **THEN** the participant's balance rises by 180.00 and the project's pending coins fall by 180.00

#### Scenario: Rejection
- **WHEN** a ship is rejected
- **THEN** the balance is unchanged and the days it covered are pending again

### Requirement: Paid days are recorded permanently
Each paid day SHALL be recorded once with the hours, rate, multiplier and coins used. A paid record SHALL NOT be changed or deleted by anyone through any interface, and a later rate change, streak reset or Hackatime change SHALL NOT alter it. A day SHALL be paid at most once.

#### Scenario: Rate changes after payout
- **WHEN** the rate changes after a day was paid
- **THEN** that day's record and the participant's balance are unchanged

#### Scenario: Double payout attempt
- **WHEN** two approvals covering the same day are attempted
- **THEN** the day is paid once and the second is refused

### Requirement: The participant sees their balance and history
The dashboard SHALL show the participant's balance, the sum of their paid records, and a history of payouts by ship with the date and the coins paid. Coins SHALL NOT be spendable in this change.

#### Scenario: Balance
- **WHEN** a participant has two approved ships paying 180.00 and 95.50 coins
- **THEN** their balance shows 275.50 and the history lists both payouts

### Requirement: Admins can see a participant's earnings
An admin SHALL be able to see a participant's balance, pending coins per project and every paid record with its hours, rate and multiplier.

#### Scenario: Admin view
- **WHEN** an admin opens a participant's Lite page
- **THEN** they see the balance, pending coins and each paid day's hours, rate, multiplier and coins
