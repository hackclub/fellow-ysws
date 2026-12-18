# Design

## Context

See `proposal.md` for why. What shapes the approach:

- `/projects` (`src/app/lite/projects/page.tsx`) and `/p/<slug>` (`src/app/lite/p/[slug]/page.tsx`) are public server pages that read from `src/lib/lite/public.ts`. The owner's pages (`/projects/new`, `/projects/<id>`) live in the same `projects/` folder and must stay as they are.
- `publicProjects()` reads every unhidden project and every approved ship, decrypts all of it, and looks up each owner's name one at a time. Project names and descriptions are encrypted with a per-row binding, so the database can't sort or match on them.
- The Lite shell (`LiteShell`) wraps every Lite page in `LiteHeader`, the transition cover and the site footer. `LiteHeader` is a client component that decides by path what to draw, and already draws nothing for the shop, which has its own bar (`ShopBar`) with a text wordmark, a GET search form and the way back to the city. That is the precedent this change follows.
- All Lite styles live in `src/app/lite/lite.css`, scoped under `.lite`. `:has()` is already used there.
- Lite server actions go through `liteActionUser()` and return an "expired" message when the session is gone. Participants are rows in `lite_participants`, keyed by user id.
- `lite-hq-garage` is being worked on in parallel and changes HQ and the same navigation requirement this change modifies. It doesn't touch the public project pages.

## Goals / Non-Goals

**Goals:**

- The public project pages read as a different website from the rest of Lite, using only our own markup and CSS.
- The feed, search and likes cost a bounded amount of work per request however many projects exist.
- Every rule about likes is enforced where a forged request can't get round it.
- Everything works without scripting and is usable by keyboard; scripting only makes it smoother.

**Non-Goals:**

- Pages or search for people. A maker is still shown by first name only.
- Comments, messages, friends, pokes or notifications.
- Any ranking by likes, or any link between likes and coins.
- Restyling the owner's project pages, HQ, the shop or the city.
- A reusable "building skin" abstraction. The shop and this frame stay two separate, plain pieces until a third building needs one.
- A dark version of the frame. It is always light, as the thing it imitates was.

## Decisions

### 1. A route group gives the two public pages one layout

Both public pages move into a route group, `src/app/lite/(facebook)/`, as `projects/page.tsx` and `p/[slug]/page.tsx`, with a `layout.tsx` that draws the frame (`FacebookFrame`) around them. Route groups don't appear in the URL, so `/projects` and `/p/<slug>` keep their addresses and the proxy's host rewrite is unaffected. `src/app/lite/projects/new` and `src/app/lite/projects/[id]` stay where they are, outside the group, and so outside the frame.

The layout reads the current user (if any) and whether they are a participant, only to choose the menu. It guards nothing: these pages are public. Each page still calls `requireLite()` itself, as every Lite page does.

*Alternative considered:* draw the frame inside each page. Rejected: the frame would be rebuilt on every move between feed and profile, and two pages would have to agree on it by hand.

### 2. The frame replaces the site header and, on the feed, the site footer

`LiteHeader` returns nothing when the path is exactly `/projects` or starts with `/p/`, for signed-in and signed-out visitors alike. `/projects/new` and `/projects/<id>` don't match and keep the "Back to the city" link.

The feed needs the frame to fill the screen so that only the content column scrolls. On the feed page the site footer is hidden with a `:has()` rule keyed on the feed's container, and the frame's own last row carries the same links the footer's first column has (`liteFooterLinks`). The profile and search pages scroll as ordinary documents and keep the site footer below the frame.

*Alternative considered:* snap the whole document and keep header and side column sticky. Rejected: document-level scroll snapping fights the footer and the browser's own scroll restoration, and is hard to scope to one page.

### 3. The look is our own CSS, in one scoped block

A stylesheet of its own, `src/app/lite/(facebook)/facebook.css`, imported by the group's layout, with every rule under `.lite .fb` apart from the few that put the rest of the page out of the frame's way (the body's top bar, the background orbs, the site footer on the feed). It is a separate file and not a block in `lite.css` because `lite-hq-garage` is appending to `lite.css` at the same time. Fixed palette as custom properties on `.fb` (header blue `#3b5998`, title-bar blue `#5872a7`, rule `#d8dfea`, page white, ink `#1c1c1c`), a system font stack (`Tahoma, Verdana, "Segoe UI", sans-serif`), base size 0.8125rem (13px) and nothing under 0.75rem (12px), in rem so the reader's own text size is respected. The original's title-bar blue `#6d84b4` gives white text only 3.7:1, so the bars use `#5872a7` (4.8:1). The site's headings are capitals; inside the frame they are reset to read as written. No image, font or script is loaded for the look. The wordmark is text in brackets with an accessible name that says what the page is, as `ShopBar` does for its mark.

The `facebook` place's `cover` in `src/lib/lite/city/places.ts` changes to `#3b5998` so the iris on the way in is the colour of the header it opens onto. The building's own colour in the city is left alone.

### 4. Layout of the frame

```
+------------------------------------------------------------------+
| [ wordmark ]                 home   my projects   city / sign in |
+--------------+---------------------------------------------------+
| quick search | title bar: "Projects"                  3 of 27    |
| [_______][go]+---------------------------------------------------+
| . . . . . .  |                                                   |
| menu links   |   content column: feed | search list | profile    |
| . . . . . .  |                                                   |
+--------------+---------------------------------------------------+
| footer links (feed page only; elsewhere the site footer follows) |
+------------------------------------------------------------------+
```

Under 720px the side column goes: quick search moves under the header and the menu's links join the header row, which wraps.

### 5. The feed is a scroll-snap list, paged by link

The feed is a `<ul>` whose items are each the full height of the content column, in a container with `scroll-snap-type: y mandatory`. Long descriptions are cut to an excerpt and clamped so an item can never be taller than the column, which is what makes `mandatory` safe.

Paging is by cursor, and the cursor is a real link. The page reads `?after=<cursor>` and renders the projects that follow it. After the last rendered item there is a link, "older projects", to the next cursor. A small client component (`FeedPager`) watches that link with an intersection observer, fetches the next part through a server action (`loadFeedAction` in `src/app/lite/(facebook)/actions.ts`, beside the like actions and away from `src/app/lite/actions.ts`, which `lite-hq-garage` is editing) that returns plain data for the same item component, and appends it. The shape sent to the browser (`FeedItem` in `src/lib/lite/feed.ts`) is already worded on the server, dates included, so the first part and later parts are made from the same thing. Without scripting the link simply works.

The cursor is the pair (latest approved ship's decision time in whole milliseconds, project slug), both already visible facts about a public project; it is encoded as `<epoch ms>.<slug>` and parsed strictly, with anything malformed treated as no cursor. Paging by "older than this pair" and not by offset is what keeps projects from repeating or being skipped when a new ship is approved mid-browse.

Page size is 6. The position ("3 of 27") comes from one count of public projects, taken with the first part and not refreshed while browsing.

Previous and next are links in each item's title bar. They are anchors to the neighbouring item (`#p-<slug>`), so they work with scripting off; with scripting they scroll the neighbour into place. On the last loaded item "next" is the "older projects" link. A key handler does the same for arrow keys, J and K, ignoring events whose target is a form field. A step taken while a move is still under way starts from where that move is headed, so three quick presses move three projects. Scrolling is smooth unless `prefers-reduced-motion` is set.

*Alternative considered:* a route handler returning HTML fragments. Rejected: the codebase uses server actions throughout Lite, and there is no other fragment endpoint.

### 6. Paging moves into SQL; decryption happens only for the page

A new `publicProjectsPage(after, limit)` in `public.ts` asks the database for unhidden projects joined to their latest approved ship's `decided_at`, ordered by that time (cut to the millisecond, so it compares exactly with a cursor) then slug, both descending, filtered to those before the cursor, limited to `limit + 1` (the extra row says whether there is more). Only those rows go through the existing `build()`, which decrypts and attaches ships. The per-owner name lookup stays, now bounded by the page size.

The same query, unlimited, gives the total and the position of the part's first item, which is what "3 of 27" is read from. `publicProjects()` (read everything) is removed; `publicProject(slug)` is unchanged apart from carrying likes.

No new index: `lite_ships_number` already covers lookups by project, and the set of approved ships is small. If the plan shows a sequential scan hurting, the fix is a partial index on `(project_id, decided_at)` where `status = 'approved'`, which can be added later without touching behaviour.

### 7. Search decrypts names only, in memory

`searchPublicProjects(query)`:

1. Trim, cut to 80 characters (the same limit as a project name), lower-case. Empty means "show the feed".
2. Read id and `name_enc` for every public project, newest first (same join as decision 6, no limit).
3. Decrypt each name and keep those whose lower-cased name contains the query.
4. Run `build()` on the first 50; any beyond that only say "there were more".

The page is the same route: `/projects?q=...` renders the list, `/projects` renders the feed, mirroring `/shop?q=`. The form is a plain GET form with `role="search"`.

*Alternatives considered:* a plain lower-cased copy of the name in its own column, so the database could match it. Rejected: it would hold the names of hidden and not-yet-approved projects in the clear, which the encryption exists to prevent. A keyed index of name fragments. Rejected as far more machinery than a list of at most a few thousand short strings needs. Decrypting names is cheap; this is revisited if public projects pass roughly 5,000.

### 8. One table for likes, and the rules live in the write

```
lite_project_likes
  project_id  uuid  not null  -> lite_projects.id       on delete cascade
  user_id     uuid  not null  -> lite_participants.user_id  on delete cascade
  created_at  timestamptz not null default now()
  primary key (project_id, user_id)
  index (user_id)
```

- **Participants only:** `user_id` references `lite_participants`, not `users`, so the database refuses a like from someone who hasn't joined, and a participant's likes go when their row goes.
- **One per person:** the primary key.
- **Not your own, and only public:** liking is a single `INSERT ... SELECT` from `lite_projects` by slug that selects a row only when the project is unhidden, has an approved ship, and its owner is not the liker, with `ON CONFLICT DO NOTHING`. There is no read-then-write gap, so no lock is needed.
- **Taking it back:** a `DELETE` by project slug and user. Repeating either is harmless.

No stored counter. Counts for a page of projects come from one grouped query over the page's project ids, which also returns whether the viewer's own id is among them. The list of likers is never selected.

The actions take the project's slug, the only identifier the public pages already expose. A like for a slug that is hidden, unapproved, the liker's own or unknown inserts nothing and reports the same "not found" outcome, so the action can't be used to learn whether a hidden project exists.

Likes are not removed when a project is hidden; the reads only ever run for public projects, so they simply aren't shown until it is public again.

*Alternatives considered:* a counter column on `lite_projects` kept in step by the action (drifts, and needs a lock on every like); a check constraint for "not your own" (a check can't see another table); a trigger (the schema uses constraints and none elsewhere).

### 9. What the public shape carries about likes

`PublicProject` gains `likes: number`, `likedByViewer: boolean` and `ownedByViewer: boolean`. The last two are computed on the server for the current viewer; no user id is ever sent to the browser. The like control then has four states, chosen on the server:

| Viewer | Shown beside the count |
|---|---|
| Signed out | "sign in to like", linking to `/auth/start?next=/p/<slug>` |
| Signed in, not joined | "join to like", linking to `/join?next=/p/<slug>` |
| Participant, own project | nothing |
| Participant, someone else's | Like / Unlike button |

Because the pages now differ per viewer and already call `connection()` or read the session, nothing here is cached across visitors.

### 10. The like button is a form first

`LikeButton` is a `<form>` posting to `likeAction` or `unlikeAction` with the slug and a `next` field: the page the button is on, checked with `safeNext` like every other return path. Without scripting the action redirects there: `/p/<slug>` from the profile, or the feed page it was loaded as with the project's anchor (`/projects#p-<slug>`, or `/projects?after=<cursor>#p-<slug>`) from the feed, so the participant lands on the project they acted on. A like that is refused goes to `/projects`; an ended session goes to sign-in and comes back. With scripting the form's submit is handled in place by `setLikeAction` with `useOptimistic`: the count and label change at once, and fall back with an "expired, sign in again" message if the action reports no session, or silently if it reports not found.

### 11. The profile is the existing data in three boxes

The public page's content does not change: `publicProject(slug)` already returns everything the profile shows. First release date is the oldest ship's approval date; latest is the newest. The existing test hooks (`public-owner`, `public-ship`) move with the elements they mark, and the feed's list keeps `lite-directory`, so the current end-to-end checks keep their meaning.

The stale "← All projects" link to `/` on the public page goes; the frame's "home" does that job and points at `/projects`.

## Risks / Trade-offs

- **Extra accounts can inflate a count.** Joining Lite needs no application, so someone can make accounts to like their own project. → Likes pay nothing and order nothing, so the harm is a wrong number. If likes ever feed into anything, this is the first thing to revisit; it is written into the likes spec that they don't.
- **Search cost grows with the number of public projects.** Every search decrypts every public name. → Bounded query length and result count now; a stated threshold (about 5,000 projects) at which to replace it.
- **A fixed-height frame can trap content on short screens.** A very short window could clip an item. → Items clamp their text; below a minimum height (about 520px) the feed falls back to ordinary scrolling with `scroll-snap-type: y proximity` and natural item heights.
- **Hiding the site footer on the feed removes its links from that page.** → The frame's last row repeats the footer's first-column links; profile and search keep the real footer.
- **The look imitates a real product.** → Our own markup and CSS only, a text wordmark, no copied artwork, and it sits inside a site that is plainly Hack Club's. The building was already signed this way in the city.
- **Two changes touch the same requirement.** `lite-hq-garage` also rewrites "Signed-in pages have no navigation bar". → This change's delta is written on top of that change's text; the proposal states the archive order. If `lite-hq-garage` changes that requirement again before archiving, this delta is rebased onto it.
- **Per-viewer pages can't be shared from a cache.** → They already weren't: the list page opts out of prerendering today.

## Migration Plan

1. Ship the migration (`drizzle/0018_lite_project_likes.sql`). It only adds a table and can go out ahead of the code.
2. Ship the code. No flag: the pages are public and the change is to their look and to one new optional action.
3. Rollback is reverting the code. The table can stay; nothing else reads it. Dropping it loses only likes.

## Open Questions

- The exact wording on the wordmark and the menu ("home", "my projects") is copy that can be settled while building, alongside the rest of the frame's words.
