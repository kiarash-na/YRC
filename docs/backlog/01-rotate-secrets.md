# Rotate secrets

- Strava client secret, Resend API key, and Supabase PAT were pasted in chat — treat as leaked.
- The Resend key lives in four places: Vercel, local `.env.local`, the `send-auth-email` function secret, and the Supabase Auth SMTP password (fallback sender). Rotate all four together, redeploy Vercel, then revoke the old key.
- [x] Resend API key — rotated 2026-11-14, again 2026-12-03 (all four places; production sends checked through both the auth email function and Vercel)
- [ ] Revoke the previous Resend key in Resend, and update this cloud environment's "Resend API key" network secret first
- [x] Supabase PAT — revoked 2026-11-14
- [ ] Strava client secret — SKIPPED for now (user has no Strava dashboard access currently); still leaked, must be rotated later + envs updated + redeploy
