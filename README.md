# Hack Club Fellows Fund™

The application site for Fellows Fund™: a landing page, the application form, an applicant status page, and an admin area for reviewing applications and watching the funnel.

The Fund and Fellows Lite home pages are the same sections with different words. The sections are in `src/components/landing/sections.tsx`; the words are in `src/content/landing.tsx` (Fund), `src/content/lite-landing.tsx` (Lite) and `src/content/compare.ts` (the comparison table, the Slack pill and the Hack Club claims both pages share). To add a hero photo, put the file under `public/` and set `heroPhoto.src` in the page's content file. Lite's public project list is at `/projects` on the Lite address.

Applicants pick one of two paths:

- **Project:** sign in with Hack Club, connect Hackatime, pick a project with at least 2 hours logged (or several, whose time is added together), and add a GitHub repo, a playable URL, a description, and a screenshot. The program credits only 2 hours of that project.
- **Financial aid** (once per person, for people new to Hack Club): sign in with Hack Club and submit an unlisted YouTube video introducing the team and the startup, plus a reason for requesting aid.

### Teams

A founder can put up to 3 partners on their application (4 people total) on either path:

1. On the apply form, the founder clicks **Add partners** in the "Bring your team" step and copies the invite link.
2. A partner opens `/join/<token>`, signs in with Hack Club and confirms. Partners don't connect Hackatime and pay no hours. The 2-hour fee and the aid attempt are only ever the founder's.
3. While the team is open, the founder can remove partners (which also replaces the link), replace the link, or apply solo instead. Partners can leave on their own.
4. **Submitting locks the team.** No one can join, leave or be removed. If the team changed after the founder opened the form, submit is refused and shows the current team.
5. **"Needs changes" reopens the team** until the founder resubmits, which locks it again. Each submitted application keeps its own record of who was on it.
6. While a partner is on an open team, or on an application under review or marked "Needs changes", they can't apply on their own, start a team, or join another one. They're released when the application is accepted or not accepted, when they leave or are removed, or when the founder deletes the pending application (which dissolves the team).

Partners see the application's status, the reviewer note and the team on `/submissions`. Only the founder deletes or resubmits.

The behavior contract lives in `openspec/changes/incubator-fund-application/` and `openspec/changes/team-applications/` (proposal, design, specs).

## Stack

Next.js 16 (App Router, TypeScript), Postgres 17 with Drizzle, Vitest and Testing Library, Playwright.

## Local setup

Requirements: Node 24+, Docker.

```bash
npm install
cp .env.example .env
npm run keys:generate          # paste the three printed lines into .env
# fill in the four OAuth client variables (see "OAuth apps" below);
# any non-empty placeholder works if you'll only use test mode
npm run db:up                  # Postgres for dev (port 5442) and tests (port 5443)
npm run db:migrate
npm run dev                    # http://localhost:3000
```

Sign-in needs real OAuth apps (see below). To click through the whole app without them, run it in test mode, which uses the built-in mock providers:

```bash
npm run build
E2E_TEST_MODE=1 APP_URL=http://localhost:3000 \
  HACKCLUB_AUTH_URL=http://localhost:3000/test-oauth/hackclub \
  HACKATIME_URL=http://localhost:3000/test-oauth/hackatime \
  YOUTUBE_OEMBED_URL=http://localhost:3000/test-oauth/youtube/oembed \
  R2_ACCESS_KEY_ID=local R2_SECRET_ACCESS_KEY=local R2_BUCKET=test-bucket \
  R2_ENDPOINT=http://localhost:3000/test-oauth/r2 \
  R2_PUBLIC_URL=http://localhost:3000/test-oauth/r2/test-bucket \
  ADMIN_HACKCLUB_IDS='ident!me' npx next start
```

Sign in as `ident!me` to see the admin area. Test mode only turns on when `E2E_TEST_MODE=1` **and** `APP_URL` is localhost, so it can't be enabled on a deployment by accident.

## Environment variables

| Variable | Required | What it is |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string |
| `APP_URL` | yes | Public base URL, used to build OAuth redirect URIs |
| `HACKCLUB_AUTH_CLIENT_ID` / `_SECRET` | yes | Hack Club Auth OIDC app |
| `HACKATIME_CLIENT_ID` / `_SECRET` | yes | Hackatime OAuth app |
| `ENCRYPTION_KEYS` | yes | JSON map of key version to base64 32-byte key, e.g. `{"1":"…"}` |
| `ENCRYPTION_ACTIVE_KEY_VERSION` | yes | Version used for new writes; must exist in `ENCRYPTION_KEYS` |
| `LOOKUP_KEY` | yes | base64 32-byte HMAC key for identifier lookups. **Never rotate it.** |
| `ADMIN_HACKCLUB_IDS` | no | Comma-separated Hack Club ids (OIDC `sub`, e.g. `ident!abc123`) allowed into `/admin` |
| `AIRTABLE_PAT`, `AIRTABLE_APP_NAME`, `AIRTABLE_TABLE_NAME` | no | Airtable token, base id and table id for "Sync to Airtable" (docs/airtable.md) |
| `SLACK_USER_TOKEN` | no | Slack **user** token (`xoxp-`). Admin replies to a team's request are also sent to the team's Slack group DM as you (docs/slack.md) |
| `SLACK_WORKER` | no | `on` runs the outreach DM sender in this process; `off` (default) only queues (docs/slack.md) |
| `LITE_ARI_INGEST_URL`, `LITE_ARI_SIGNING_SECRET`, `LITE_ARI_OUTBOUND_SECRET` | no | Fellows Lite ships are reviewed in Ari: where to send them, the secret that signs them, and the secret that verifies Ari's decisions (docs/ari.md) |
| `HACKCLUB_AUTH_EXTRA_SCOPES` | no | Extra Hack Club Auth scopes, e.g. `birthdate address`, only if the app is approved for them |
| `TELESCREEN_URL` | no | Telescreen base for review links (default `https://telescreen.hackclub.com`) |
| `HACKCLUB_AUTH_URL`, `HACKATIME_URL`, `YOUTUBE_OEMBED_URL`, `SLACK_API_URL` | no | Provider base URLs. Defaults are the real services; override only for tests |

The server validates all of these when it starts and lists every bad variable in one error.

### OAuth apps

- **Hack Club Auth:** https://auth.hackclub.com/developer/apps. Redirect URI `${APP_URL}/auth/hackclub/callback`, scopes `openid profile email slack_id`. Details are in [docs/hackclub-auth.md](docs/hackclub-auth.md).
- **Hackatime:** https://hackatime.hackclub.com/oauth/applications. Redirect URI `${APP_URL}/auth/hackatime/callback`, scopes `profile read`, and check **Confidential**. Details are in [docs/hackatime.md](docs/hackatime.md).

### Cloudflare R2 screenshots

1. Create a dedicated R2 bucket for project screenshots and connect a public custom domain in the bucket's **Settings → Custom Domains**. Anyone with an image URL can view it. [Cloudflare public bucket setup](https://developers.cloudflare.com/r2/buckets/public-buckets/)
2. In the custom domain's zone, create a **Response Header Transform Rule** matching the screenshot hostname and paths beginning with `/screenshots/`. Set the static response header `X-Content-Type-Options` to `nosniff`. [Cloudflare response header rules](https://developers.cloudflare.com/rules/transform/response-header-modification/)
3. In **R2 → Manage API Tokens**, create an **Object Read & Write** token scoped to that bucket. Keep its S3 access key and secret in the server environment. [Cloudflare R2 API tokens](https://developers.cloudflare.com/r2/api/tokens/)
4. Set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, and `R2_PUBLIC_URL` (the HTTPS custom domain). Leave `R2_ENDPOINT` unset to use the account's Cloudflare S3 endpoint, or set it explicitly for an S3-compatible test endpoint.
5. Submit a project in staging, copy its full screenshot URL from the admin view, and check the public URL with `curl -I 'https://screenshots.example.org/screenshots/<uuid>.webp'`. Verify status `200`, `Content-Type: image/webp`, and `X-Content-Type-Options: nosniff`. Invite the project to interview, run **Sync to Airtable**, and confirm the **Screenshot** attachment appears on the resulting record.

### Slack (program CRM)

Optional. Without it, the program CRM works on the platform only and outreach DMs are skipped. Setup, scopes, outreach and the first-test checklists are in [docs/slack.md](docs/slack.md).

## Fellows Lite

Fellows Lite is a second, separate program served by this same app on its own host. It has no application: people sign in, start a project, log work each day and get paid in coins when a ship is approved. Its code is under `src/app/lite/`, `src/components/lite/` and `src/lib/lite/`, and its tables all start with `lite_`. Fund's pages don't link to it and it doesn't link to Fund.

It is off until `LITE_APP_URL` is set. While it's off, every Lite page is not found and Fund behaves exactly as before.

| Variable | Notes |
| --- | --- |
| `LITE_APP_URL` | Lite's public address, e.g. `https://lite.example.org`. Requests whose host matches it are served the Lite pages. Leave unset to keep Lite off. |
| `LITE_LAPSE_HOSTS` | Comma-separated hosts accepted for Lapse links. Default `lapse.hackclub.com`. |

Lite uses the same two OAuth apps as Fund, each with one more redirect URI:

- **Hack Club Auth:** `${LITE_APP_URL}/auth/callback`
- **Hackatime:** `${LITE_APP_URL}/auth/hackatime/callback`

To try it locally, add `LITE_APP_URL=http://lite.localhost:3000` to `.env`, run `npm run dev` and open http://lite.localhost:3000 (browsers resolve `*.localhost` to this machine). In test mode the mock providers accept the Lite redirect URIs as they are.

To launch:

1. Deploy with `LITE_APP_URL` unset. The migration only adds tables.
2. Point the Lite subdomain's DNS at the app.
3. Add the two redirect URIs above to the OAuth apps.
4. Set `LITE_APP_URL` (and `LITE_LAPSE_HOSTS` if Lapse lives elsewhere) and redeploy.
5. Sign in on the Lite host as an admin and set the hourly rate at `/admin/rate`. Until a rate is set, days are worth 0 coins, and a day keeps the rate it began with.

To turn it off again, unset `LITE_APP_URL` and redeploy. The tables stay.

### The city and the shop

A participant's dashboard (`/dashboard`) is a 3D city drawn with three.js: the buildings signed `facebook`, `amazon` and `HQ` open the public projects, the shop and their own work (`/hq`), and `YC` is locked until pitches exist. Phones, browsers without WebGL and people who ask for reduced motion get the same figures and links as a plain page, and never download the 3D code. The city is built from code in `src/components/lite/city/` from the layout in `src/lib/lite/city/layout.ts`; there are no model files.

The dashboard shows one figure, the spendable balance, beside a turning coin; pending coins, the streak and today's multiplier are in HQ. Signed in, Lite has no navigation bar: the city fills the screen and is how you get around, and every page inside (projects, shop, review) has one "Back to the city" link instead (inside the shop's own bar in the shop, in the frame around the public project pages, above the heading elsewhere), and HQ's way back is its garage door. Clicking a building moves the view in on it, closes a cover in the building's colour with its name over the screen, and opens its page; coming back, the view pulls out of the building that was left. Until the 3D city has drawn, a still of it (`public/lite/city-poster.webp`) stands in its place, so it must be captured again if the city's layout or camera changes (see the change's `design.md`).

**HQ is a garage** (`/hq`), a second three.js scene built from code in `src/components/lite/garage/` from the positions in `src/lib/lite/garage/room.ts`. It is where a participant does everything of their own, and each thing in the room opens one panel beside it:

| Object | Opens |
| --- | --- |
| workbench | today's work on the active project, the journal, every day and entry |
| packing table | the next ship, packed in four stages (links, photo, label, seal and send) |
| whiteboard | all projects, which one is on the bench, its details and public page |
| boxes | every ship that was sent and what the reviewer said |
| trophy shelf | approved ships and what shipped hours have added to the room |
| coin jar | balance, pending coins, payouts, the way to the shop |
| calendar | the streak and the room's condition |
| fuse box | the Hackatime connection, and signing out |
| garage door | back to the city |

The page around the room is set like the rest of the site and stays light whatever state the room is in (`openspec/changes/lite-hq-workshop-look`). The room is the page: above it are only two thin rows, a one-line masthead with the name "Hack Club Fellows Lite™", the streak, today's multiplier and the balance, and a bar with a control for each object, the open panel's underlined heavily. Along the foot of the room a band shows today's technical and business minutes against the 30-minute mark and when Hackatime was last read. All of it is on screen whatever panel is open. Those are the figures from when the page loaded; nothing polls. Below, the room has the full width until a panel opens in a column to its right; only the panel scrolls. The bar is how the garage is used from the keyboard and what is left if the room can't be drawn, when each control also says what it opens. The open panel is in the address (`/hq?at=table`), so each one can be linked to.

- **Time and the journal.** Nobody types how long anything took. A day's time is whatever Hackatime reports for the project (for every Hackatime project it is linked to, counted together; more can be linked later and count from then on), and time recorded with Lapse is already part of it, because Lapse sends its recordings to Hackatime. The journal at the workbench is writing, in markdown: what was done, what was learned and how it was thought about, marked business or technical, written by the participant with no AI. An entry can link to a Lapse recording, and then carries that recording's time on the day it was recorded: a business entry makes it business time, and everything else that is paid is technical time. Both pay the same rate; a day counts when either reaches 30 minutes. An admin can strike a business entry, which takes its time out of what the ship pays; nobody but the participant sets an entry's kind. How the two Hackatime reads work is in `docs/hackatime.md`. Journals are shown formatted wherever they are read (`src/components/lite/Journal.tsx`), with raw HTML shown as text and images never loaded.
- **Condition.** The room has a condition from 0 to 7 (`src/lib/lite/garage/condition.ts`): every productive day raises it one step and every missed day lowers it one, so a broken streak makes the garage worse a day at a time rather than all at once. Today can only raise it. At 0 there is one flickering bulb and a mess; the monitor, strip lights, sign, plants and evening light come back on the way up. It is worked out from the same days as the streak and stored nowhere.
- **Power.** Without a Hackatime connection the room has no power and is dark whatever its condition; the fuse box is where to connect.
- **Review.** Ships are reviewed in Ari, Hack Club's review platform, not in `/admin` (`docs/ari.md`). A sent ship goes to Ari with its technical time; Ari's decision comes back to `/api/webhooks/ari`, and its note to the maker is what the participant reads. Technical time is paid when Ari approves, in proportion if Ari approves fewer hours than were claimed (the streak and multipliers are not touched). Business time stays here: an admin reviews it on the ship's page in `/admin`, and it is paid once that is done and Ari has approved the ship. Sending a ship needs a Slack id on the Hack Club account.
- **Permanent items.** Hours in approved ships add things that are never taken away (`src/lib/lite/garage/items.ts`): a proper workbench at 10 hours, a second monitor at 25, a pegboard at 50 and a couch at 100, and one trophy on the shelf for each approved ship (up to 12 drawn). Coins are not spent on the room.
- **One project at a time.** The garage shows one active project, stored in `lite_participants.active_project_id` and switched at the whiteboard; a new project becomes the active one. `/projects/<id>` redirects to the garage with that project on the bench.
- **Desktop only.** A window narrower than 900px gets a message asking for a desktop and nothing else. Without WebGL the strip, buttons and panels work without the room; with reduced motion the room is drawn but nothing flickers or moves.

The city's streets are alive (`openspec/changes/lite-city-chaos`). Cars and police patrols drive the road grid, and now and then a chase breaks out: a car becomes wanted, police pursue it, and it ends in a crash, an explosion, an arrest or a getaway. A long chase brings more police, vans and a roadblock, then a helicopter with a searchlight. It is silent, the view never moves, no building is ever touched, and clicking a passing car sets the police on it. The rules live in plain data in `src/lib/lite/city/chaos/` (unit-tested without a browser) and are drawn by `src/components/lite/city/Streets.tsx`. What keeps it cheap:

- **The streets are a second canvas laid over the city's.** The city is expensive to draw (shadows, ambient occlusion, a post-processing pass) and goes on drawing only when something about it changes: a hover, the tour, the view moving. What moves is drawn over it in 7 to 10 draw calls a frame, with the buildings as invisible boxes that hide and shade the cars behind them. If you add something solid to the city, add its box to `occluderGeometry` in `Streets.tsx`, or cars will drive across it.

- **Pacing** is constants at the top of `chaos/director.ts`: the first chase 8 to 15 seconds in, then 45 to 90 seconds of ordinary traffic between chases, a chase never longer than 40 seconds. `GUNFIRE` and `EXPLOSIONS` there turn the tracer fire and the explosions off.
- **Sixty frames a second at most, smooth at any rate**, and none at all when nobody is there: the simulation steps thirty times a second and each frame draws the cars part-way between two steps. The streets stop drawing in a hidden tab, and after 60 seconds without a pointer move or key press they let a chase finish and then stand still until the next one (`REST_AFTER_MS`, `FRAME_MS` in `chaos/activity.ts`). They also hold still during the tour and while the view moves into a building.
- **A slow machine loses effects before anything else**: if the streets' frames average over 45 ms the city's ambient-occlusion pass is dropped and the streets are drawn at lower resolution, and if that isn't enough the streets stand still for the rest of the visit (`SLOW_MS`). The buildings and the balance keep working either way.
- **Nothing that moves casts a shadow**, so the streets' shadow map is drawn once, and every vehicle, particle and skid mark comes from a handful of instanced pools.

A new participant gets two things on the dashboard:

- **A tour** of the four places (HQ, facebook, amazon, YC), started on their first visit. While it runs the rest of the page is dimmed and can't be used; over the city a ring of light sits on the building each step is about. It can be skipped at any step (or with Escape) and replayed with "Take the tour again". Finishing or skipping it is stored on the participant (`lite_participants.tour_seen_at`), so it doesn't start by itself again on any device.
- **A getting-started checklist**: connect Hackatime, create a project, log a 30-minute day, ship, spend coins. Nothing about it is stored except "Hide this list" (`checklist_dismissed_at`); each step is ticked from what the participant has actually done, and it goes away when all five are done.

One cookie supports this: `ff_lite_city` (Lite host, path `/dashboard`, no personal data) records that this browser showed the city, so the next visit opens in the city's layout instead of flashing the plain page first. It is removed if the browser can no longer show the city.

The `facebook` building opens the public projects (`openspec/changes/lite-facebook`). `/projects` and each project's public page `/p/<slug>` are drawn inside one frame made to look like a social network from 2005: a blue header, a dashed side column with a quick search box, and boxes with blue title bars. It is our own markup and CSS (`src/components/lite/facebook/`, `src/app/lite/(facebook)/facebook.css`); nothing is loaded from anywhere else. The frame stands in for the site's navigation on those two pages for everyone, signed in or not. A participant's own project addresses (`/projects/new`, `/projects/<id>`) are outside it: both lead into the garage, where a project is started at the packing table (`/hq?at=table&start=1`) and worked on.

- **The feed.** `/projects` shows one project at a time, the most recently approved ship first, and scrolling comes to rest on the next whole project. Previous and next, and the arrow, J and K keys, move one project. It loads six at a time (`FEED_PAGE_SIZE` in `src/lib/lite/feed.ts`): older ones are fetched as the end comes near, and with scripting off an "older projects" link opens them at `/projects?after=<cursor>`. In a window under 520px tall it scrolls as an ordinary page.
- **Search** is by project name only, from the quick search box (`/projects?q=`). Names are encrypted, so the database can't match them: every public project's name is decrypted and compared in memory (`searchPublicProjects` in `src/lib/lite/public.ts`). It uses the first 80 characters typed and lists at most 50. Revisit this if public projects pass a few thousand.
- **A project's page** is laid out as a profile: Picture, Information and The Wall (its approved ships and the journal entries they paid). It shows the maker's first name only, as before.
- **Likes.** A participant can like a public project and take it back: one like each, never on their own project, and never on a hidden project or one with nothing approved. Everyone sees the count; nobody, the owner included, sees who liked it. Likes pay nothing and never change the order of the feed. They are rows in `lite_project_likes` (project, participant), and every rule is part of the one statement that writes (`src/lib/lite/likes.ts`). There is no stored counter. Anyone can join Lite, so a count can be inflated with extra accounts; that is accepted while likes decide nothing.

The shop (`/shop`) is where paid coins are spent. Pending coins can't be spent. An order is sent to the address the buyer holds at Hack Club Auth, read again at each checkout (docs/hackclub-auth.md, "Shop checkout"). At checkout the buyer picks how many of the item they want, up to 10, what is in stock and what their coins cover; the lot is one order, paid and refunded as a whole.

Running the shop, as an admin on the Lite host:

1. **Add an item** at `/admin/shop`: a name, a price in coins, optionally a description, a picture and how many are left (blank means unlimited). It goes on sale straight away.
2. **Edit an item** by opening it from that list. Orders already placed keep the price they were bought at.
3. **Remove an item from sale** with its button in the list. It disappears from the shop; its orders stay. The same button puts it back.
4. **Send orders** from `/admin/orders`, oldest first. Open an order to see the buyer and the address, post the item, then press "Mark fulfilled".
5. **Refund** from the same page. The coins go back to the buyer at once and, where the item has a stock count, the unit goes back on the shelf. A fulfilled order can be refunded too: the page warns that the item has already been sent, so lower the item's stock by hand if it isn't coming back.

Spending never touches the earnings ledger: a balance is the paid coins minus the orders that haven't been refunded.

## Data protection

- PII (name, email, Hack Club id, Slack id), every application field, reviewer notes, and program CRM text (admin notes, milestones, request messages, exit reasons) are encrypted with AES-256-GCM before they reach Postgres. Each ciphertext is bound to its table, column and row, so copying it to another row makes decryption fail. Timestamps, statuses, application type and hour counts stay in plaintext.
- Users are looked up by `HMAC(LOOKUP_KEY, hackclub_id)`. That hash also enforces "one aid request per person", even after an application is deleted.
- Team invite links are looked up by `HMAC(LOOKUP_KEY, token)`. The token itself is stored only encrypted, so the founder can see the link again.
- Pages use a person's Hackatime access from a 30-minute encrypted cookie. While `HACKATIME_SYNC=on`, that access is also stored in the database, encrypted and bound to its row like PII, so their linked projects can be read in the background (docs/metrics.md). People are told beside every connect button and can disconnect, which deletes it. A fraud ban or a refusal from Hackatime deletes it too. With the setting off (the default) nothing is stored.
- The funnel uses a first-party anonymous cookie. No IP addresses or user agents are stored, and nothing goes to third-party analytics.

### Keys: back them up, and how to rotate

**Losing `ENCRYPTION_KEYS` or `LOOKUP_KEY` makes all applicant data unreadable.** Keep them in your host's secret manager and keep an offline backup.

To rotate the encryption key:

1. Generate a new key (`npm run keys:generate`) and **add** it under a new version: `{"1":"old…","2":"new…"}`.
2. Set `ENCRYPTION_ACTIVE_KEY_VERSION=2` and redeploy. New writes use version 2, and old rows still decrypt with version 1.
3. Keep version 1 in `ENCRYPTION_KEYS` for as long as any row was written with it. There's no re-encryption script yet, so for now that means keeping it permanently.

Never rotate `LOOKUP_KEY`. Every user lookup and every aid claim is keyed by it, so changing it would orphan all accounts and reset the once-only aid rule.

## Tests

```bash
npm run db:up            # the test database on port 5443
npm test                 # unit + component + integration (Vitest)
npm run test:e2e         # browser tests against a production build with mock providers (Playwright)
npx playwright install chromium   # once, before the first e2e run
```

Integration and e2e tests truncate the test database (`fellows_test` on port 5443). They never touch the dev database.

## Layout

```
src/app/                pages, route handlers, server actions
  apply/ submissions/   applicant flow (including the team section and partner view)
  join/[token]/         invite link: sign in, then join a team
  admin/                review list, detail and decisions, funnel
  auth/                 Hack Club + Hackatime OAuth routes
  test-oauth/           mock providers (test mode only)
src/lib/
  applications/         validation (shared with the client) and lifecycle rules
  locks.ts              per-user transaction lock (always taken before a team lock)
  auth/                 OAuth flows, sessions, guards
  admin/                review and funnel queries
  teams/                team lifecycle: invite, join, kick, leave, lock and release
  crypto.ts env.ts funnel.ts hackatime.ts
src/db/schema.ts        tables and the constraints that back the business rules
src/proxy.ts            sets the anonymous funnel cookie
```
