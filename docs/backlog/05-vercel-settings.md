# Vercel project settings (owner)

- Set `CRON_SECRET` (at least 16 random chars) for Production. Without it, the daily `/api/cron/event-reminders` fails closed and no reminders or waitlist emails go out ([event emails](../system/event-emails.md)).
- Pin Node.js 24.x (Settings → Build and Deployment); CI builds on 24.
- Leave the Build Command at the default `pnpm run build`: it vendors the MapLibre worker before `next build`.
- Never set `YRC_E2E` / `YRC_E2E_SECRET` on any Vercel environment ([testing](../system/testing.md)).
