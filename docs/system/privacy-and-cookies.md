# Privacy and cookies: no consent banner, nothing third-party before a click

The public site needs no consent banner, and it must stay that way.

- **The cookie note** (`src/components/cookie-notice.tsx`) is informational and links to `/terms#cookies`. It is shown only in the marketing layout, at the bottom left, and stores `yrc-cookie-notice` in localStorage.
- **No third-party script, iframe or asset loads before a user action.**
  - The only exceptions are these processors:
    - Vercel;
    - ImageKit;
    - Supabase (the "places left" call on upcoming event pages);
    - CARTO: the route-map basemap, mounted when the map comes near. Optional key `NEXT_PUBLIC_CARTO_BASEMAPS_KEY`; keep the attribution.
  - The Tally embed loads on the first Join click (`TallyOnDemand`).
  - The MapLibre worker is self-hosted from `public/vendor/` (`scripts/vendor-maplibre-worker.mjs`, run by `dev`/`build`; the output is gitignored).
- **Member photos** go through `/avatar` (`src/app/avatar/route.ts`, sources in `AVATAR_SOURCES`, `src/lib/avatar.ts`) and are never hot-linked. `AvatarImage` does this by itself.
- **Auth cookies** are strictly necessary and appear only when someone signs in. The PKCE verifier an email link needs is capped to the link's 1 h lifetime and deleted once signed in (`src/lib/supabase/cookie-policy.ts`; `EMAIL_LINK_TTL_SECONDS` must match Supabase's email OTP expiry).
- **Keeping the policy in sync**: every new cookie, storage key or third-party load updates `/terms#cookies` and the privacy section in the same change ([SEO and legal](seo-and-legal.md)). `e2e/third-party-loads.spec.ts` guards the list.
- **If something needs consent** (analytics, cookie-setting embeds, newsletter open/click tracking), replace the note with a real consent banner. It needs equal Accept and Reject on the first layer, and nothing may load before consent.
