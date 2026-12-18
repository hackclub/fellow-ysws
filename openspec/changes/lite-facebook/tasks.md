# Tasks

## 1. Likes: table and rules

- [x] 1.1 Add `liteProjectLikes` to `src/db/schema.ts` as in design decision 8 (project and participant foreign keys with cascade, composite primary key, index on `user_id`), generate `drizzle/0018_lite_project_likes.sql` with `npm run db:generate`, and verify `npm run db:migrate` applies it to a local database and the SQL only creates the table and its index
- [x] 1.2 Create `src/lib/lite/likes.ts` with `likeProject(userId, slug)`, `unlikeProject(userId, slug)` (each one statement, returning whether the project was a likeable public one) and `likesFor(projectIds, viewerId)` returning count and "mine" per project without selecting other likers; verify with `npm run typecheck`
- [x] 1.3 Add integration tests in `src/lib/lite/likes.int.test.ts` covering every scenario in `specs/lite-project-likes/spec.md` that the data layer decides: like, like twice, unlike, unlike twice, not a participant, own project, hidden project, no approved ship, unknown slug gives the same outcome as hidden, likes kept across hide and show, likes removed when the participant row or the project is deleted; verify `npm run test:int` passes
- [x] 1.4 Add `likeAction`, `unlikeAction` (plain form posts, redirecting as in design decision 10) and `setLikeAction` (the in-place path, returning ok, expired or gone) to `src/app/lite/(facebook)/actions.ts` using `liteActionUser()`; verify with `npm run typecheck` and `npm run lint`

## 2. Public reads: paging, search and likes on the public shape

- [x] 2.1 Add `publicProjectsPage(after, limit, viewerId)` to `src/lib/lite/public.ts` (design decision 6): cursor encode and strict parse, SQL ordering by latest approved ship then id, `limit + 1` to detect more, the total count of public projects and the position of the first returned item; verify with `npm run typecheck`
- [x] 2.2 Add `searchPublicProjects(query, viewerId)` (design decision 7): trim, cut to 80 characters, case-insensitive match on decrypted names only, newest first, at most 50 with a "more" flag; verify with `npm run typecheck`
- [x] 2.3 Extend `PublicProject` with `likes`, `likedByViewer` and `ownedByViewer`, filled from `likesFor` for the page, search and single-project reads, and remove `publicProjects()` once nothing calls it; verify `grep -rn "publicProjects(" src` finds no caller
- [x] 2.4 Add integration tests in `src/lib/lite/public.int.test.ts` for: order by latest approved ship; a second page continuing with no repeat or gap, including when a ship is approved between the two reads; a malformed cursor behaving as none; hidden and unapproved projects absent from pages and search; search matching part of a name in any case, not matching description or maker's name, the 80-character cut and the 50-result cap; like counts and viewer flags on each read; verify `npm run test:int` passes

## 3. The frame

- [x] 3.1 Create the route group `src/app/lite/(facebook)/` with a `layout.tsx` that draws `FacebookFrame`, and move `projects/page.tsx` and `p/[slug]/page.tsx` into it unchanged; verify `/projects`, `/p/<slug>`, `/projects/new` and `/projects/<id>` all still open on the Lite host in `npm run dev` and that only the first two are inside the frame
- [x] 3.2 Build `src/components/lite/facebook/FacebookFrame.tsx`: header with text wordmark and links, side column with the quick search GET form (`role="search"`, labelled input, `/projects?q=`) and the menu chosen from the viewer (visitor, signed in, participant) per `specs/lite-project-feed/spec.md`, and the footer-links row; verify by opening `/projects` signed out, signed in without joining, and as a participant and checking the links each sees
- [x] 3.3 Add `src/app/lite/(facebook)/facebook.css` (design decisions 3 and 4): palette as custom properties, system font stack, 13px base and 12px floor, title-bar boxes, dashed side-column boxes, and the under-720px layout; verify every rule is under `.lite .fb` apart from those that move the page's own chrome aside, no text computes under 12px, and the title-bar and link colours meet 4.5:1 (darken `#6d84b4` if white on it falls short)
- [x] 3.4 Make `LiteHeader` draw nothing when the path is exactly `/projects` or starts with `/p/`, for signed-in and signed-out visitors, and add component test cases beside the existing Lite component tests for `/projects`, `/p/abc`, `/projects/new` and `/projects/<uuid>`; verify `npm run test:unit` passes
- [x] 3.5 Change the `facebook` place's `cover` in `src/lib/lite/city/places.ts` to `#3b5998`; verify by entering the building from the city in `npm run dev` and seeing the cover match the frame's header, and that `npm run test:unit` still passes for the city layout tests

## 4. The feed

- [x] 4.1 Rebuild `(facebook)/projects/page.tsx`: keep `requireLite()` and `await connection()`, read `?q` and `?after`, render the search list when `q` has text and the feed otherwise, keep an `<h1>` containing "Projects" and the `lite-directory` hook on the feed's list, and keep the "nothing has been released yet" message inside the frame; verify by loading `/projects`, `/projects?after=<cursor>` and `/projects?q=x` against a seeded database
- [ ] 4.2 Build the feed item component (title bar with position and previous/next, picture box with an empty state, name, maker's first name, releases, latest release date, clamped excerpt, like row, link to the profile) and the scroll-snap container, with the site footer hidden on the feed by a `:has()` rule and the short-window fallback from the design's risks; verify each item fills the column and scrolling rests on whole items in Chrome, Firefox and Safari
- [x] 4.3 Build `FeedPager` (client): the "older projects" link as the no-script path, an intersection observer that loads the next part through a server action and appends it, an end-of-feed message, and previous/next plus arrow, J and K handling that ignores form fields and respects reduced motion; verify with scripting off that the link pages through every seeded project, and with scripting on that they load on approach with none repeated
- [x] 4.4 Build the search results list and its two empty states (no match, repeating the query and linking to the feed; over 50, noting only the first 50 are shown); verify against the scenarios in `specs/lite-project-feed/spec.md` under "Projects can be searched by name" and "Search is bounded"
- [x] 4.5 Add `e2e/lite-facebook.spec.ts` covering the feed scenarios: frame shown to a visitor with "Sign in" and no site navigation; one project per screen and position text; next control and J key move on, J typed in quick search doesn't; older projects load at the end and via the link with scripting off; search by part of a name, by a maker's name (no result) and for a hidden project (no result); no sideways overflow at 390px; verify `npm run test:e2e -- lite-facebook` passes

## 5. The profile and the like button

- [x] 5.1 Rebuild `(facebook)/p/[slug]/page.tsx` as Picture, Information and Wall boxes from the existing `publicProject(slug)` data (design decision 11), keeping `generateMetadata`, the `public-owner` and `public-ship` hooks and the 404 for hidden or unapproved projects, and dropping the old "All projects" link; verify a project with two approved ships shows "2 releases" and ship 2 above ship 1
- [x] 5.2 Build `src/components/lite/facebook/LikeButton.tsx`: the four viewer states from design decision 9, a form that works as a plain post, and in-place updating with `useOptimistic` that falls back on an expired or not-found result; wording for a count of one; use it in the feed item, the search list (count only) and the profile; verify by liking and unliking with scripting on and off
- [x] 5.3 Extend `e2e/lite-facebook.spec.ts` with: a participant likes and unlikes another's project from the feed and the count changes in place without the feed moving; the same from the profile with scripting off; a visitor sees the count and a sign-in link that returns to the project; the owner sees the count and no button; no liker's name appears anywhere for the owner or anyone else; the profile shows none of the private details listed in the spec; verify `npm run test:e2e -- lite-facebook` passes

## 6. Existing tests, seed and docs

- [ ] 6.1 Update `e2e/lite.spec.ts` (the public directory and hiding checks) and `e2e/lite-shop.spec.ts` (the `/projects` heading check after entering the facebook building, and the "no navigation bar" loop, where `/projects` now has the frame's link back to the city while `/projects/new` keeps the link above the heading) to match the new specs without weakening what they check; verify `npm run test:e2e -- lite.spec lite-shop` passes
- [x] 6.2 Give seeded projects likes in `scripts/seed-lite.ts` (spread unevenly, none on an owner's own project, removed again by `--remove`); verify `npm run db:seed` then `/projects` shows varied counts and `npm run db:seed -- --remove` leaves no seeded likes
- [x] 6.3 Update the Fellows Lite section of `README.md`: what the facebook building opens, the frame, search by project name, likes and their rules, the `lite_project_likes` table, and the corrected sentence about where "Back to the city" lives; verify every path and command named in the new text exists
- [ ] 6.4 Run `npm run lint`, `npm run typecheck`, `npm run test` and `npm run test:e2e`, and `openspec validate lite-facebook --strict`; verify all pass

## Workflow follow-up

- Archive `fellows-lite`, `lite-city-shop`, `lite-onboarding` and `lite-hq-garage`, in that order, before archiving this change, so its two MODIFIED deltas apply to the requirement text they were written against.
- If `lite-hq-garage` changes "Signed-in pages have no navigation bar" again before it is archived, update `specs/lite-city-dashboard/spec.md` here to match.
