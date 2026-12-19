# Admin panel: seats, event participants, members and action feedback

Every admin page works on a phone: see [mobile](mobile.md).

## Admin seats

- Seats live in the `admins` table: at most 3, enforced by a DB trigger.
- A member is an admin when their linked `strava_athlete_id` matches a seat, OR when a seat's email equals the member's auth email. So a magic-link login with the seat's email is instantly admin.
- Admin pages and actions call `requireAdmin()` from `src/lib/admin.ts`. It reads the session's claims locally (ES256 key), then asks Supabase Auth for the user and loads the profile and the seats side by side, once per request.

## Speed

- `src/app/(admin)/admin/loading.tsx` shows a skeleton the moment a link is clicked. It also lets Next prefetch every admin page up to that point (pages without a loading state are never prefetched, because they are dynamic).
- `experimental.staleTimes.dynamic: 30` (`next.config.ts`) keeps visited pages in the browser for 30 s, so going back and forth answers from memory. Every admin save calls `revalidatePath`, which clears it.
- Functions run in `fra1`, next to the Supabase project (`eu-central-1`).

## Event participants (`/admin/events/[id]`)

- **URL tabs** via `AdminUrlTabs` (`src/components/admin-event-tabs.tsx`):
  - Participants (the default);
  - Details (`?tab=details`: the edit form + a danger zone);
  - Check-in QR (`?tab=qr`).
- **The Participants tab**:
  - Stats: confirmed / capacity, waitlist, checked in, walk-ins, no-shows.
  - Search, plus filter chips.
  - "Add participant" member search.
  - CSV export (`/admin/events/<id>/participants.csv`, formula-safe via `src/lib/csv.ts`), with a "Via Strava" column.
  - "Email participants" ([event emails](event-emails.md)).
  - Rows that came from a Strava join carry a "Via Strava" badge (member bookings say "booked … via Strava").
  - **Strava joins card** (upcoming events whose Registration URL is a Strava club event): how many members have the sync on, the last run, its error, and "Check now" (`checkStravaJoinsNow`, `src/lib/actions/strava-joins.ts`). A Strava link that is only the club page gets a hint to paste the event's own link instead ([events](events.md), Strava club event joins).
- **Per-row actions**: check in, undo, confirm spot, move to waitlist, remove. "Move to waitlist":
  - puts the member at the BACK of the queue;
  - gives the freed spot to whoever has waited longest;
  - is refused without a capacity, or when there is room (0019).
- **Code**: actions in `src/lib/actions/participants-admin.ts`; pure logic in `src/lib/participants.ts`; the loader `participants-data.ts` sits next to the page.
- Manual check-in works from the Berlin event day on, also retroactively.
- `/admin/events` has Upcoming / Past tabs (`?show=past`) with fill levels; `/admin` shows the next events.

## Members (`/admin/members`, `/admin/members/[id]`)

- **The list** runs on `admin_members()`:
  - server-side search (name/email/city), filters and sorts;
  - 50 per page;
  - CSV export (`/admin/members/members.csv`); the query is in `members-query.ts`.
- **Member detail**:
  - Account and Strava link.
  - Bookings, with remove; register them for an event.
  - Adjust points with a reason the member sees. The signed points ledger shows notes and the acting admin.
  - Registrations and check-ins.
  - Edit name/location; leaderboard visibility.
  - Block/unblock sign-in (Auth ban `876000h` / `none`). A blocked member's current session lasts until its token expires (up to about an hour).
  - Danger zone: deletes the auth user. This cascades to the profile, tokens, ledger, registrations and check-ins; freed spots go to the waitlist.
- Block and delete are refused for your own account and for seat holders.
- **Code**: actions in `src/lib/actions/members-admin.ts`; pure helpers in `src/lib/members.ts` and `src/lib/points-ledger.ts`.

## Admin feedback (toasts)

- Admin actions return `ActionResult` (`src/lib/action-result.ts`): `{ ok: true, message?, redirectTo? } | { ok: false, error }`.
  - Messages are human ones; DB errors are mapped by `dbErrorMessage()`, never shown raw.
  - Actions don't call `redirect()`. They return `redirectTo`, and the client navigates and toasts (the sonner `<Toaster>` lives in the admin layout).
- **Forms**: `<ActionForm action={doThing.bind(null, id)} confirm? resetOnSuccess?>` + `<SubmitButton icon?>` (`src/components/admin-action-form.tsx`). You get a pending spinner and toasts, and input is kept on failure.
- **Calls that aren't a form**: `const run = useRunAction()`, then `await run(() => doThing(id))` inside a transition.

## Other admin areas

- [Admin agent](admin-agent.md), [mail](mail.md), [Studio, brand and journal](studio.md), [Instagram](instagram.md), [site media](media.md), [newsletter](newsletter.md).
- The sidebar order: Overview, Agent, Mail, Events, Journal, Studio, Brand, Media, Scoring, Members, Newsletter, Admins (`src/components/admin-sidebar.tsx`).
- Scoring (`/admin/scoring`): the `score_actions` prices ([database](database.md)).
