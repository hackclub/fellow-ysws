# Proposal

## Why

Someone brand new to Fellows Fund who presses "apply" is sent straight to Hack Club sign-in before they see anything of the application. For a person with no Hack Club account that is an account-creation wall in front of a form that, for them, is only a one minute video. Letting newcomers fill the form first and sign in at the end puts the effort before the wall instead of after it.

## What Changes

- `/apply` no longer redirects a signed-out visitor to sign-in. It asks one question first: "are you new to Hack Club?"
- Answering **no** sends them to Hack Club sign-in and then to the regular application, exactly as today.
- Answering **yes** shows the video-only application without signing in: the YouTube link, "how'd you hear about us", and the video acknowledgement. No project, no aid reason, no team step.
- Their answers are kept in the browser as they type, so they survive a reload and the trip to Hack Club sign-in and back.
- Pressing continue at the end of that form sends them to Hack Club sign-in. When they come back:
  - **Confirmed new**: the application is submitted for them and they land on the submitted page.
  - **Not new**: they get the full application with a project, their video link and heard-from already filled in, and a notice: "it seems that you aren't new to Hack Club since you shipped to X. please submit a project alongside your application."
  - **Couldn't be checked**: they get the full application, prefilled, with a notice that we couldn't confirm they're new and that reloading tries again. Nothing is submitted for them.
- The newcomer check now keeps the name of the program a known person shipped to, so the notice can name it. When no name is available the notice leaves that clause out.
- Starting the form before sign-in counts as "form started" in the funnel, once per person.

Not changing: who counts as new (the server lookup stays the only authority), the rules for requesting aid, the team step (stays after sign-in, on the signed-in form), and the signed-in application itself.

## Capabilities

### New Capabilities

- `pre-sign-in-application`: starting an application before signing in — the newcomer question, the video-only form, keeping answers in the browser across sign-in, and what happens on return for each newcomer result.

### Modified Capabilities

None. `openspec/specs/` holds only `prototype-shipping`, which is unrelated. The newcomer check this builds on is described in the unarchived `auto-aid-for-newcomers` change (`newcomer-aid`); the one addition to it here (keeping the program name) is written as a requirement of the new capability so the two changes can be archived in either order.

## Impact

- **Pages**: `src/app/apply/page.tsx` (signed-out branch, return handling), landing "apply" links if any point at sign-in instead of `/apply`.
- **Components**: `src/components/apply/ApplyForm.tsx` (restore saved answers, automatic submission, notices), a new signed-out form component.
- **Server**: `src/app/apply/actions.ts` (form-started for signed-out visitors), `src/lib/unified/lookup.ts` and `src/lib/unified/newcomers.ts` (program name), `src/lib/applications/service.ts` (expose the newcomer result and program to the page), `src/lib/funnel`.
- **Data**: one nullable column on `users` for the program name, with a migration.
- **Config**: one optional environment variable naming the unified database's program field; `.env.example` and `docs/airtable.md`.
- **Tests**: unit tests for the lookup and saved-answers logic, component tests for both forms, a Playwright spec for the whole round trip.
- **Access**: `/apply` becomes viewable signed out. Every server action it uses still requires a signed-in user except the funnel event.
