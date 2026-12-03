# Event emails: waitlist promotions, day-before reminders, admin messages, the cron

Transactional email through Resend.

- **Code**: `src/lib/event-emails.ts` (server) + `src/lib/event-email-content.ts` (pure builders, audiences, Berlin dates).
- **Three kinds**:
  - **"You're in"** for people moved up from the waitlist (`notifyPromotions`). Only rows with `promoted_at` set and `promotion_notified_at` null are sent.
  - **Day-before reminders** for confirmed members (`reminder_sent_at`). Changing an event's date clears it, so the reminder goes out again for the new day (0019).
  - **Admin messages** to an event's confirmed / waitlisted / all / checked-in members. They are sent from the Emails card on the admin event page, which also shows the history from `event_messages` and a "Send reminder now" button. The same message to the same group is refused within 24 h.
- **Sending rules**:
  - The batch API is used (at most 100 per call), with idempotency keys (kind + event + date + payload hash).
  - Only real emails are used (`realEmail()`), and only the recipients Resend accepted are marked.
  - A batch that fails as a whole is retried once.
  - Members whose Auth record couldn't be loaded stay unmarked and are retried on the next run.
  - Sending is at-least-once on purpose: a rare duplicate is better than a lost "you're in".
- **Who can't be reached**: most participants sign in with Strava only and have no email, so they get no event emails until they add a contact email ([auth and members](auth-and-members.md)).
- **Sender**: from `EVENT_EMAIL_FROM` (default `Yas Rise <events@mail.yasrise.run>`), with an optional `EVENT_EMAIL_REPLY_TO`.
- **Daily Vercel Cron** `/api/cron/event-reminders` (`vercel.json`, 16:00 UTC):
  - Auth: `Authorization: Bearer $CRON_SECRET`, at least 16 chars. Without it, the cron fails closed.
  - It fills the waitlists of capacity events, sends promotions, then sends tomorrow's reminders.
  - It's safe to re-run.
- **Newsletter** broadcasts are a separate system: [newsletter](newsletter.md).
