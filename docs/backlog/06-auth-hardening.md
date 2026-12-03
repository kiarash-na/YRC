# Auth hardening (owner, Supabase dashboard)

- Turn on CAPTCHA (Auth → Attack Protection) and leaked-password protection; both are off.
- Make sure email+password sign-up is off (the site only uses Strava and magic links), so nobody can pre-register someone else's address with a password.
- Synthetic Strava emails (`strava-<id>@strava.yasrise.run`) can still be claimed through the public Auth API, which would block that athlete's first Strava login. The site's own login form already refuses them. The fix is a "Before user created" Auth hook that rejects that domain unless the service role creates the user.
- Blocking a member bans the account, but their current session lasts until its access token expires (up to about an hour).
- `admin_members()` flags 5 profiles as admins for 3 seats (a seat matches by Strava id OR email, and some people have two accounts). Check that each match is meant.
