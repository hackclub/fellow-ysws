# Design

## Context

See proposal.md for why. What shapes the approach:

- **Time today.** `syncHackatime` (`src/lib/lite/log.ts`) reads one project's spans from Hackatime's `users/my/heartbeats/spans` and stores seconds per day in `lite_days.hackatime_seconds`. Spans are a start and an end; nothing says where the time came from. Business time is separate: `lite_lapse_entries.minutes`, typed by the participant, summed in `state.ts` (`lapseSeconds = minutes * 60`) and added to the day's pay.
- **Lapse reports into Hackatime** under the same project. So a lapsed hour is already in `hackatime_seconds`, and typed minutes on top of it are a second count of the same hour.
- **Hackatime can tell sources apart, but not through spans.** Its public source shows `GET /api/v1/my/heartbeats?start_time&end_time` returning raw heartbeats (`editor`, `category`, `entity`, `project`, `time`) for the token's user, accepting the same OAuth `read` scope the app already holds. It has no project filter and no paging.
- **The tour** (`src/components/lite/Tour.tsx`) is client state over the dashboard only, driven by `TOUR_ORDER` in `places.ts`, with one stored fact: `lite_participants.tour_seen_at`. The checklist (`src/lib/lite/checklist.ts`) already derives progress from facts (`hackatimeConnected`, `hasProject`, ...).
- **The garage** (`src/components/lite/garage/`) draws the room in three.js from merged box geometry, moves the camera onto the object whose panel is open, and keeps every panel mounted while hidden. Panels and the scene share no state. Starting a project already happens at the packing table (`START_PROJECT`, `/hq?at=table&start=1`), and creating one requires a Hackatime connection because the Hackatime project is picked from a list.
- **No markdown renderer** is installed.

## Goals / Non-Goals

**Goals:**
- One source of truth for how long anything took: Hackatime.
- Business time as a stored, reviewable number that never changes what a day pays by itself.
- A tour whose position can't get out of step with what the participant has done.
- Live text in the room that costs nothing when the room isn't drawn.

**Non-Goals:**
- Paying business and technical time at different rates. The split is recorded so that can be decided later.
- Detecting AI-written journals. The rule is stated; the reviewer judges and can strike.
- A tour on phones. HQ is desktop only, so the tour is too.
- Changing how projects are created. That work is separate and already in the tree.

## Decisions

### 1. Spans stay the total; heartbeats only classify

The spans read keeps deciding how long a day was. A second read of raw heartbeats finds the windows of time that came from Lapse, and a day's Lapse seconds are the overlap of its spans with those windows:

```
spans (project)      |=========|      |==============|
lapse windows                 |=====|          |=====|
lapse seconds             overlap only:        |=====|
```

A Lapse window is a run of Lapse heartbeats on the project where each is within Hackatime's heartbeat timeout of the last. Because the result is an overlap, Lapse seconds can never exceed the day's total, and we never reproduce Hackatime's duration arithmetic.

*Alternatives:* computing all durations from heartbeats ourselves (drifts from Hackatime's own numbers, and the paid total would change); a second Hackatime project for business work (works with spans alone, but asks participants to file time correctly and can't cover technical lapses).

The heartbeats read is made once per sync for the whole window being re-read, not per project, since it has no project filter; heartbeats are grouped by project locally. Both reads happen before any write. If either fails, nothing is written, as today.

### 2. What marks a Lapse heartbeat is configuration, confirmed first

Which field and value identify Lapse is not visible from this codebase. The first task establishes the marker, the size of a day's response, and whether `entity` identifies the recording. The marker and the id pattern live in `src/lib/lite/config.ts` beside `lapseHosts()`.

**This is a gate.** If Lapse heartbeats can't be told apart, stop and go back to the user: the fallback is a second Hackatime project per Lite project, which changes the specs.

### 3. An entry carries the time of the recording it links to

Lapse's source shows what it sends (recorded in `docs/hackatime.md`): one heartbeat per snapshot with `type: "timelapse"` and an `entity` ending in the timelapse id in brackets, and a recording's page is `/timelapse/<id>`. So the link in an entry names a recording, and that recording's heartbeats can be picked out.

During the sync, Lapse heartbeats on a project are grouped by recording id. Each recording's windows are overlapped with the project's spans and split by day, giving seconds per recording per day. For every entry on that project whose link names one of those recordings, those seconds are stored against the entry.

```
recording abc: Mon 40 min      entry (business, link .../timelapse/abc)  -> Mon: 40 min business
recording def: Mon 15 min      entry (technical, link .../timelapse/def) -> Mon: 15 min technical
recording ghi: Mon 20 min      no entry                                  -> technical
```

The time sits on the day it was recorded, whichever day the entry was written. A recording filed in Lapse under a different Hackatime project gives the entry nothing. A link that isn't a recording's address is refused when the entry is added.

This replaces the equal-shares rule first written here; the user chose exact matching once the source showed it was possible.

It has to be stored, not derived on read: a reviewer changes kinds and strikes entries without the participant's Hackatime token, and days in a ship are never re-read.

### 4. Data model

- `lite_days.lapse_seconds integer not null default 0`, with a check that it is between 0 and `hackatime_seconds`: the day's time from any Lapse recording, linked or not. Written by the sync under the same rules as `hackatime_seconds` (never for days in a ship).
- New table `lite_lapse_time (entry_id, day, seconds)`, primary key `(entry_id, day)`, cascading from the entry: the time an entry carries on each day. The sync replaces the rows of entries that aren't in a ship, for days that aren't in a ship.
- `lite_lapse_entries.kind text not null default 'business'` (`business` | `technical`), plus `kind_set_by_user_id` and `kind_set_at` for a reviewer's change.
- `lite_lapse_entries.url_enc` and `url_key` become nullable. The unique index on `url_key` already allows many nulls.
- `lite_lapse_entries.minutes` becomes nullable and is never written again.

The table keeps its name. Renaming it to match "journal" would touch every query and the encryption bindings (`lapseBinding`) for no behaviour.

Submitting a ship locks, as now, the project's entries dated before today, and also any entry that carries time on a covered day, so the reviewer can act on every entry that affects the days being paid. For a day in a ship, only entries in that same ship count toward its business and struck time.

*Legacy entries* (rows with `minutes` set) keep the old rule: they add `minutes * 60` as business time on top of the day's Hackatime time unless struck, exactly as before. This keeps any day already in a ship under review worth what it was when submitted. New entries never set `minutes`, so the two rules can't mix on one entry.

### 5. Pricing and the productive rule

`DayTotals` becomes technical and business seconds. In `state.ts`, per project-day:

```
struck    = time carried on this day by struck entries
business  = time carried on this day by unstruck business entries (+ legacy minutes)
paid      = hackatime_seconds - struck (+ legacy minutes)
technical = paid - business
```

`streak.ts` keeps its shape: productive when technical or business reaches 30 minutes, never the two added. `ships.ts` sums `paid`. The ledger and paid days are not touched.

### 6. The journal is stored as typed and rendered on read

The journal is stored as the markdown the participant typed, encrypted as now. Rendering happens where it is shown, through one shared component using `react-markdown` with its defaults (no raw HTML), an allow-list of elements (paragraphs, emphasis, lists, headings, quotes, code, links), images dropped, and links given `target="_blank" rel="noopener noreferrer nofollow"`.

*Alternative:* render once and store HTML. Rejected: a renderer bug would then be stored, and the allow-list couldn't be tightened later.

The form gets a write/preview toggle using the same component. Limits move to 300 to 8000 characters, in `log.ts` and mirrored in the form.

### 7. The tour's step is worked out, not stored

A pure function beside `checklist.ts` takes facts and returns the step:

```
where = dashboard            -> step 1 (go to HQ), unless nothing is left
where = hq, not connected    -> step 2 (fuse box)
where = hq, no project       -> step 3 (packing table)
where = hq, otherwise        -> step 4 (workbench), then 5 (explore) on "next"
```

Only `tour_seen_at` is stored, as now. This survives the Hackatime OAuth round trip (the fuse box already returns to `/hq?at=fuse`) and any reload with no new state. Whether step 4 has been read is kept in the page's own state; a reload shows step 4 again, which is harmless.

A replay sets a client flag (session storage) so the tour shows although `tour_seen_at` is set; in a replay, a step whose fact is already true offers "next" instead of waiting.

*Alternative:* store the step number on the participant. Rejected: it can disagree with reality (connected in another tab, project created from the checklist), and then the tour points at something already done.

`TourProvider` moves up so both the dashboard and HQ sit under it. `TOUR_ORDER` and the per-place `tour` strings in `places.ts` go away; the five steps and their words live in one new module.

### 8. Holding the page in the garage

`Garage.tsx` already routes every object through `activate`. During a tour it ignores every object except the step's target and the door, and the labelled controls for the others are disabled. The open panel is not dimmed. Focus trapping follows the existing tour's approach, widened to include the target's control and the open panel.

Skipping opens a confirmation as a second dialog inside the tour (`role="alertdialog"`); Escape opens it instead of skipping.

### 9. A draft store between the forms and the scene

One small module-level store (`subscribe`/`getSnapshot`, read with `useSyncExternalStore`) holds what the room should show:

```
box:     { mode: "start" | "pack" | null, name, hackatimeProject, links, photoUrl, description, sealed }
monitor: { open: boolean, text, kind }
```

`ProjectForm`, `PackingTable` and the journal form write to it from their existing `onChange` handlers and clear their part on unmount or when their panel closes. `GarageScene` subscribes. The forms never import three.js, so nothing changes for the plain view or the no-WebGL path, and nothing is sent anywhere while typing.

*Alternative:* lift the form state into `Garage.tsx` and pass it down. Rejected: panels arrive server-rendered as opaque nodes, so the shell can't see into them.

### 10. Text in the room is a canvas texture

The box label, the box's name, the slip and the monitor are each a plane with a `CanvasTexture`. On a store change the scene redraws the affected 2D canvas (wrapped text in the site's font, clipped to the area, last lines for the monitor) and flags the texture, at most once per animation frame. The chosen screenshot is shown from an object URL of the local file, revoked when replaced.

The box becomes its own small group (body, flaps, tape, label, photo) instead of part of the merged room geometry, so stages can open and close it. The camera's existing move-to-object gains a closer framing for the table when `box.mode` is set. With reduced motion, states are set without tweening, as the scene already does for its other motion.

The monitor only draws text when `view.power` is true, matching the rule that nothing electrical works without Hackatime.

## Risks / Trade-offs

- [Lapse heartbeats can't be identified] → Decision 2's gate: confirmed before anything depends on it, with a named fallback that goes back to the user.
- [The heartbeats read is large or slow, with no paging] → It is bounded to the window being re-read (from the last frozen day), has a timeout, and runs once per sync rather than per project. The first task measures a real day. If a long absence makes it too big, read it a day at a time.
- [Lapse changes what it sends] → The marker and the id pattern are configuration, and a recording that can't be matched falls back to technical time, which pays the same.
- [A recording filed under the wrong Hackatime project in Lapse carries nothing] → The form says the recording must be on this project; pay isn't affected unless it never reached the project at all.
- [Old entries were typed on top of time Hackatime already counted] → Legacy rows keep paying as they did so nothing under review changes value. This preserves a possible double count for those rows only; the reviewer can strike them.
- [A first-time participant who can't connect Hackatime is stuck on step 2] → Skip is always there, and the checklist still shows the remaining steps.
- [Redrawing textures while typing costs frames] → One redraw per frame at most, small canvases, and only while the relevant panel is open.
- [Markdown on public pages] → No raw HTML, no images, links don't pass the referrer; covered by tests with hostile input.

## Migration Plan

1. One migration adds `lite_days.lapse_seconds`, the `lite_lapse_time` table, `lite_lapse_entries.kind` and its two audit columns, and makes `url_enc`, `url_key` and `minutes` nullable. Existing rows get `kind = 'business'` and keep their minutes. Nothing is backfilled.
2. Deploy. The next sync fills `lapse_seconds` for every day not in a ship.
3. Participants who already finished or skipped the old tour keep `tour_seen_at` and are not shown the new one unless they replay it.

Rollback: revert the code. The new columns are additive and can stay; entries created without a link or minutes would need `minutes` defaulted to 0 before the old code reads them.

## Open Questions

- One real day's heartbeats read, to confirm the fields come back as Lapse sends them and to measure the response size. The source of both projects says they do; task 1.1 stays open until it is run.
- Whether business time should later be paid at its own rate. The split recorded here is what that would need.
