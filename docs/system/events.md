# Events: registration, capacity and waitlist, routes, the event page, lifecycle and weekly runs

## Registration

- Event **registration** (`event_registrations`, 0009/0014) goes ONLY through the `register_for_event` / `cancel_registration` RPCs. They are called with the member's own session from `registerForEvent()` / `unregisterFromEvent()` (`src/lib/actions/registration.ts`).
- The event page's Register button sends guests to `/login?next=/events/<slug>?register=1` and registers them when they come back.
- Unregistering has a confirm dialog.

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
