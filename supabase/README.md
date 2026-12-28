# YRC's old database (Supabase), kept for reading

> The site now runs on Cloudflare D1 ([database](../docs/system/database.md)). This folder describes the database it came from: the copy program ([tools/move](../tools/move/README.md)) and [parity](../docs/parity.md) refer to it. Nothing here is used by the site any more; don't add migrations.

What follows is the setup as it was.

## 1. Create the project

1. [supabase.com](https://supabase.com) → **New project** → name `yrc`, pick the region closest to the community (e.g. Frankfurt).
2. From **Project Settings → API** copy:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - publishable key (`sb_publishable_…`) → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY` (never exposed to the browser)

## 2. Apply schema + seed

In **SQL Editor**, run in this order:

1. `supabase/migrations/0001_init.sql` — tables, RLS, functions, triggers, view
2. `supabase/migrations/0002_email_login.sql` — email-match admin rule + magic-link support
3. `supabase/migrations/0003_event_lifecycle.sql` — `is_past`/`recurrence`, lifecycle cron, check-in window
4. `supabase/migrations/0004_admin_aggregates.sql` — aggregate views (security_invoker)
5. `supabase/migrations/0005_protect_profile_strava_link.sql` — locks `strava_athlete_id` to the Strava auth flow (anti-privilege-escalation)
6. `supabase/migrations/0006_content_db.sql` — `posts` + `content_blocks` tables (journal + page copy live in the DB)
7. `supabase/migrations/0007_event_briefs.sql` — structured event brief fields (time, meeting point, distance…) + new categories
8. `supabase/migrations/0008_rsvp_leaderboard_newsletter.sql` — `event_rsvps`, `newsletter_subscribers`, leaderboard opt-out, `get_leaderboard()` / `get_community_stats()`
9. `supabase/migrations/0009_event_registrations.sql` — `event_registrations` (members register themselves for upcoming events; RLS-guarded)
10. `supabase/migrations/0010_event_routes.sql` — `events.route_gpx_path` / `route_line` + public `event-routes` Storage bucket (GPX route maps); weekly copies carry the route
11. `supabase/migrations/0011_event_overview_gallery.sql` — `events.overview` (Markdown lead under the at-a-glance icons) and `events.gallery` (jsonb list of `{src, type, poster?, alt?}` ImageKit media); weekly copies carry both
11. `supabase/seed.sql` — points menu + all events + one QR token per event
12. `supabase/seed_content.sql` — journal posts + page copy blocks (generated once from the retired MDX/data files)

Then open **Database → Advisors → Security Advisor** — it should show no errors.

## 3. Create the first admin seat (by hand — personal emails stay out of this repo)

```sql
insert into public.admins (email) values ('<the-admin-email>');
```

The email is only a label. Access comes from linking the seat to a Strava athlete ID:

1. The person logs in once at `/login` (Strava button).
2. Find their `strava_athlete_id` in **Table Editor → profiles** (or they can read it on their `/profile/settings` page).
3. Link it:

```sql
update public.admins
set strava_athlete_id = <their-athlete-id>
where email = '<the-admin-email>';
```

After that they manage the seats themselves at `/admin/admins` (max 3, enforced by the database).

## 4. Wire the app

Set the env vars (see `.env.example`) in:

- **Vercel** (production) — prod values, `NEXT_PUBLIC_SITE_URL=https://yasrise.run`
- **Local** `.env.local` — dev values, `NEXT_PUBLIC_SITE_URL=https://localhost:3001` (matches `pnpm dev:https`)

## Tables at a glance

| Table | Job |
|---|---|
| `profiles` | one row per member (from Strava login) |
| `strava_tokens` | server-only vault for Strava API tokens |
| `admins` | max 3 seats; email label + linked Strava athlete ID |
| `events` | the events (source of truth, replaced MDX); GPX route in `route_line` + file in Storage `event-routes`; `overview` + `gallery` feed the event page template |
| `event_checkin_tokens` | QR secrets per event (never client-readable) |
| `event_attendance` | who checked in where (one per member per event) |
| `score_actions` | the admin-editable points menu |
| `score_entries` | append-only points ledger; score = sum |
| `posts` | journal articles (Markdown body; replaced content/blog/*.mdx); `status` draft/published (public reads published only), `event_id` |
| `content_blocks` | structured page copy blocks (faqs, course details) |
| `event_registrations` | members registered for an upcoming event (RPC writes only); `via_strava` marks a Strava join |
| `event_rsvps` | Join-flow contact capture per event (service-role writes only) |
| `newsletter_subscribers` | newsletter list (service-role writes only) |
| `mail_settings` | per mailbox: where new-mail reminders go and the optional signature (service-role only) |
| `mail_notifications` | one row per received email reminded about, so webhook retries never double-send |
| `studio_designs` | saved Studio designs: spec, PNG path, caption, event, Instagram state (service-role only) |
| `instagram_connection` | the one connected Instagram account and its token (service-role only) |
| `strava_join_sync` | members who turned on Strava sync (their consent) and when they were last checked (service-role only) |
| `strava_event_joins` | Strava joins the sync has seen, per member and upcoming event (service-role only) |
| `strava_join_sync_state` | the Strava sync's lock, last run and rate-limit usage (service-role only) |

## Branded auth emails (React Email + Resend)

`supabase/functions/send-auth-email` renders every auth email (magic link,
signup, recovery, email change, invite) from an on-brand React Email template
and sends it through the Resend API — Supabase's built-in SMTP path is
bypassed once the hook is enabled.

One-time setup:

1. Deploy: `supabase functions deploy send-auth-email` (or dashboard → Edge
   Functions → create from this repo). The function must NOT enforce JWT
   verification (`verify_jwt = false` — auth hook POSTs carry no user JWT;
   they carry a Standard Webhooks signature instead).
2. Secrets (dashboard → Edge Functions → secrets, or `supabase secrets set`):
   - `RESEND_API_KEY` — resend.com API key; the sending domain
     `mail.yasrise.run` must be verified in Resend.
   - `SEND_EMAIL_HOOK_SECRET` — shown when creating the hook (next step),
     stored as `v1,whsec_<base64>`.
3. Dashboard → Authentication → Hooks → **Send Email** → HTTPS:
   URL `https://<project-ref>.supabase.co/functions/v1/send-auth-email`,
   generate the secret and set it as `SEND_EMAIL_HOOK_SECRET` above.
4. **Site URL must be the website, not the API domain.** Authentication → URL
   Configuration → Site URL = `https://yasrise.run`. If it points at
   `https://<project-ref>.supabase.co`, every email link dies at the API
   gateway with `{"message":"No API key found in request"}`. The hook prefers
   the request's `redirect_to` origin (app-controlled, allow-listed), so
   app-sent emails survive this — but dashboard-triggered emails (e.g. "Send
   recovery email") fall back to Site URL.

The hook skips sending to synthetic `@strava.yasrise.run` addresses
(`generateLink` fires it on every Strava login — without the skip, each login
bounces at Resend and burns sender reputation).

Emails link to `/auth/confirm?token_hash=…&type=…` — the same route that
handles Strava handoff, so allow-list `<origin>/auth/confirm` in
Authentication → URL Configuration for every environment
(`https://localhost:3001`, `https://yasrise.run`).

## Event lifecycle cron

`migrations/0003_event_lifecycle.sql` enables `pg_cron` and schedules
`yrc-event-lifecycle` (every 15 min): flips `events.is_past` at Berlin
midnight after the last event day and auto-duplicates `recurrence='weekly'`
events 7 days out (with a fresh QR token). Manage under Database → Cron.
