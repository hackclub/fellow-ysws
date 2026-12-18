# Proposal

## Why

New Fellows Lite participants are shown a tour of the city's buildings and then left alone in the garage, where the work actually happens, so they don't know what they are meant to do. The one place they write about their work asks them to type how long a recording was and to sum up "what they learned about the business" in a sentence or two, which is easy to fake, is limited to business work, and duplicates time that Lapse already sends to Hackatime.

## What Changes

- **The workbench form becomes a journal.** An entry is a piece of writing in markdown about what the participant got done, what they learned and how they thought about it. It can be about business or technical work, the participant says which, and a Lapse link is optional. The form says plainly that the entry must be written by the participant with no AI.
- **BREAKING: "How long is it? (minutes)" is removed.** Nobody types a duration any more. Lapse time arrives through Hackatime under the project, and the form says so.
- **Business time is tracked as its own number.** Each day records how much of its Hackatime time came from Lapse, and how much of that belongs to entries the participant marked as business. The reviewer can change an entry's kind, and can still strike an entry so its time pays nothing.
- **Journals are shown as formatted text** wherever they are read: at the workbench, on the ship admin page and on public project pages. Raw HTML and images are never rendered.
- **BREAKING: the tour of the buildings is replaced by a guided first run.** It takes the participant from the city into their HQ, to the fuse box to connect Hackatime, to the packing table to start their first project, to the workbench to see how a day is logged, and then sends them off to explore the city. Each step is finished by doing the thing, and the tour resumes at the right step after leaving the page or connecting Hackatime.
- **Skipping asks first.** The tour can be left at any step, behind an "are you sure?" confirmation.
- **The box and the monitor show what is typed.** While a project is started or a ship is packed, the camera moves in on a box on the packing table and the name, the description, the photo and the seal appear on it as they are entered. While a journal entry is written, its text appears on the workbench monitor.

Starting a project at the packing table instead of on its own page is already under way separately and is not part of this change; this change builds on it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lite-daily-log`: the Lapse entry becomes a journal entry with a kind and an optional link and no stated duration; business time is derived from Hackatime; a productive day is measured on technical and business time; journals are shown as formatted text.
- `lite-earnings`: a day's hours are its Hackatime time less any time the reviewer struck, instead of Hackatime time plus stated Lapse minutes.
- `lite-shipping`: the reviewer sees each covered day's business and technical time and each entry's kind, can change an entry's kind, and striking an entry removes the time it carries.
- `lite-onboarding`: the tour of four buildings is replaced by a five-step guided first run that crosses from the city into the garage, follows what the participant has actually done, and asks before skipping.
- `lite-hq-garage`: the workbench panel holds the journal; the box on the packing table and the workbench monitor show what is being typed; the garage hosts tour steps.

## Impact

- **Data**: `lite_days` gains the day's Lapse time; `lite_lapse_entries` gains a kind, its link becomes optional and its minutes are no longer written. One migration. Paid days and the ledger are untouched.
- **Hackatime**: a second read, of the participant's heartbeats, is made alongside the existing spans read to find which time came from Lapse. What marks a Lapse heartbeat has to be confirmed against real data before the rest is built.
- **Code**: `src/lib/lite/log.ts`, `state.ts`, `streak.ts`, `hackatime-days.ts`, `ships.ts`, the Lite admin ship page, `src/components/lite/LapseForm.tsx`, `Tour.tsx`, `garage/` (scene, shell, panels, packing table), `src/lib/lite/city/places.ts`, `src/app/lite/actions.ts`, the public project page, and their tests.
- **Dependencies**: one markdown renderer is added. No other new packages.
- **Docs**: `docs/hackatime.md` and the README's Lite section.
