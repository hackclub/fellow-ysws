# Proposal

## Why

A prototype today is one-and-done: one per team, shipped by the founder, counted from the founder's Hackatime alone. In FELLOWS FUND™ teams reship their project every week, and every teammate builds it. The platform needs a log of repeated ships, each backed by real time from the whole team (at least 10 hours per teammate per ship), reviewed one at a time and never deletable.

## What Changes

- **BREAKING (prototype model):** a team no longer has one prototype. It has a series of **ships**. Each submitted ship is a permanent snapshot (content, hours, review) that can't be edited after submit or deleted. A team can ship again after a ship is approved or rejected, as often as it likes. There's no weekly limit.
- At most **one draft** and at most **one ship under review** per team at a time. The draft can be prepared while another ship is under review, but it can't be submitted until that review is done.
- The founder still writes the ship (code URL, playable URL, screenshot, description). The Hackatime project moves from the ship to each person: **every member adds their own hours** to the draft from their own Hackatime connection, picking their own project.
- **Hours are tracked per person.** A member's available hours on a project are their logged hours minus what they've already claimed on it: the founder's application snapshot, a partner's own "everyone pays" project snapshot, and their hours in earlier **approved** ships. Ships that need changes or are rejected use up nothing.
- **The founder splits the hours.** For each member, the founder chooses how many of that member's available hours go into this ship, from 0 up to what's available. Unused hours stay available for later ships.
- **Minimum per ship:** the hours put in must total at least 10h × team size. Team size is the number of people on the accepted application (4 people = 40h).
- **Review gains Reject.** An admin can Approve (internal justification, synced), mark Needs changes (note to the team, editable and resubmittable), or Reject (a required message to the team; final for that ship, and the team ships again). Reject never affects the team's acceptance.
- **Airtable:** an approved ship creates one record per member who put in more than 0h. Each record has the ship's content, that person's details and that person's hours, and its justification names any hours already claimed earlier on the same project.
- Teams that have left the program can't start or submit ships. Their history stays visible.
- Every member sees the team's ship history in the portal: each ship's number, status, hours per person, and the review note or rejection message. The admin feed lists ships ("Ship #3"), and each ship has an admin page.
- The Slack outreach hooks follow: every ship review sends the neutral review-update DM to every member who put in hours, plus the founder. "Seen" markers move to the ship. The "approved, no prototype" segment becomes "accepted, no ship in the last 7 days".

## Capabilities

### New Capabilities
<!-- None: this reshapes the existing prototype-shipping capability. -->

### Modified Capabilities
- `prototype-shipping`: one prototype per team becomes a permanent, repeatable series of ships. Hours come from every member, the founder splits them, there's a 10h-per-teammate minimum, Reject is added, and approved ships sync one Airtable record per contributing member.

## Impact

- **Database:** the unreleased `prototypes` / `prototype_reviews` tables (no production rows) are replaced by `ships`, `ship_contributions` (one per member per ship) and `ship_reviews`. New migration. The slack-outreach `note_seen_at` column moves to `ships`.
- **Server:** `src/lib/prototypes/` is rewritten around ships: draft, member contributions, split, submit, review, history. `src/lib/prototypes/hours.ts` becomes per-person "claimed hours" accounting. `src/lib/admin/service.ts` (feed), `src/lib/airtable/sync.ts` and `fields.ts` (one record per contribution), `src/lib/outreach/` (segments, seen markers, review-update recipients).
- **UI:** the portal prototype section becomes a ship draft (founder form plus split, "Add my hours" for every member) and a ship history. The admin feed shows ship rows. The admin ship page has a per-person hours table and a three-way review form.
- **Docs:** `src/content/docs.tsx`, `docs/airtable.md`.
- **Tests:** replace the prototype unit, integration and e2e tests with ship equivalents, and update the outreach segment and seen tests.
- **Coordination:** the `slack-outreach` change (in progress) referenced the single-prototype model. Its prototype pieces are adjusted here.
