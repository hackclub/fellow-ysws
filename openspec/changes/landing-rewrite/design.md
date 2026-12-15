# Design

## Context

See proposal.md for the motivation. The mockups are the two PNGs the owner supplied ("Fellows Fund - landing page", "Fellows Lite - landing page"); section order, wording and layout below are taken from them.

What exists and shapes the approach:

- Both home pages are server components rendered per request. Fund's words are in `src/content/landing.tsx`, Lite's in `src/content/lite-landing.tsx`; Lite-only styles are scoped under `.lite` in `src/app/lite/lite.css`.
- The header and footer are site-wide. `SiteShell` builds Fund's nav from `isAdmin` only; `LiteShell` builds Lite's from `signedIn` and `isAdmin`. Both use the one `SiteFooter`. So the new nav and footer appear on every page of each site, not just the home pages.
- `PhotoStrip` already draws a labelled grey tile when a photo has no `src`. `Accordion` and `Panel` are reused as they are, apart from one new option on `Accordion`.
- Lite's address is `liteUrl()` (null when Lite is off). Fund's address is `env().APP_URL`. The proxy serves Lite pages only on the Lite host, under `/lite`.
- `BackgroundOrbs` is mounted once in the root layout and is not touched.
- Three unarchived changes hold requirements this change contradicts (decision 9).

## Goals / Non-Goals

**Goals:**
- One set of landing section components, two content files, so the pages cannot drift apart in structure.
- One source for the comparison table.
- Photos that can be dropped in later without touching layout or code beyond a path.

**Non-Goals:**
- Any page other than the two home pages and Lite's project list. The header and footer change everywhere only because they are shared.
- Changing how either program works. No pipeline from Lite into the Fund is built.
- Renaming "ship" to "release" outside the two home pages.
- Real photos.

## Decisions

### 1. Shared section components in `src/components/landing/`

`Hero`, `SlackPill`, `WhyList`, `HowItWorks`, `CompareTable`, `WhoIsBehind`, `ClosingActions`. Each takes plain content props; the page files only assemble them. Styles for these go in `src/app/globals.css` under a `landing-` prefix, since both sites use them. Lite's old home-page rules in `lite.css` (flow diagram, about panel, pill, signup line) are deleted.

Alternative: restyle each page separately. Rejected: the mockups are the same page twice, and two copies would drift.

### 2. One comparison source

`src/content/compare.ts` exports the six row labels and each program's six cells. `CompareTable` takes `first: "fund" | "lite"`. On narrow screens each row becomes a small stacked block (row label, then each program's name and value), so there is no sideways scroll.

| Row | Fellows Fund | Fellows Lite |
|---|---|---|
| who gets in | you apply. some get an interview. 5% are accepted. | anyone. sign in, join, start a project. |
| cost to join | 2 hours of tracked coding per person, or financial aid if you are new to Hack Club. | free. |
| team | a founder plus up to 3 partners. | solo only, for now. |
| length | 10 weeks: 9 online, then san francisco. | open-ended. |
| what you get | funding, a mentor, a cohort, and a trip to pitch real investors. | a reviewed, public project and a community of builders. |
| the pace | weekly releases, with 10+ new coding hours per person. | work daily. release whenever a working version is online. |

### 3. Hero layout

Two columns on wide screens: text on the left (eyebrow, h1, description, two buttons, pill), a tall photo on the right with the callout card overlapping its lower-left corner. Below about 760px it is one column: text, then photo, then the callout as a normal card under it with no overlap. The photo is a fixed-ratio box so a placeholder and a real photo take the same space.

"Join the Slack" uses the existing quiet button style. The pill stays as well, as the mockup has both.

### 4. Photos

`heroPhoto: { src: string | null, alt: string }` in each content file, null for now. Fund's strip keeps its five existing photos. Lite's strip is an array of six entries with no `src`, which `PhotoStrip` already renders as placeholders. The pill's three faces stay as the existing fellow photos on both sites; the mockup shows grey circles, but real faces are already there and the owner chose them.

### 5. Cross-site links

Fund pages get `liteUrl()` from the server and pass it down; when it is null the hero callout, the comparison note, the second "Ready?" button and the footer's Lite link are not rendered. Lite pages link to `APP_URL` and `APP_URL/apply`, which always exist. Links between the sites are plain anchors with absolute addresses.

### 6. Navigation

- Fund: Apply, How it works (`/#how`), Fund or Lite? (`/#compare`), FAQ (`/#faq`), then Submissions when signed in and Review for admins. `SiteShell` gains a `signedIn` prop from the root layout. Docs leaves the header and goes to the footer's Fellows column.
- Lite: How it works, Lite or Fund?, FAQ (same anchors), then Sign in or Dashboard, then Review for admins. "Projects" leaves the header and goes to the footer.
- `NavLinks` marks a link current by path prefix; anchor links to `/#...` must not be marked current on every page, so links containing `#` are never marked.

The mockup's Fund header has no Submissions link. It is kept for signed-in people because the applicant portal has no other entry point.

### 7. Footer

`SiteFooter` takes the Fellows column as a prop. The long prose about Hack Club moves up into "Who is behind this?" and the footer keeps one line: "a project by Hack Club, a 501(c)(3) nonprofit and network of 100k+ technical high schoolers. come say hi on slack." Community and Hack Club columns follow the mockup (Bounty and Branding are dropped). "Privacy and terms" is kept although the mockup omits it: it is the site's only link to them.

### 8. Lite project list moves to `/projects`

The mockup has no project list on the Lite home page, but the Lite spec makes projects public and the home page is the only place that lists them. The list moves, unchanged, to `src/app/lite/projects/page.tsx` (served as `/projects` on the Lite host) and is linked from the Lite footer. Individual project pages at `/p/<slug>` are untouched.

Alternative: drop the list. Rejected because it silently removes a feature another spec promises.

### 9. Earlier requirements this replaces

None of these are in `openspec/specs/` yet, so they are edited where they live:

| Where | Requirement | What happens |
|---|---|---|
| `incubator-fund-application/specs/program-site` | Landing page content | Replaced by a pointer to `landing-pages` |
| `incubator-fund-application/specs/program-site` | Site navigation | Nav list replaced by a pointer to `landing-pages` |
| `fellows-lite/specs/lite-program-access` | Lite pages carry only Lite branding | Narrowed: Lite's header, title and app pages stay Lite-only; the home page and footer may name and link to Fund |
| `fellows-lite/specs/lite-program-access` | Fund is unchanged | Narrowed to Fund's behaviour and app pages; home page, header and footer are now governed by `landing-pages` |
| `fellows-lite/specs/lite-projects` | The Lite home page lists public projects | Reworded to the `/projects` page |
| `friendly-homepage-hero` (whole change) | Lite hero headline and signup count | The change directory is removed; its Slack pill carries over here, its headline and count do not |

### 10. Copy

Lowercase body text, as now; headings are uppercased by CSS.

**Fund**
- Eyebrow: "Ten weeks. Funded. 5% acceptance rate."
- Headline: "We back teenage hackers like *you*."
- Description: "nine weeks online with a cohort, a mentor and funding. then one week in san francisco, pitching what you built to real investors."
- Buttons: "Apply to FELLOWS FUND™", "Join the Slack"
- Callout: "Not ready yet?" / "start with FELLOWS LITE™. it is open to anyone, with no application, and it leads here."
- Why Fellows?: "ten weeks is long enough to build something real." / "you get a mentor, funding, and guidance in your field." / "the last week is a fully funded trip to san francisco, where you pitch to investors." / "it is selective. 5% of applicants are accepted." / "you can bring up to 3 partners."
- How it works: "To apply: A project + 2 hours™ per person. pick a project you have worked on, record a one-minute video, and apply. new to Hack Club? ask for financial aid instead." / "Weeks 1-9: Build from wherever you are. nine weeks online with your cohort, with a mentor and funding behind you." / "Week 10: San Francisco, IRL. one week in person, pitching what you built to investors."
- Comparison note: "not ready to apply? start with FELLOWS LITE™. it leads here."
- Who is behind this?: "FELLOWS FUND™ is run by Hack Club, a 501(c)(3) nonprofit and network of 100k+ technical high schoolers. Hack Club builds community and gives grants so teenagers can make things." Three cards: "took 30 teenage hackers on a hike along the pacific crest trail." / "ran the largest teen hardware hackathon, at github hq." / "shared a ces stage with amd ceo lisa su." Then "As covered by The Wall Street Journal, CBS News and NASA.gov". Each links to the source the current footer already links.
- FAQ: "What is Fellows Fund™?": "a ten-week program from Hack Club that backs teenage hackers: nine weeks online with funding and a mentor, then one week in san francisco pitching to investors." / "How selective is it?": drafted, "very. about 5% of applicants are accepted, and some are invited to a short interview first." / "Am I too early?", "Why does it cost 2 hours per person?", "What is financial aid?": the current answers. / "What happens in San Francisco?": "you pitch what you built to real investors, meet people, and tour companies." (the current answer says 3 days while the page says one week; the answer no longer gives a length) / "What is Hack Club?": the answer Lite's FAQ has today.
- Ready?: "Apply to FELLOWS FUND™", "Start with FELLOWS LITE™"

**Lite**
- Eyebrow: "Open to every teenager. No application. No fee."
- Headline: "We back every teenage hacker. Including *you*."
- Description: "start a real project, put it on the internet, and have every release reviewed by a real person. you can begin today."
- Buttons: "Join FELLOWS LITE™" (signed in: "Go to your dashboard"), "Join the Slack"
- Callout: "Where it leads" / "FELLOWS LITE™ leads to FELLOWS FUND™: funding, a mentor, and a trip to pitch real investors in san francisco." / small: "the fund accepts 5% of applicants."
- Why Fellows Lite?: "there is no application and no fee. you start the day you sign up." / "you build something real: a working product, online, that people can use." / "every release is reviewed by a real person, not graded by a machine." / "your project earns a public page you can show to anyone." / "it has no end date. build for a month or for years." / "it leads to FELLOWS FUND™, which accepts 5% of applicants."
- How it works: "1. Start a project: sign up and decide what you will build. projects are solo, for now." / "2. Work on it every day: the code and the business around it both count. your time is recorded, with a short note on what you learned." / "3. Release when it works: whenever a working version is online, submit it. there is no deadline." / "4. Get reviewed: a reviewer looks at each release. after your first approval, your project gets its own public page."
- Comparison note: "FELLOWS LITE™ is the way into FELLOWS FUND™. build here first, then apply to the fund with a project that is already real."
- Who is behind this?: as Fund, starting "FELLOWS LITE™ is run by Hack Club..."
- FAQ: "Is there really no application?": "yes. sign up and start a project. nobody reviews you, only your work." The rest are drafted from what the app does, since the mockup shows them closed: "What does it cost?": "nothing. it is free." / "Can I work in a team?": "not yet. fellows lite is solo for now." / "What counts as work?": "writing code, and everything around it: talking to the people you are building for, testing a price, making a landing page. coding time is tracked for you; for the rest you record your screen and write a short note on what you learned." / "Will my project be public?": the current answer. / "How is this different from Fellows Fund™?": "the fund is a ten-week program you apply to, with funding, a mentor and a trip to san francisco. it accepts 5% of applicants. lite is open to everyone, has no end date, and you work solo." / "Does this lead to Fellows Fund™?": "it is the best way to get ready. there is no automatic path: you still apply, and the fund accepts 5% of applicants. arriving with a real, reviewed project helps." / "What is Hack Club?": the current answer.

Lite's page title and header name gain the trademark sign: "Hack Club Fellows Lite™".

## Risks / Trade-offs

- [The pages say Lite "leads to" and is "the way into" the Fund, and nothing in the app makes that true] -> The FAQ answer states plainly that there is no automatic path. The headline phrases are the owner's.
- [A project built in Lite and then used to apply to the Fund spends hours in both programs; only the Lite side checks for double use] -> Not changed here. Worth its own look before the wording drives people down that path.
- ["5% acceptance rate" appears on both pages and is a fixed claim] -> Written once in `src/content/compare.ts` and reused, so it is changed in one place.
- [New joiners read a Lite home page with no mention of coins, then meet coins on the dashboard] -> Accepted by the owner; the dashboard explains itself.
- [Header and footer change on every page, beyond "just the landing page"] -> Unavoidable while they are shared; kept to links only.
- [Placeholders may go live before photos arrive] -> They are styled as deliberate tiles, as the photo strip's already are.
- [The drafted FAQ answers were not in the mockup] -> Listed above for review before or after the build.

## Migration Plan

One deploy, no data change. Rollback is reverting the commit. The Lite project list's address changes from the home page to `/projects`; nothing links to the old location except the removed header item.
