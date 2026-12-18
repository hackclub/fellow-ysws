# Spec Delta

## MODIFIED Requirements

### Requirement: The Lite projects page lists public projects
The Lite projects page at `/projects` SHALL present public projects as a feed that shows one project at a time, most recently approved ship first, each linking to its public page. Hidden projects and projects with no approved ship SHALL NOT be shown. The Lite home page does not list projects.

#### Scenario: Directory
- **WHEN** a visitor opens the Lite projects page
- **THEN** they see the public project with the latest approved ship first, the others after it in that order, and no hidden project

#### Scenario: A project is hidden while it is in the feed
- **WHEN** an owner hides a public project and a visitor then opens the Lite projects page
- **THEN** that project is not in the feed
