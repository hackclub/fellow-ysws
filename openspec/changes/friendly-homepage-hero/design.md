# Design

## Context

See proposal.md for the motivation. This change was first planned and partly built for the Fund home page; that was the wrong site. Those edits were undone and the change now covers Fellows Lite only.

- `src/app/lite/page.tsx` is a server component rendered per request (it reads the session), with its words in `src/content/lite-landing.tsx` and its styles in `src/app/lite/lite.css`, scoped under `.lite`.
- Fund and Lite share the `users` table: both sign-ins call the same `upsertUser`, keyed by Hack Club identity. One row is one person, on either site or both.

## Goals / Non-Goals

**Goals:**
- A Lite hero that reads: headline, Slack pill, signup line, then the existing lede and start button.
- A count that is real and cheap.

**Non-Goals:**
- Any change to Fund pages, copy, routes or styles.
- Live updating. The number changes on reload only.
- A video. A placeholder slot was built and then removed: it did not sit well on this page.

## Decisions

### 1. The count is `count(*)` of `users`

"Signed up to either" is exactly what the shared table holds, so no funnel join and no de-duplication is needed. Admins are counted; they are a handful of people.

### 2. Server-rendered, no endpoint, no client code

The page already renders per request, so it runs the count alongside its other reads and prints the number. No cache, no polling, no public endpoint. The first plan had all three; "only update on refresh" removes the need.

### 3. Wording

"join N teenagers who've signed up for fellows". "In the fellows fund" was the first idea, but the number includes Lite-only people and none of it means accepted into the Fund.

### 4. Floor of 0, for now

`SIGNUP_FLOOR` sits next to the copy in `src/content/lite-landing.tsx` and is 0, so the line always shows. Raising it hides the line below that number. The number shown is never altered.

### 5. Slack pill

One link styled as a pill: "Join", three 36px round photos overlapping, a "100k+" bubble, "likeminded teens on slack". Its words, link and photo paths are `slackPill` in `src/content/lite-landing.tsx`. The photos are `public/fellows/fellow-1..3.webp`, the files the Fund home page's photo strip uses; they are read, not changed. They are `alt=""` and hidden from assistive technology, with the count repeated in visually hidden text so the link has a sensible name. "100k+" is a fixed claim written in the copy, not a number the app measures. No star rating: the reference image had one, and there is nothing real to rate.

### 6. Hero order

Headline, Slack pill, signup line, lede, start button.

## Risks / Trade-offs

- [The headline says "start a business" while the Lite FAQ says you don't need one] -> Left as is; the FAQ answer already explains the program teaches the business side. Worth a read-through by the owner.
- [The pill and the signup line both start with "join" and sit one above the other] -> Left for the owner to judge; either can be reworded in the content file.
- [The faces are past fellows shown next to a claim about Slack members] -> Owner's call; the paths are one array.
- [One extra count query per home page view] -> A count over a small table.
