# Events: registration, capacity and waitlist, routes, the event page, lifecycle and weekly runs

## Registration

- Event **registration** (`event_registrations`, 0009/0014) goes ONLY through the `register_for_event` / `cancel_registration` RPCs. They are called with the member's own session from `registerForEvent()` / `unregisterFromEvent()` (`src/lib/actions/registration.ts`).
- The event page's Register button sends guests to `/login?next=/events/<slug>?register=1` and registers them when they come back.
- Unregistering has a confirm dialog.

## Strava club event joins (0021)

- **Opt-in, per member.** A member with Strava linked turns on "Strava sync": on an event page that links a Strava club event (a "Turn on Strava sync" box under Register) or in `/profile/settings#strava`. It is their consent, in `strava_join_sync`, via the own-session RPCs `set_strava_join_sync` / `get_my_strava_join_sync`.
- **What is checked.** For each upcoming site event whose `registration_url` is a Strava club event (`strava.com/clubs/<club>/group_events/<id>`), the server calls `GET /group_events/<id>` with THAT member's own Strava token and reads their own `joined` flag (`src/lib/strava-sync.ts`).
  - Nobody else's Strava data is requested. Strava's API policy lets an app show a user's Strava data only to that user unless they consent, so reading the club's attendee list with an admin's token is out.
  - Strava's group event ids are larger than 2^53: they stay strings, taken from the link (`stravaGroupEventId`, `src/lib/strava-joins.ts`).
  - These endpoints are not in Strava's current public reference (they still answer; checked 2026-12-19). If Strava removes them, the sync stops with an error on the admin card; nothing else breaks.
- **Which site event an answer is about** (`siteEventFor`):
  - One site event links a one-off Strava event: that event.
  - A weekly series shares one repeating Strava event: the week whose date matches Strava's next occurrence (Berlin calendar). Strava only reports the next occurrence, so each week syncs once it is the next one.
- **Applying it**: `strava_apply_join(profile, event, joined)` (service role only) acts on a change only, against `strava_event_joins` (the joins seen):
  - A new join registers the member (`via_strava`), confirmed or waitlisted like any sign-up, unless they are already registered.
  - Leaving on Strava cancels only a `via_strava` registration; a freed spot goes to the waitlist and `notifyPromotions()` emails whoever moved up.
  - A member who cancels here while still joined on Strava stays cancelled.
  - Over events are closed; their seen joins are dropped by the job.
- **When it runs**:
  - The pg_cron job `yrc-strava-joins` (twice a day, 05:05 and 17:05 UTC, since 0022) calls `POST /api/cron/strava-joins` through `pg_net`, with the vault secret `strava_joins_cron`. It calls only while someone has the sync on and an upcoming event links a Strava club event. Without the secret it calls nothing.
  - The sweep (`runStravaJoinSweep`) checks the members due (not checked in the last 10 minutes), least recent first. It is capped at 100 calls a run and stays under 60% of Strava's read limits (read from the `X-ReadRateLimit-*` headers). It holds a 4-minute lock in `strava_join_sync_state`.
  - A member is also checked when they open such an event page (at most every 2 minutes) and when they turn the sync on. The page then says what changed ("You joined this on Strava, so you're registered here too.").
  - Admins can press "Check now" ([admin](admin.md)).
- **Errors**: a revoked Strava access or a missing token is recorded on the member's row (settings shows it); a missing token removes the row.

## Capacity and waitlist (0014, 0019)

- `events.capacity`: null means unlimited; the admin form field is "Capacity".
- Every sign-up path locks the event row. Free spots go to people already waiting before a newcomer (`promote_waitlist`).
- The waitlist is first come, first served (`created_at` = `clock_timestamp()`).
- Raising a capacity or cancelling a confirmed spot moves people up: `promoted_at` is set, then a "you're in" email goes out via `notifyPromotions()` ([event emails](event-emails.md)).
- An admin can move a confirmed member to the waitlist ([admin](admin.md), Event participants).
- **Availability labels**:
  - Public availability comes from the anon RPC `get_event_availability` (`getEventAvailability()`, `src/lib/event-availability.ts`).
  - The member's own state comes from `get_my_registrations`.
  - Labels such as "8 of 20 spots left" or "You're #3 on the waitlist" come from `src/lib/registration-state.ts`.

## GPX routes (0010)

- Admins upload a .gpx in the event form. `routeFields()` parses and simplifies it (`src/lib/gpx.ts`) into `events.route_line` (jsonb `[lng,lat][]`).
- The file itself is stored in the public `event-routes` Storage bucket (`route_gpx_path`).
- The event page renders the route with the vendored mapcn map (`src/components/ui/map.tsx`, MapLibre + free CARTO tiles).
- Weekly copies carry the route.

## Event page template (`/events/[slug]`)

This is the agreed structure; reuse it for every event.

- **Aside** (sticky): category, title, excerpt (= tagline), the small actions (Add to calendar, Contact organiser = the WhatsApp community, Join with Strava; `EventSecondaryActions` with `contactOrganiser`, never on cards), date, Register.
- **Article**, top to bottom:
  1. Top slideshow (`EventMediaSlideshow`):
     - The cover plus the gallery, kept to the majority orientation via `getEventSlides()` in `src/lib/event-media.ts`.
     - Shown uncropped over a blurred backdrop.
     - Photos show for 3 s; clips play to their end.
     - Only one item: a plain cover.
  2. The WhatsApp community card (`WhatsAppCommunityCard`): near the top but not next to Register; on phones the slideshow sits between them.
  3. **Overview**: the at-a-glance icon box from the brief fields, then `events.overview` (2–3 Markdown lines).
  4. **Explore the details** (`events.body`).
  5. Event brief cards: only if route notes / what to bring / coach tips are set.
  6. Route map.
  7. Full-width **Gallery** (`events.gallery`, 0011).
  8. Newsletter.
- **The body** is plain Markdown. `remarkEventBody` (`src/lib/mdx-event.ts`) + `src/components/event-body.tsx` turn its patterns into designed blocks:
  - A first `### Name · Place · Date` line → title + meta kicker.
  - A list whose items all start with `**HH:MM**` → a timeline. `**06:30** · Meet 1 · **Place:** …` adds a "Meet 1" label pill to that step; use it when there are several meet spots.
  - The list under a "Pack your kit" / "Bring along" / "What to bring" heading → a checklist. An item saying "mandatory", "required" or "must" becomes a highlighted full-width "Mandatory" card.
  - A closing `> …` line → the coffee sign-off.
  - `##` sections render as h3 with dividers.
  - Link the WhatsApp community as `[…](/whatsapp)`: a redirect in `next.config.ts` to `WHATSAPP_COMMUNITY_URL` (`src/lib/whatsapp.ts`), so the invite link is never copied into event text.
  - MDX comments (`{/* … */}`) are stripped before rendering (`stripMdxComments`, `src/components/mdx.tsx`).
- New events start from `BODY_TEMPLATE` in `src/lib/event-template.ts` (the event form and the Agent share it).
- **Brief fields**:
  - `start_time`: when the session starts moving. Meet times live in the "Meet & move" timeline and the overview.
  - `duration_minutes`: the session length.
  - `meeting_point`: may list several places, one per line (for example a train meet and a car meet); the form field is a textarea for that.
  - `finish_point`: links to Maps too.
- **Gallery** (`src/components/event-gallery.tsx`): shadcnblocks gallery4, adapted.
  - An Embla carousel aligned to the page column, bleeding off to the right.
  - One muted clip plays at a time (the hovered or snapped card).
  - Tap opens a full-screen viewer with sound.
  - Videos need a poster image (`poster`, an ImageKit path). The admin gallery editor (`admin-gallery-field.tsx`) captures one in the browser on upload; cards fall back to the clip's first frame.
- Avoid spaces and parentheses in new media filenames.

## Lifecycle

- `events.is_past` is flipped by the pg_cron job `yrc-event-lifecycle` (every 15 min, Europe/Berlin day boundary). Past events move to `/events/past` and reject check-ins.
- **QR check-in** works only from 00:00 (Berlin) on the event day until 00:00 after the last day.
  - This is enforced inside `check_in_with_token`/`get_event_for_checkin`. Never rely on the cron for correctness.
  - Manual check-in by an admin works from the Berlin event day on, also afterwards ([admin](admin.md)).

## Weekly runs (0012)

- Each week is its own events row, with its own registrations, QR token and check-ins.
- Weeks of a series are linked by `events.series_slug`: the slug minus `-YYYYMMDD`, set by a trigger.
- The lifecycle job keeps every live series topped up to **6 upcoming weeks** (`WEEKLY_HORIZON`) by copying the latest week forward. A series stops growing once its latest week isn't weekly.
- Admin/Agent edits to one week carry to the later weeks (`applyToFollowingWeeks`, `src/lib/event-series.ts`). The form checkbox is on by default; the Agent's flag is `apply_to_following_weeks`.
- **UI**: `splitWeekly()` folds a series into its soonest date.
  - `/events` has "Events" / "Weekly runs" tabs. `/events#weekly` opens the second; `WeeklySeriesCard` lists every open week.
  - The home strip shows one row per series; the home highlight and grid are one-off events only.
  - Cards carry `WeekTag` ("Nov · Week 4", the week of the month) and `WeeklyBadge` ("Every Tuesday").
  - The event page shows `WeeklyRegister`: a dropdown of the open weeks, with this page's date first and selected. Register acts on the chosen date, and booked weeks are marked "✓ booked".
  - A past week links on to the next one.
  - `/events/all` has a type filter.
