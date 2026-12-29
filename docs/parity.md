# Parity: what the move to Cloudflare rewrote, and the test that proves each part

The site moved from Vercel and Supabase to one Cloudflare Worker with D1 and R2. Pages, components, texts and addresses stayed. This page lists every part that was written anew. Test files are in `tests/` (unit, on a real local D1) and `e2e/` (browser, on the local Worker with invented people).

## Tables

All 22 tables kept their name, columns and IDs (`migrations/0001_init.sql`). `tests/move/move.test.ts` compares their columns with the copy program's list and loads a rehearsal copy with 0 missing, 0 different, 0 extra rows.

| Table | Read and written in | Proof |
|---|---|---|
| `profiles`, `admins` | `src/db/members.ts` | `db/members` |
| `strava_tokens`, `strava_join_sync`, `strava_event_joins`, `strava_join_sync_state` | `src/db/strava.ts` | `db/members`, `db/registrations`, `db/worker` |
| `events`, `event_checkin_tokens`, `event_messages` | `src/db/events.ts` | `db/events`, `db/event-emails` |
| `event_registrations` | `src/db/registrations.ts` | `db/registrations` |
| `event_attendance`, `score_actions`, `score_entries` | `src/db/points.ts` | `db/points` |
| `event_rsvps` | nowhere in the site (as before); copied only | `move/move` |
| `posts`, `content_blocks`, `site_media` | `src/db/content.ts` | `db/content`, `db/terms` |
| `newsletter_subscribers`, `mail_settings`, `mail_notifications` | `src/db/mail.ts` | `db/content`, `db/agent-more-tools`, `db/mail-webhook` |
| `studio_designs`, `instagram_connection` | `src/db/studio.ts` | `db/content`, `db/agent-more-tools` |

New: `user`, `session`, `account`, `verification`, `rateLimit` (Better Auth, `db/sign-in`), `site_switches` and `mail_outbox` (`db/content`, `db/resend`).

## Views

| Old view | Now | Proof |
|---|---|---|
| `profile_scores`, `community_score_total` | `totalPoints()`, `leaderboard()`, `communityStats()`, asked anew for each page: `unstable_cache` lives in one instance of the Worker and gives old entries, so a hidden or deleted member could come back | `db/points` |
| `event_attendance_counts`, `event_participant_counts` | `participantCounts()` | `db/registrations`, `db/agent-tools` |

## Functions

| Old function | Now (`src/db/`) | Proof |
|---|---|---|
| `register_for_event`, `cancel_registration`, `promote_waitlist`, `waitlist_position` | `registerForEvent`, `cancelRegistration`, `promoteWaitlist` | `db/registrations` (50 sign-ups at once for one place, cancelling meanwhile, moving up in order), `members.spec` |
| `get_event_availability`, `get_my_registrations` | `eventAvailability`, `myRegistrations` | `db/registrations`, `db/worker` (`/api/registrations`) |
| `admin_register_member`, `admin_cancel_registration`, `admin_set_registration_status` | the same names in camelCase | `db/registrations` |
| `strava_apply_join` | `applyStravaJoin` | `db/registrations`, `db/worker` |
| `check_in_with_token`, `get_event_for_checkin` | `checkInWithToken`, `eventForCheckin` | `db/points`, `members.spec` |
| `admin_check_in`, `admin_undo_check_in`, `admin_adjust_points` | the same names in camelCase | `db/points` |
| `get_leaderboard`, `get_community_stats` | `leaderboard`, `communityStats` | `db/points`, `db/agent-more-tools` |
| `admin_members` | `memberList` | `db/members`, `db/agent-tools` |
| `get_profile_id_by_email` | `findByEmail` | `db/sign-in` |
| `is_admin` | `seatOf`, asked by `requireAdmin()` | `db/members`, `members.spec` |
| `event_is_over`, `maintain_event_lifecycle` | `berlinDay` (`time.ts`), `maintainEvents` | `db/events`, `db/registrations`, `db/worker` |
| `set_strava_join_sync`, `get_my_strava_join_sync` | `setJoinSync`, `myJoinSync` | `db/members` |
| `request_strava_join_sweep`, `strava_joins_cron_ok` | gone: the Worker's own clock starts the sweep | `db/worker` |
| `handle_new_user`, `enforce_max_three_admins`, `protect_profile_strava_link`, `set_updated_at`, `set_event_series_slug`, `reset_reminders_on_reschedule` | triggers, below | |

## Triggers

| Old trigger | Now | Proof |
|---|---|---|
| `on_auth_user_created` | `user_created` | `db/members` |
| `admins_max_three` | the same | `db/members` |
| `profiles_protect_strava_link` | no function lets a member write the number | `db/members` ("own rows only"), `db/sign-in` ("links to a signed-in member…") |
| `events_series_slug` | `events_series_slug_insert`, `events_series_slug_update` | `db/events` |
| `events_reset_reminders` | the same | `db/registrations` ("a new day needs a new reminder") |
| `*_updated_at` (six) | the same, in microseconds | `db/events` ("time"), `move/move` |

## Access rules

D1 has no row rules, so every function in `src/db/` takes the actor (`Member`, `Admin`, `Server`) and refuses by itself (`access.ts`).

| Old rule | Now | Proof |
|---|---|---|
| `profiles_select_own`, `profiles_update_own`, `profiles_select_admin` | `ownOrAdmin` | `db/members` ("own rows only") |
| `registrations_select_own`, `registrations_select_admin` | `ownOrAdmin`; `/api/registrations` gives a member only their own | `db/registrations`, `db/worker` |
| `registrations_insert_own_upcoming` | gone since 0016: only `registerForEvent` | `db/registrations` ("refuses everybody else") |
| `attendance_select_own`, `attendance_select_admin` | `ownOrAdmin` | `db/members`, `db/points` |
| `score_entries_select_own`, `score_entries_select_admin` | `ownOrAdmin` | `db/points` ("shows a member only their own") |
| `admins_select_self` | `onlyAdmin` | `db/members` |
| `events_public_read`, `score_actions_read`, `content_blocks_public_read`, "site media" public read | public functions without an actor | `db/events`, `db/content` |
| `posts_public_read` | `publishedPosts`, `publishedPost` filter by status | `db/content` ("never a draft") |
| tables without a rule (service role only) | `onlyServer` | `db/content`, `db/members` |

Rules that lived in the old server actions:

| Rule | Now | Proof |
|---|---|---|
| More places move the waitlist up | `updateEvent`, in the same batch; for copied weeks the action calls `promoteWaitlist` | `db/registrations`, `db/admin-actions`, `db/agent-tools` |
| Nobody blocks or deletes their own account as admin | `setBlocked`; the action for deleting | `db/members`, `db/admin-actions` |
| Who holds a seat (linked athlete, or any address, confirmed or not) can't be deleted or blocked | `deleteMember`, in the same batch; the action for blocking | `db/members`, `db/admin-actions` |
| Places of a deleted member go to the waitlist | `deleteMember` answers with the events, the action moves people up | `db/members`, `db/admin-actions` |
| Only mails Resend accepted are marked as sent | `markEventMails` | `db/event-emails` ("only marks the recipients…") |
| One-time points count once, at the price in `score_actions` | `awardOnce` | `db/points` ("counts one-time actions once") |

## Ways to sign in

| Way | Proof |
|---|---|
| Link by mail: 1 hour, once, also when clicked twice at once; ends with the next mail and with the account | `db/sign-in`, `members.spec` |
| Every address a browser takes (`mina&ben@…`): `patches/better-auth…` widens Better Auth's pattern | `db/sign-in` |
| Strava, new and known, and moved accounts | `db/sign-in`, `db/worker` |
| Strava linked to a signed-in member | `db/sign-in` |
| Address added by a Strava-only member | `db/members`, `email-verify`, `members.spec` |
| 400 days after the last visit; blocked members out at once | `db/sign-in` |
| Admin by linked athlete or confirmed address, never an invented one | `db/members`, `db/sign-in` |
| Old `sb-` cookies removed | `old-cookies` |

## Mails

All go through `src/lib/resend.ts`; while `mail` is off they stay in `mail_outbox` (`db/resend`, `db/event-mails-off`).

| Mail | Proof |
|---|---|
| Sign-in link | `login-mail`, `db/sign-in`, `members.spec` |
| Confirm a contact address | `email-verify`, `members.spec` |
| "You're in", day-before reminder, message to participants | `db/event-emails`, `event-email-content`, `members.spec` |
| Newsletter and single mails | `newsletter-template`, `db/agent-more-tools` |
| Mailboxes: write, reply, forward | `mail-format`, `db/agent-more-tools`, `agent.spec` |
| "New email" reminder, with Resend's signature checked | `db/mail-webhook` |

## Jobs

One `scheduled()` in `worker/index.ts`, one switch each; clocks only in the build of `main`. Proof: `db/worker` for all four, plus `db/event-emails` for the reminders. The old `/api/cron/…` addresses answer 404.

| Job | Before |
|---|---|
| `events`, every 15 minutes; also clears ended sign-ins and mails kept longer than 7 days | pg_cron `yrc-event-lifecycle` |
| `strava_joins`, 05:05 and 17:05 UTC | pg_cron `yrc-strava-joins` |
| `reminders`, 16:00 UTC | Vercel Cron |
| `instagram`, 04:40 UTC | Vercel Cron |

## Agent tools

| Tools | Proof |
|---|---|
| `find_members`, `list_members`, `list_events`, `get_event`, `list_event_people`, `create_event`, `update_event`, `duplicate_event`, `delete_event`, `register_member`, `cancel_registration`, `set_registration_status`, `check_in_member`, `undo_check_in`, `adjust_points`, `list_score_actions`, `set_score_action` | `db/agent-tools` |
| `list_admins`, `add_admin`, `remove_admin`, `get_community_stats`, `newsletter_overview`, `list_subscribers`, `add_subscriber`, `set_subscriber_unsubscribed`, `remove_subscriber`, `sync_subscribers`, `list_broadcasts`, `get_broadcast`, `create_broadcast_draft`, `send_broadcast`, `list_recent_emails`, `get_email_metrics`, `send_email` | `db/agent-more-tools` |
| `list_mail`, `read_mail_thread`, `send_mail`, `reply_mail`, `forward_mail`, `file_mail_thread` | `db/agent-more-tools`, `agent.spec` |
| `list_journal_posts`, `get_journal_post`, `save_journal_post`, `save_design`, `list_designs`, `publish_instagram`, `read_link_document` | `db/agent-more-tools`, `agent.spec` |

Voice notes and document reading: `agent-documents` (12 MB), `agent.spec` (4 MB through the Worker).

## Other parts

| Part | Proof |
|---|---|
| Switches: off means no request leaves the Worker | `db/resend`, `db/worker` |
| Images: the widths of before, never `w-0` | `imagekit-image` |
| Studio pictures | all 12 template and size pairs compared with the old code on 2026-12-28: identical bytes |
| Markdown without `eval` | `markdown`, `event-template` |
| `/avatar`, GPX files from R2 | `db/worker` |
| Turnstile only after a touch | `third-party-loads.spec` |
| Host rules (`noindex`, `robots.txt`) | `site`, `smoke.spec` |
| Test pages only with Cloudflare's login, and not in the build of `main` | `db/test-tools`; checked on the finished build |

## What is different on purpose

Visitors and members:
- A slow click shows no grey skeleton on public pages any more: the old page stays until the new one is there.
- The sign-in link works on any device, not only in the browser that asked for it. The account of a new address is made when the link is opened.
- A member exists from the first opened link on, no longer from the request. So the member list, the export and the public number of members don't count addresses that never confirmed.
- Public pages are cached for everybody, so they can't prolong the sign-in themselves. The "Join YRC" link in their header does: its prefetch asks `/login`. Event pages, the profile and the admin area prolong it too.
- A blocked member is out at once (before: up to an hour later).
- Leaderboards on public pages follow a check-in by hand within 5 minutes (taking one back shows at once). The home page is therefore cached for 5 minutes, not 15.
- GPX links in old mails and calendars that point at Supabase end with the move.
- `/terms` names Cloudflare instead of Vercel, Supabase and the AI providers, how long Resend keeps its logs, and until when the copy from before the move stays.

Admins:
- The Agent runs on one model at Cloudflare. The model menu, "Auto" and the "picked by" line are gone.
- The newsletter form says "Only add people who agreed to get the newsletter."
- Removing a newsletter subscriber says so when Resend didn't take part ("Removed from our database, but not at Resend: …").
- Dates that don't exist (30 February) are refused in the event form and for journal posts.
- Searching for `_` finds an underscore, not any character.
- While a switch is off, its buttons say so ("The connection to Strava is switched off.", "Uploads to the media library are switched off here.").
- The admin overview shows an error page when the database fails, not a note per card.
