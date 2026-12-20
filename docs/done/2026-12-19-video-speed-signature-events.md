# Video uploads, faster admin, mail signature, Strava twice a day, year-end events

- **What**:
  - **Strava join job twice a day** (05:05 and 17:05 UTC; migration 0022). Member page visits and "Check now" still check at once. A run may use 100 Strava calls (was 60), still under 60% of the read limits ([events](../system/events.md)).
  - **Admin video uploads**: ImageKit takes at most 100 MB per video on this account's plan, and the admin allowed 200 MB, so phone clips over 100 MB were refused, and the page only said "check your connection". Clips over 40 MB are now shrunk in the browser to 1080p H.264 MP4 before upload (`src/lib/video-shrink.ts`, `mediabunny` over WebCodecs). Errors show ImageKit's own reason ([site media](../system/media.md)).
  - **Admin speed**: admin pages are dynamic and had no loading state, so Next never prefetched them and every click waited for the whole page with no feedback. `admin/loading.tsx` (skeleton at once, and prefetch up to it), `staleTimes.dynamic: 30` (visited pages answer from memory for 30 s; saves clear it), and `requireAdmin()` now does its lookups side by side ([admin](../system/admin.md)).
  - **Mail signature**: an optional signature per mailbox (`mail_settings.signature`, 0022), with a template for kambiz@, a preview, and "Add signature" in compose, reply, forward and the Agent's mail tools ([mail](../system/mail.md)).
  - **Events from the year-end draft PDF**: 26 Dec Run. Technique. Coffee., 31 Dec Run. Dip. Reset. and 2 Jan Trails. Skills. Coffee. were added (Swim. Soak. Connect. on 30 Dec was already there). Each links its Strava club event, so "Join with Strava" and the Strava sync work, and the swim got its Strava link too. Event text links the WhatsApp community as `/whatsapp`, a redirect to `WHATSAPP_COMMUNITY_URL`.
- **Decisions**:
  - Shrinking happens in the browser, not on our server: clips never pass through Vercel (4.5 MB request cap), and the visitor-facing files get smaller too. When the browser can't re-encode, a clip under 100 MB goes up as it is.
  - The 2 Jan trail reuses the 5 Dec Farchant GPX (same 14 km, +800 m loop); the PDF names no new file. Swap it in the event form if the route changes.
  - The PDF gives the 2 Jan second meeting point twice (09:00 at Energy Lap Café, 08:50 at Farchant station); the event uses 08:50 at the station. The swim's closing line appeared twice and one copy was removed.
  - Kambiz's signature is only a template until he edits it and presses Save in the Signature panel.
  - Functions already run in `fra1`, next to Supabase (`eu-central-1`); the region wasn't the cause.
- **Gotchas**:
  - mediabunny's `new Quality(n)` takes a 0–1 quality level; a bitrate is `new Quality({ bitrate })`.
  - Open-source Chromium has no AAC encoder, so the shrunk audio is Opus there (ImageKit serves it as MP4 anyway); Chrome and Safari use AAC.
- **Checked**: unit tests (645), the shrink in headless Chromium (116 MB 4K → 23 MB 1080p in 34 s; a portrait clip keeps its rotation), DB test of 0022, 87 browser tests (one new: an over-limit clip is refused with a reason), the mail signature panel and compose at 360 and 390 px, an admin click showing the skeleton after 79 ms with the server held back 1.5 s, the three new event pages at 390 px.
