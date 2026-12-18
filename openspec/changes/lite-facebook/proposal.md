# Proposal

## Why

The `facebook` building in the Fellows Lite city opens `/projects`, which is a heading and a card grid in the same style as every other page. Nothing about it feels like walking into a different place, so the city's promise (each building is somewhere) stops at the door. The shop already has its own bar and its own look; the projects side has neither, can't be searched, and gives a visitor nothing to do but read.

## What Changes

- The public project pages (`/projects` and `/p/<slug>`) get their own frame in the look of a 2005 social network: a blue header with a text wordmark and links, a left column with a quick search box and a short menu, and boxed content with blue title bars. The look is built from our own markup and CSS; no artwork or logo image from the real site is used.
- `/projects` stops being a side-by-side grid and becomes a feed that shows one project at a time. Scrolling snaps from one project to the next, newest approved ship first, and more projects load as the visitor gets near the end. Previous and next controls and the arrow, J and K keys do the same without scrolling.
- Projects can be searched by name from the quick search box. Results are a plain list in the same frame, each linking to the project's page. Only the project's name is matched: there is no search by person and no page per person.
- The public project page is laid out as a profile: a Picture box (latest screenshot), an Information box (name, maker's first name, first and latest release dates, number of releases, description) and a Wall (approved ships with their journal entries). It shows exactly what it shows today, plus the like count.
- A signed-in participant can like a project and take the like back. One like per person per project, not on their own project, and only on public projects. Everyone sees the count; nobody sees who liked what. Likes pay nothing and never change the order of the feed.
- On these pages the frame replaces the site's navigation for everyone, signed in or not, and carries the way back to the city for a signed-in participant. The owner's own pages (`/projects/new`, `/projects/<id>`) are not part of this and keep their current look.
- The colour the screen fills with on the way into the building changes to the frame's header blue.

## Capabilities

### New Capabilities

- `lite-project-feed`: the frame around the public project pages, the one-at-a-time feed with its paging and controls, search by project name, and the profile layout of a public project page.
- `lite-project-likes`: liking and unliking a public project, who may do it, and what is shown about likes.

### Modified Capabilities

- `lite-projects`: "The Lite projects page lists public projects" changes from a list to the feed, keeping the same order and the same rule about what is listed.
- `lite-city-dashboard`: "Signed-in pages have no navigation bar" changes so the public project pages carry the way back to the city in their own frame (as the shop does in its bar), and so a signed-out visitor sees that frame, not the site's navigation, on those pages.

Neither modified capability is under `openspec/specs/` yet. `lite-projects` comes from `fellows-lite`; `lite-city-dashboard` comes from `lite-city-shop` and its navigation requirement was last rewritten by `lite-hq-garage` (after `lite-onboarding`). Archive those changes, in that order, before this one so the deltas here apply to the text they were written against.

## Impact

- **Pages:** `src/app/lite/projects/page.tsx` and `src/app/lite/p/[slug]/page.tsx` are rebuilt and move under a shared layout that draws the frame. `src/app/lite/projects/new` and `src/app/lite/projects/[id]` are untouched.
- **Components:** new frame, feed and like-button components under `src/components/lite/`; `LiteHeader` stops drawing anything on the public project pages.
- **Data:** one new table, `lite_project_likes`, added by one migration with no backfill. `src/lib/lite/public.ts` gains a paged read and a name search; a new `src/lib/lite/likes.ts` holds the like rules.
- **Actions:** two new server actions (like, unlike) in `src/app/lite/actions.ts`.
- **Styles:** a new block in `src/app/lite/lite.css`, scoped to the frame.
- **City:** the `facebook` place's cover colour in `src/lib/lite/city/places.ts`.
- **Tests:** `e2e/lite.spec.ts` and `e2e/lite-shop.spec.ts` have assertions about the list, the heading and the "Back to the city" link on `/projects` that change with this; new integration tests for likes, paging and search.
- **Seed and docs:** `scripts/seed-lite.ts` gains likes so the pages can be looked at with numbers on them; the Fellows Lite section of `README.md` describes the frame, search and likes.
- **No new dependencies, no new environment variables, nothing in Fellows Fund changes.**
