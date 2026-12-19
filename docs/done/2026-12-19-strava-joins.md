# Joining an event on the Strava club registers you on the site (opt-in)

- **What**: members with Strava linked can turn on "Strava sync" (event page, under Register, or `/profile/settings#strava`). After that, joining a YRC event on the Strava club puts them on that event's list here ("Via Strava" badge for admins), and leaving it there takes them off. A database job checks every 15 minutes; a member's own event page visit checks them at once; admins have "Check now". Migration 0021 ([events](../system/events.md), Strava club event joins).
- **Decisions**:
  - **Each member's own token, opt-in.** Strava's API policy (version effective 1 June 2026) lets an app show a user's Strava data only to that user unless they consent, and bars displaying data about other users. Reading the club event's attendee list with an admin's token (which the API allows) and matching names would break that. Each member's own `joined` flag, read with their own token after they switch the sync on, doesn't.
  - Only changes act (`strava_event_joins`): cancelling here while still joined on Strava sticks, and leaving Strava never cancels a registration made here.
  - Weekly series share one repeating Strava event. Strava reports only its next occurrence, so a week syncs once it is next.
  - The job runs in the database (pg_cron + pg_net), not as a Vercel cron, so it can run every 15 minutes. Its secret is in the vault and checked inside the database (`strava_joins_cron_ok`), so no new env var was needed.
- **Gotchas**:
  - The group-event endpoints (`/clubs/<id>/group_events`, `/group_events/<id>`, `/group_events/<id>/athletes`) are not in Strava's current public API reference but answer (checked 2026-12-19). In the club list, a repeating event's `upcoming_occurrences` still shows its first date; `/group_events/<id>` shows the next one, so the sync uses that.
  - Group-event ids exceed 2^53: never read them from parsed JSON.
  - Strava's read limit for this app is 200 per 15 min and 2,000 a day (from the `X-ReadRateLimit-*` headers); the sweep stays under 60% of both.
- **Checked**: DB tests (15) on the live project; the mapping against the real Loop of Love event (Strava's next occurrence → the site's 22 Dec week); 86 browser tests; the admin card and the event-page box at 360 and 390 px.
- **Checked in production**: migration 0021 applied and the vault secret `strava_joins_cron` set; the cron route refuses missing and wrong tokens; with one tester opted in for the check, both a direct call and the job's own path (`request_strava_join_sweep()` → pg_net → the route) answered 200, checked that member against Strava and recorded the run and the read usage. The tester was opted out again afterwards, so nobody has the sync on until members turn it on.
