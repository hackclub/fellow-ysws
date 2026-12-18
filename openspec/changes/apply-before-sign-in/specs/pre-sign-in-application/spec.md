# Spec Delta

## Purpose

Lets a person who is new to Hack Club fill in the video-only Fellows Fund application before they sign in, keeps their answers across the sign-in round trip, and decides what happens on return from the server's own newcomer check.

## ADDED Requirements

### Requirement: Signed-out visitors are asked whether they are new
The apply page SHALL show a signed-out visitor the question "are you new to Hack Club?" instead of sending them to sign-in. A signed-in visitor SHALL never see the question.

#### Scenario: Signed-out visitor opens the apply page
- **WHEN** a visitor with no session opens the apply page
- **THEN** the page shows the question with a yes and a no answer
- **AND** the visitor is not redirected to sign-in

#### Scenario: Signed-in visitor opens the apply page
- **WHEN** a signed-in applicant opens the apply page
- **THEN** the page shows the application as it does today, with no question

#### Scenario: Applications are closed
- **WHEN** a signed-out visitor opens the apply page after the application deadline
- **THEN** the page says applications are closed and shows neither the question nor a form

### Requirement: Answering no leads to the regular application
A visitor who answers that they are not new SHALL be sent to Hack Club sign-in and, once signed in, to the regular application.

#### Scenario: Visitor says they are not new
- **WHEN** a signed-out visitor answers no
- **THEN** they are sent to Hack Club sign-in
- **AND** after signing in they land on the regular application with nothing prefilled

### Requirement: Answering yes opens the video-only form without sign-in
A visitor who answers that they are new SHALL get the video-only application without signing in. It SHALL ask only for the YouTube link, how they heard about the program, and the acknowledgement of what the video contains.

#### Scenario: Visitor says they are new
- **WHEN** a signed-out visitor answers yes
- **THEN** the page shows the video link, the heard-from field and the video acknowledgement
- **AND** it shows no project step, no aid reason, no aid acknowledgements and no team step

#### Scenario: Form is incomplete
- **WHEN** the video link, the heard-from answer or the acknowledgement is missing
- **THEN** the continue button is disabled and the page lists what is still missing

#### Scenario: Visitor changes their answer
- **WHEN** a visitor on the video-only form chooses to go back to the question
- **THEN** the question is shown again and what they typed is still kept

### Requirement: Answers are kept in the browser
Answers given before sign-in SHALL be kept in the visitor's browser as they are entered and SHALL NOT be sent to the server until the visitor is signed in and the application is submitted.

#### Scenario: Reload before continuing
- **WHEN** a visitor who answered yes and typed a video link reloads the page
- **THEN** the video-only form is shown again with the link still filled in

#### Scenario: Answers survive sign-in
- **WHEN** a visitor presses continue, signs in with Hack Club and returns
- **THEN** every answer they gave is available to the application

#### Scenario: Browser cannot keep answers
- **WHEN** the browser refuses to store the answers
- **THEN** the visitor is told to sign in first and is offered the sign-in link

### Requirement: Continuing sends the visitor to Hack Club sign-in
Pressing continue on a complete video-only form SHALL send the visitor to Hack Club sign-in and bring them back to the apply page afterwards.

#### Scenario: Continue on a complete form
- **WHEN** a visitor presses continue with every field complete
- **THEN** they are sent to Hack Club sign-in
- **AND** after signing in they are returned to the apply page

### Requirement: A confirmed newcomer's application is submitted on return
When a visitor returns from the sign-in they started with continue and the newcomer check says they are new, the system SHALL submit their saved answers as their application without asking them to press submit again.

#### Scenario: Confirmed new
- **WHEN** a visitor returns from that sign-in and is confirmed new to Hack Club
- **THEN** their application is submitted with the fee waived
- **AND** they land on the submitted confirmation
- **AND** the saved answers are removed from the browser

#### Scenario: Submission is refused
- **WHEN** the automatic submission is refused, for example because the video link is not valid
- **THEN** the application form is shown with their answers filled in and the reason for the refusal
- **AND** the saved answers are not removed

### Requirement: Someone who is not new is asked for a project
When a visitor who said they were new returns from sign-in and the newcomer check says they are not new, the system SHALL show the full application with the project path selected, their saved answers filled in, and a notice explaining why. It SHALL NOT submit anything for them.

#### Scenario: Known, with a program name
- **WHEN** the check finds they shipped to a program named "Summer of Making"
- **THEN** the notice reads "it seems that you aren't new to Hack Club since you shipped to Summer of Making. please submit a project alongside your application."
- **AND** the video link and heard-from answer are filled in on the full form

#### Scenario: Known, with no program name
- **WHEN** the check found them but no program name is available
- **THEN** the notice reads "it seems that you aren't new to Hack Club. please submit a project alongside your application."

#### Scenario: Nothing is submitted
- **WHEN** a visitor who is not new returns from sign-in
- **THEN** no application exists for them until they submit the full form themselves

### Requirement: An unconfirmed check never blocks or submits
When the newcomer check could not be made, the system SHALL show the full application with the saved answers filled in and a notice that it could not confirm they are new. It SHALL NOT submit anything for them and SHALL try the check again on the next load.

#### Scenario: Check unavailable on return
- **WHEN** a visitor who said they were new returns from sign-in and the check could not be made
- **THEN** the full application is shown with their answers filled in
- **AND** a notice says we couldn't confirm they're new and that reloading tries again

#### Scenario: Check succeeds on reload
- **WHEN** that visitor reloads and the check now confirms they are new
- **THEN** the fee-waived form is shown with their answers filled in, ready for them to submit

### Requirement: Automatic submission happens only on the return it was asked for
The system SHALL submit saved answers automatically only on the return from the sign-in started by pressing continue, at most once, and only within 24 hours of that press. On any other visit saved answers SHALL only fill in the form.

#### Scenario: Later visit with saved answers
- **WHEN** a signed-in applicant opens the apply page directly and saved answers are in the browser
- **THEN** the form is filled in with them and nothing is submitted

#### Scenario: Stale continue
- **WHEN** a visitor returns from sign-in more than 24 hours after pressing continue
- **THEN** the form is filled in with their answers and nothing is submitted

### Requirement: Saved answers are dropped when the account cannot apply
When the account a visitor signs into cannot submit an application, the system SHALL remove the saved answers and show what that account sees today.

#### Scenario: Account already has an application
- **WHEN** a visitor signs into an account that already has an application under review
- **THEN** they are shown their existing submission
- **AND** the saved answers are removed from the browser

### Requirement: The newcomer check keeps the program a known person shipped to
When the newcomer check finds a past Hack Club record for a person and the record names a program, the system SHALL keep that program name with the person's result. A result recorded before this requirement, or a record with no program name, SHALL have none.

#### Scenario: Record names a program
- **WHEN** the check finds a record whose program is "Summer of Making"
- **THEN** the person's result is "not new" with the program "Summer of Making"

#### Scenario: Program field is not configured
- **WHEN** the deployment does not say which field holds the program
- **THEN** the person's result is "not new" with no program, and the check otherwise behaves as before

### Requirement: Starting the form before sign-in counts in the funnel
The first interaction with the video-only form before sign-in SHALL be recorded as "form started" for the anonymous visitor, and SHALL count once for that person after they sign in.

#### Scenario: Signed-out visitor starts typing
- **WHEN** a signed-out visitor first types in the video-only form
- **THEN** one "form started" event is recorded for their anonymous visitor

#### Scenario: Same person after sign-in
- **WHEN** that visitor signs in and their saved answers are restored into the application
- **THEN** the funnel still counts one "form started" for them
