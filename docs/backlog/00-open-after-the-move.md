# Open after the move to Cloudflare

The site has run on Cloudflare since 29 December 2026, photos and videos included. Everything still open stands here with its reason; a topic with a file of its own is only linked. Take a line out when it is done, and the file when it is empty.

## With a date

| By | What | Why |
|---|---|---|
| from 4 January 2027 | Change `STRAVA_API_URL` (`src/lib/strava-api.ts`) to `https://api-v3.strava.com`. Read [Strava's changelog](https://developers.strava.com/docs/changelog/) first and try it with one event. | Strava moves its API there; the new address answers only from that day. The changelog names no last day for the old one. |
| 31 January 2027 | Delete the copies from before the move at Supabase and in the R2 bucket `yrc-archive`, then take "Our former database" out of `/terms`. | `/terms` promises that day (`FORMER_COPIES_GONE_BY`). Until then they are the way back if something got lost. |
| before 1 June 2027 | Change `STRAVA_DEAUTHORIZE_URL` to `https://www.strava.com/oauth/revoke` and the request with it (`src/lib/strava-login.ts`): it wants client number and secret as HTTP Basic login and the key as `token`, and answers 200 with an empty body, also for an unknown key. | From that day it is [the only address](https://developers.strava.com/docs/authentication/) that ends a connection. It already works. |

## Waiting for the owner

- **Reminder mails** the day before an event: the switch `job_reminders` stays off until the owner says yes, because the job writes to real members by itself. How to switch: [database](../system/database.md); what it sends: [event emails](../system/event-emails.md).
- **Four facts of the legal notice** (street, postcode and city, email, phone): only the owner has them, and they never go into this public repo. They are entered in the database ([SEO and legal](../system/seo-and-legal.md)).
- **A day for the copies at ImageKit** (`FORMER_MEDIA_GONE_BY`): `/terms` promises none yet. Only the files the site uses were copied, so somebody has to look through the rest first. Until they are deleted, a photo that is taken down has to be deleted there too ([media](../system/media.md#taking-a-file-down)).
- **Contracts, supervisory authority, double opt-in**: [legal placeholders](07-legal-placeholders.md).
- **Secrets**: the Strava client secret still has to be changed, and old keys revoked once nothing uses them ([rotate secrets](01-rotate-secrets.md)).
- **Slow click on public pages**: the old page stays until the new one is there, without a grey skeleton ([parity](../parity.md)). A thin progress line would show that something happens. It would be a visible change, so it wasn't built.
- Also open: [Instagram](02-instagram-setup.md), [www](04-www-domain.md), [admin seats](06-auth-hardening.md), [About page texts](09-about-page-copy.md), [CARTO key](10-third-party-checks.md).

## Leftovers of the move

- The Workers `yrc-mover` and `yrc-pause`, the branch `claude/cf-build` (the finished build of `yrc-mover`), and `tools/move/` with `tests/move/`: only needed while a row could still be carried over. `supabase/` is only for reading; [parity](../parity.md) refers to it.

## Known, and written nowhere else

- **Deleting a member** as an organiser doesn't end the site's access at Strava; the member can do that in their Strava settings. The old site was the same.
- **Instagram**: Meta fetches the picture of a post from our address. The firewall's bot check could stop it, so try one test post before `job_instagram` or posting is relied on.
- **Cloudflare Images** makes at most 5,000 new sizes a month on the free allowance. Each is made once and stored, so normal use stays far below. Over it, a similar finished size goes out ([media](../system/media.md)); the log then says 9422.
- **`/avatar`** runs the Worker and asks the database at each browser's first look at a member photo, although the photo itself is kept for a day. An entrypoint of its own, as `/media` has, would solve it. Low priority.
- **Local tests can't show** the real cropping, HEIC or clearing the cache: the local stand-in has none of them. Changes to these need a look at the test site.
