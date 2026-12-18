# Spec Delta

## MODIFIED Requirements

### Requirement: Signed-in pages have no navigation bar
Once signed in, no Lite page other than the home page SHALL show the site's navigation bar. The dashboard and the join step SHALL have nothing above them. Every other signed-in page, including projects, the shop, HQ and the review area, SHALL show one way back to the city as part of the page itself: in the shop's own bar in the shop, in the frame around the public project pages, the garage door in HQ, and a link above the heading elsewhere. A signed-out visitor SHALL see the site's navigation on every page except the public project pages, where the frame around them, with a link to sign in, stands in its place.

#### Scenario: Inside the shop
- **WHEN** a signed-in participant opens the shop
- **THEN** there is no navigation bar, and a "Back to the city" link opens the dashboard

#### Scenario: Inside HQ
- **WHEN** a signed-in participant opens HQ
- **THEN** there is no navigation bar, and the garage door, labelled "back to the city", opens the dashboard

#### Scenario: The city itself
- **WHEN** a signed-in participant opens the dashboard
- **THEN** nothing is shown above the city

#### Scenario: Inside the public projects
- **WHEN** a signed-in participant opens the projects page or a public project page
- **THEN** there is no navigation bar and no separate link above the page, and the frame's own link back to the city opens the dashboard

#### Scenario: A participant's own project page
- **WHEN** a signed-in participant opens the page where they log and ship their own project
- **THEN** there is no navigation bar, and a "Back to the city" link above the heading opens the dashboard

#### Scenario: A visitor
- **WHEN** a signed-out visitor opens the projects page
- **THEN** the site's navigation is not shown, and the frame around the page offers "Sign in"

#### Scenario: A visitor elsewhere
- **WHEN** a signed-out visitor opens the Lite home page
- **THEN** the site's navigation, with "Sign in", is shown
