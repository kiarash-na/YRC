# Auth and member self-service: Strava and email login, accounts, `/profile/settings`

## Login

- **Better Auth on D1** (`src/lib/auth.ts`), without passwords. All sign-in goes through the site's own addresses; Better Auth's are closed.
- **Strava OAuth** (scope `read`) is the primary login: `/auth/strava` → `/auth/callback/strava`.
  - With `?mode=link`, the same flow links a Strava athlete to the account that is already signed in (from `/profile/settings`) instead of creating a new one. If the athlete belongs to another member, the link is refused (`error=strava_taken`).
  - **`strava_tokens` is the only place for Strava's keys.** The callback writes them there before the session starts, and a renewed key is stored at once. Better Auth's `account` row holds only the athlete number.
  - While the switch `strava` is off, nothing is asked at all ([database](database.md)).
- **Joining is signing up**: every "Join YRC" CTA (navbar, footer, home and events sections) links to `/login` (`JOIN_YRC_HREF` in `src/components/join-yrc-button.tsx`), where a signed-in member goes straight on to `/profile`. There is no separate join form.
- **Link by mail** is the secondary method: `/auth/confirm?token=…`, works once, for 1 hour, on any device, and ends when a newer mail went out or the account is deleted. One mail a minute per address; Turnstile guards the form. Limits per network are wide, so a whole group can sign in from one place. `patches/better-auth@….patch` widens Better Auth's address pattern to that of browsers (`mina&ben@…`); check it when updating the package.
- **Sessions** last until 400 days after the last visit (prolonged at most once a day). Public pages come from the cache and can't do that; the prefetch of the "Join YRC" link to `/login` does, so never switch it off. A blocked member is out at once.
- **Strava never returns an email.** Such members get an invented `strava-<athlete_id>@strava.yasrise.run` address (`syntheticStravaEmail()`, `src/lib/member-account.ts`), stored as confirmed so that a later link by mail doesn't end their sign-ins. **An invented address never counts for an admin seat**, gets no mail, and is refused in the sign-in form.
- Strava-only members can add a real email in `/profile/settings` ("Email for event updates"). It works like this:
  - It sends an HMAC-signed 24 h link to `/profile/email/verify` (key: `EMAIL_VERIFY_SECRET`).
  - 1 mail a minute, 5 a day (`user.email_verify_sent_at`).
  - Once verified, it becomes their confirmed address, for signing in too.
- Never show or email placeholder addresses (`realEmail()` in `src/lib/participants.ts`).
- Every new user gets a blank `profiles` row from the trigger `user_created`.
- Cookies and their lifetimes: [privacy and cookies](privacy-and-cookies.md).
- The sign-in mail is sent by the Worker (`src/lib/login-mail.ts`) through Resend, like every other mail ([event emails](event-emails.md)).

## Member self-service (`/profile/settings`)

- A contact email for Strava-only members (above).
- "Add me to events I join on the Strava club" (`#strava`, Strava-linked members): the member's consent for the Strava join sync, saved on change. It shows the last check or the last error ([events](events.md), Strava club event joins).
- "Download my data" (`/profile/export`): JSON of their own rows, including the Strava sync state and which registrations came from a Strava join.
- "Delete my account":
  - typed confirmation; seat holders are refused (`deleteMember` in `src/db/members.ts`, in the same batch as the delete);
  - best-effort Strava deauthorization and newsletter removal;
  - freed spots go to the waitlist;
  - lands on `/login?deleted=1`.
- A link to the privacy policy.
- Members see their own points history on `/profile`, and a card inviting them into the WhatsApp community ([privacy and cookies](privacy-and-cookies.md)).

Open items: [auth hardening](../backlog/06-auth-hardening.md), [Strava profile sync](../backlog/08-strava-profile-sync.md).
