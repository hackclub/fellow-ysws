# Spec Delta

## ADDED Requirements

### Requirement: A ship is packed in stages
The owner SHALL prepare a ship at the packing table in four stages shown one at a time, in this order: the links (code URL and playable URL), the photo (screenshot), the label (description), and the seal. Each stage SHALL show which stage it is of four and let the owner go back without losing what they entered. The owner SHALL NOT move past a stage whose fields are empty or fail the checks the browser can make.

#### Scenario: First ship
- **WHEN** the owner opens the packing table for a project that has never shipped
- **THEN** the links stage is shown as 1 of 4 with both fields empty

#### Scenario: Going back
- **WHEN** the owner on the label stage goes back to the photo stage and forward again
- **THEN** the description they typed is still there

#### Scenario: Empty stage
- **WHEN** the owner tries to leave the links stage with no code URL
- **THEN** they stay on it with a message on that field

### Requirement: A later ship starts with the last one's contents
For a project with an earlier ship, packing SHALL start at the links stage with every stage filled from the previous content, so the owner confirms what is unchanged and edits what isn't.

#### Scenario: Second ship
- **WHEN** the owner starts ship #2 after ship #1 was approved
- **THEN** the links stage shows ship #1's links, the photo stage shows its screenshot and the label stage shows its description

### Requirement: The seal stage shows what the ship covers
The last stage SHALL show the ship number, the days it covers and their dates, the time and the coins it pays if approved, that today isn't included, and that a submitted ship can't be changed or deleted. From it the owner SHALL be able to send the ship for review or keep it as a draft.

#### Scenario: Ready to send
- **WHEN** the owner reaches the seal stage with 3 unpaid complete days
- **THEN** it shows the 3 days with their dates, time and coins, and the permanence warning, with "send" and "keep as a draft"

#### Scenario: Keeping a draft
- **WHEN** the owner keeps the ship as a draft and later reopens the packing table
- **THEN** every stage holds what was saved

### Requirement: Sending is refused at the seal with the reason
When a ship can't be sent, the seal stage SHALL say why and SHALL NOT offer to send: there are no complete days to pay, another ship of the project is under review, or Hackatime isn't connected. Keeping a draft SHALL still be offered.

#### Scenario: Nothing to cover
- **WHEN** the owner reaches the seal stage on the day the project was created
- **THEN** it says there are no complete days to pay yet, and only "keep as a draft" is offered

#### Scenario: Another ship under review
- **WHEN** the owner reaches the seal stage while ship #2 is submitted
- **THEN** it says ship #2 is still with the reviewer, and only "keep as a draft" is offered

### Requirement: A refused save returns to the stage at fault
When the server refuses a save or a send because of a field, the packing table SHALL show the stage that holds that field, with the message on it and everything else the owner entered kept.

#### Scenario: Unsupported code URL
- **WHEN** the owner sends a ship whose code URL isn't on an accepted code host
- **THEN** the links stage is shown with the error on the code URL, and the description is unchanged

### Requirement: The reviewer's note stays in view while repacking
When a ship needs changes, the packing table SHALL show the reviewer's note on every stage until the ship is sent again.

#### Scenario: Needs changes
- **WHEN** the owner opens the packing table after the reviewer asked for changes to ship #2
- **THEN** the note is shown on the links stage and on each stage after it

### Requirement: Sending shows the ship leaving
After a ship is sent, HQ SHALL show the room with the box gone from the table and a message that the ship is with the reviewer. For a participant who doesn't ask for reduced motion, the box SHALL be shown leaving through the garage door once.

#### Scenario: Sent
- **WHEN** the owner sends ship #3
- **THEN** the panel closes, the box leaves through the garage door, and a message says ship #3 is with the reviewer

#### Scenario: Reduced motion
- **WHEN** a participant who asks for reduced motion sends a ship
- **THEN** the message is shown and nothing moves
