# Event emails: waitlist promotions, day-before reminders, admin messages, the daily job

Transactional email through Resend. Every call to Resend, from here or elsewhere, goes through `src/lib/resend.ts`, which asks the switches first: while `mail` is off, a mail is kept in `mail_outbox` instead, and is never sent later ([database](database.md)).

- **Code**: `src/lib/event-emails.ts` (server) + `src/lib/event-email-content.ts` (pure builders, audiences, Berlin dates).
- **Three kinds**:
  - **"You're in"** for people moved up from the waitlist (`notifyPromotions`). Only rows with `promoted_at` set and `promotion_notified_at` null are sent.
  - **Day-before reminders** for confirmed members (`reminder_sent_at`). Changing an event's date clears it, so the reminder goes out again for the new day (0019).
  - **Admin messages** to an event's confirmed / waitlisted / all / checked-in members. They are sent from the Emails card on the admin event page, which also shows the history from `event_messages` and a "Send reminder now" button. The same message to the same group is refused within 24 h.
- **Sending rules**:
  - The batch API is used (at most 100 per call), with idempotency keys (kind + event + date + payload hash).
  - Only real emails are used (`realEmail()`), and only the recipients Resend accepted are marked.
  - A batch that fails as a whole is retried once.
  - Sending is at-least-once on purpose: a rare duplicate is better than a lost "you're in".
- **Who can't be reached**: most participants sign in with Strava only and have no email, so they get no event emails until they add a contact email ([auth and members](auth-and-members.md)).
- **Sender**: from `EVENT_EMAIL_FROM` (default `Yas Rise <events@mail.yasrise.run>`), with an optional `EVENT_EMAIL_REPLY_TO`.
- **The job `reminders`** (16:00 UTC, `worker/jobs.ts`): fills free places from the waitlists of upcoming events, sends promotions, then tomorrow's reminders. It's safe to re-run.
- **Newsletter** broadcasts are a separate system: [newsletter](newsletter.md).
