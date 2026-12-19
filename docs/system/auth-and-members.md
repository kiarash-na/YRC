# Auth and member self-service: Strava and email login, accounts, `/profile/settings`

## Login

- **Strava OAuth** (scope `read`) is the primary login: `/auth/strava` → `/auth/callback/strava` → `/auth/confirm`.
  - With `?mode=link`, the same flow links a Strava athlete to the account that is already signed in (from `/profile/settings`) instead of creating a new one. If the athlete belongs to another member, the link is refused (`error=strava_taken`).
- **Joining is signing up**: every "Join YRC" CTA (navbar, footer, home and events sections) links to `/login` (`JOIN_YRC_HREF` in `src/components/join-yrc-button.tsx`), where a signed-in member goes straight on to `/profile`. There is no separate join form (the old Tally form was removed in Dec 2026).
- **Email magic link** (`signInWithOtp`, PKCE) is the secondary method. Both paths land on `/auth/confirm`, which handles both the `code` exchange and `token_hash` verify.
- **Strava never returns an email.**
  - Strava auth users get a synthetic `strava-<athlete_id>@strava.yasrise.run` email (`syntheticStravaEmail()`, `src/lib/member-account.ts`).
  - An existing member's Strava login uses the account's CURRENT auth email (`stravaSessionEmail`).
  - The magic link the Strava login creates for itself carries `via=strava-login` in `redirectTo`, so the `send-auth-email` hook never mails it.
- Strava-only members can add a real email in `/profile/settings` ("Email for event updates"). It works like this:
  - It sends an HMAC-signed 24 h link to `/profile/email/verify`. The key is `EMAIL_VERIFY_SECRET`, or one derived from the service-role key.
  - It is rate-limited via `app_metadata`.
  - Once verified, it becomes their confirmed auth email.
- Never show or email placeholder addresses (`realEmail()` in `src/lib/participants.ts`).
- Every new auth user gets a blank `profiles` row via the `on_auth_user_created` trigger.
- Session refresh and route gating: `src/proxy.ts` ([app structure](app-structure.md)). Cookie lifetimes: [privacy and cookies](privacy-and-cookies.md).

## Auth emails

- Transactional auth email is branded React Email, rendered by the `send-auth-email` edge function via the Supabase "Send Email" auth hook + the Resend API.
- The hook is LIVE (setup in [supabase/README.md](../../supabase/README.md)). The Resend SMTP config remains in Supabase Auth only as a fallback.
- When editing the function:
  - The bundler requires the classic JSX transform (`"jsx": "react"` in deno.json): `react-jsx` causes BOOT_ERROR.
  - Every response must be JSON: the hook rejects other content-types.

## Member self-service (`/profile/settings`)

- A contact email for Strava-only members (above).
- "Add me to events I join on the Strava club" (`#strava`, Strava-linked members): the member's consent for the Strava join sync, saved on change. It shows the last check or the last error ([events](events.md), Strava club event joins).
- "Download my data" (`/profile/export`): JSON of their own rows, including the Strava sync state and which registrations came from a Strava join.
- "Delete my account":
  - typed confirmation; seat holders are refused;
  - best-effort Strava deauthorization and newsletter removal;
  - freed spots go to the waitlist;
  - lands on `/login?deleted=1`.
- A link to the privacy policy.
- Members see their own points history on `/profile`, and a card inviting them into the WhatsApp community ([privacy and cookies](privacy-and-cookies.md)).

Open items: [auth hardening](../backlog/06-auth-hardening.md), [Strava profile sync](../backlog/08-strava-profile-sync.md).
