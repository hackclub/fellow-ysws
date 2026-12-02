# Slack

The platform uses one Slack **user** token for two things:

- **Program CRM**: admin replies to a team's request are mirrored to a group DM with the team.
- **Outreach**: DMs to participants (a welcome on first sign-in, a "check your dashboard" nudge after every review, and bulk messages from the funnel page). See [Outreach DMs](#outreach-dms).

Both post as the token owner (your own account), not as a bot.

## Program CRM

When an admin replies to a team's meeting or resource request, the reply is also posted to a Slack group DM between the admin and everyone on the team. It's sent with a Slack **user** token, so it shows up as a normal message from the admin's own account (your name and avatar), not from a bot.

Slack is optional. If `SLACK_USER_TOKEN` isn't set, replies still work on the platform, and the CRM marks each one "not sent to Slack".

## What gets sent

- Only admin replies in a request thread. Team messages, notes, milestones and exits never go to Slack.
- The full reply text, a blank line, then `(reply on the platform: <APP_URL>/submissions/requests/<thread id>)`.
- One group DM with every team member who has a Slack id. If only one member has one, it's a regular DM.
- **Only the token owner's replies are sent.** If another admin replies, the reply stays on the platform, so no one's words appear in Slack under your name. The CRM shows "not sent: another admin's reply".
- If Slack fails, the reply is still saved. The CRM shows "Slack delivery failed" with a **Retry** button.

## Creating the token

1. Go to https://api.slack.com/apps and choose **Create New App → From scratch**, in the Hack Club workspace.
2. Open **OAuth & Permissions**. Under **User Token Scopes** (not Bot Token Scopes), add:
   - `chat:write`: post messages as you
   - `im:write`: open a DM with one person
   - `mpim:write`: open a group DM with the team
   - `im:history`: read replies in DMs the platform sent, to catch STOP (outreach)
3. Under **Advanced token security via token rotation**, leave rotation **off**. Rotated tokens expire every 12 hours, and this app doesn't refresh them.
4. Choose **Install to Workspace**. The Hack Club workspace may require a workspace admin to approve new apps. If it does, the install waits until they approve.
5. Copy the **User OAuth Token** (it starts with `xoxp-`) into `SLACK_USER_TOKEN` in the server environment. The server refuses to start if the value isn't an `xoxp-` token.

The token can post anywhere you can. Keep it in the host's secret manager, never commit it, and revoke it from the app's settings page if it leaks.

The admin whose Slack id matches the token's owner is the one whose replies get mirrored. The app learns the owner with `auth.test` and compares it with the Slack id from that admin's Hack Club sign-in.

## First test

Before relying on it:

1. Accept a test team that includes a second account of yours (or a teammate who agreed to help) with a Slack id.
2. As that member, open a request from the portal.
3. As the token owner, reply in `/admin/program/<id>/threads/<thread id>`.
4. Check that:
   - the group DM arrives from your own account, with the reply and the platform link
   - the CRM shows "sent to Slack" on the reply
   - whether Slack shows any "via app" label on the message (record the result below)

Result of the first test: _not run yet_.

## Outreach DMs

Outreach messages go one-to-one, from your account, to participants. Every DM is queued in the database first, then sent by a job that runs inside the app.

### What gets sent

- **Welcome**: once, right after someone's first Hack Club sign-in.
- **Review update**: after every application decision (both rounds) and every prototype review, to the people affected. It only says there's an update on their dashboard, with a link. It never says the outcome or includes any note, so a fraud rejection reads the same as an approval.
- **Campaigns**: bulk DMs you send from `/admin/funnel` to one segment, with placeholders `{first_name}`, `{name}`, `{dashboard_url}` and `{apply_url}`. You always see a preview with the recipient count before sending. Banned users are never included.
- **STOP confirmation**: one message after someone opts out.

The fixed wording lives in `src/lib/outreach/messages.ts`.

### The sender

- Set `SLACK_WORKER=on` on the one server that should send. With `off` (the default), DMs are queued but never sent.
- Once a minute it checks replies for STOP, then sends up to 50 due DMs, about one per second.
- Before each send it checks again: opted out, banned (campaigns only), no Slack id, the recipient is you, or the DM is more than 24 hours old. Each DM ends as sent, skipped (with the reason) or failed (with Slack's error code).
- A Slack error is retried after 2 and then 4 minutes, then left failed.
- If the app crashes mid-send, that DM is marked failed (`interrupted`), not re-sent, so no one gets a message twice.
- A database lock means two app processes never send the same DM.
- The funnel page shows when the sender last ran and any STOP-check or send error.

### Opting out

- **STOP**: a reply containing the word "stop" or "unsubscribe" (any case, as a whole word) to any DM the platform sent. That person never gets another DM, including review updates, and nothing undoes it. Replies are checked once a minute.
- **Deleting an application**: the person who deleted it gets no DMs until they submit a new application. Their partners are not affected. A STOP still wins after they resubmit.
- Opt-outs are tied to the Hack Club identity, so they hold even if the account record changes.

### What the app reads, and what it keeps

`im:history` technically lets the token read every DM you have. The app only asks Slack for the DMs it opened itself (listed in `slack_poll_cursors`) and only messages newer than the last check. It reads each reply long enough to look for STOP, and never stores or logs reply text. No message body is stored either: campaign templates are kept, and names are filled in at send time.

### Turning it on

1. Add `im:history` to the app's User Token Scopes and reinstall it (step 2 above). Copy the new token into `SLACK_USER_TOKEN` if it changed.
2. Deploy the migration with `SLACK_WORKER=off`. DMs start queuing.
3. Clear anything that queued while the sender was off, so turning it on doesn't send a backlog: `UPDATE slack_dms SET state = 'skipped', detail = 'expired' WHERE state = 'queued';`. Anything more than 24 hours old is skipped automatically anyway.
4. Set `SLACK_WORKER=on` and restart.

### Outreach first test

1. Sign in with a test Hack Club account that has a Slack id and isn't the token owner. A welcome DM from your account should arrive within about a minute.
2. Send a campaign from `/admin/funnel` to a segment that only that account is in. Check the name is filled in and the campaign's sent count goes up.
3. Reply "stop" from the test account. Within about a minute it should get the confirmation, and the next campaign preview should show it as skipped (suppressed).
4. Check that the funnel page shows no STOP-check error. If it says `missing_scope`, the token doesn't have `im:history` yet.

Result of the outreach first test: _not run yet_.
