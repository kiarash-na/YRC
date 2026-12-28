# Rotate secrets

- Strava client secret, Resend API key, and Supabase PAT were pasted in chat — treat as leaked.
- After the move the Resend key lives in one place, as a secret of the Worker. Until the old site is switched off it also lives in Vercel, the `send-auth-email` function and Supabase Auth's SMTP password; revoke that key once nothing uses it.
- [x] Resend API key — rotated 2026-11-14, again 2026-12-03 (all four places; production sends checked through both the auth email function and Vercel)
- [ ] Revoke the previous Resend key in Resend, and update this cloud environment's "Resend API key" network secret first
- [x] Supabase PAT — revoked 2026-11-14
- [ ] Strava client secret — SKIPPED for now (user has no Strava dashboard access currently); still leaked, must be rotated later + envs updated + redeploy
