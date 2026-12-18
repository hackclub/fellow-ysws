# Spec Delta

## MODIFIED Requirements

### Requirement: Signed-in pages have no navigation bar
Once signed in, no Lite page other than the home page SHALL show the site's navigation bar. The dashboard and the join step SHALL have nothing above them. Every other signed-in page, including projects, the shop, HQ and the review area, SHALL show one way back to the city as part of the page itself: in the shop's own bar in the shop, the garage door in HQ, and a link above the heading elsewhere. A signed-out visitor SHALL see the site's navigation on every page.

#### Scenario: Inside the shop
- **WHEN** a signed-in participant opens the shop
- **THEN** there is no navigation bar, and a "Back to the city" link opens the dashboard

#### Scenario: Inside HQ
- **WHEN** a signed-in participant opens HQ
- **THEN** there is no navigation bar, and the garage door, labelled "back to the city", opens the dashboard

#### Scenario: The city itself
- **WHEN** a signed-in participant opens the dashboard
- **THEN** nothing is shown above the city

#### Scenario: A visitor
- **WHEN** a signed-out visitor opens the projects page
- **THEN** the site's navigation, with "Sign in", is shown
