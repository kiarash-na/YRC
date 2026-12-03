# Members and events release (2026-12-03)

Shipped to production on 2026-12-03 with migrations 0014–0019 and `send-auth-email` v8. How each part works lives in `docs/system/`; this note only lists what landed.

- Stack: Next.js 16.5, React 19.3, TypeScript 6; security headers; no `poweredByHeader`.
- Admin: event participants (tabs, check-in, waitlist moves, CSV, emails), members (search, ledger, block, delete), toasts, a phone menu bar ([admin](../system/admin.md)).
- Events: capacity + a fair waitlist, promotions, day-before reminders, a daily cron ([events](../system/events.md), [event emails](../system/event-emails.md)).
- Members: a contact email for Strava-only accounts, data export, account deletion ([auth and members](../system/auth-and-members.md)).
- Legal: `/terms` with Impressum, privacy, terms and cookies; a cookie note; no third-party load before a click; an avatar proxy ([privacy and cookies](../system/privacy-and-cookies.md)).
- Tests: Vitest, Playwright (360/390 px), SQL tests, CI ([testing](../system/testing.md)).
- Docs: AGENTS.md became a router; the facts moved to `docs/system/` (ICM layout, [docs/CONTEXT.md](../CONTEXT.md)).
- Gotchas: Vercel's Build Command must stay the default; `EMAIL_LINK_TTL_SECONDS` must match Supabase's email OTP expiry; Strava-only members get no event emails.
