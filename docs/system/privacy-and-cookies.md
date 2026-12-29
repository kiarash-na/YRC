# Privacy and cookies: no consent banner, nothing third-party before a click

The public site needs no consent banner, and it must stay that way.

- **The cookie note** (`src/components/cookie-notice.tsx`) is informational and links to `/terms#cookies`. It is shown only in the marketing layout, at the bottom left, and stores `yrc-cookie-notice` in localStorage.
- **No third-party script, iframe or asset loads before a user action.**
  - The only exceptions are these processors:
    - Cloudflare, our host, photos and videos included. The "places left" call of event pages goes to our own Worker (`/api/registrations`);
    - CARTO: the route-map basemap, mounted when the map comes near. Optional key `NEXT_PUBLIC_CARTO_BASEMAPS_KEY`; keep the attribution.
  - **Cloudflare Turnstile** (the bot check) guards every form that sends a mail to an address somebody types, and the newsletter form. Its script loads only when somebody touches such a form, and it shows itself only when it needs a click (`appearance: "interaction-only"`). The answer is checked on the server.
  - The MapLibre worker is self-hosted from `public/vendor/` (`scripts/vendor-maplibre-worker.mjs`, run by `dev`/`build`; the output is gitignored).
- **Outbound links** (Instagram, Strava, the WhatsApp community) are plain links: nothing loads before a click.
  - The WhatsApp invite lives once, in `WHATSAPP_COMMUNITY_URL` (`src/lib/whatsapp.ts`). Link to it only through `src/components/whatsapp-community.tsx`: `WhatsAppButton` (also "Contact organiser" on event pages), `WhatsAppCommunityCard` (event page, `/profile`) and `WhatsAppCommunitySection` (`/community`). The footer and the menu list it next to Instagram and Strava.
  - It stays on brand: a black or outline YRC button with the WhatsApp mark, the card's icon on YRC yellow; never WhatsApp green.
- **Member photos** go through `/avatar` (`src/app/avatar/route.ts`, sources in `AVATAR_SOURCES`, `src/lib/avatar.ts`) and are never hot-linked. `AvatarImage` does this by itself.
- **Admin area**: `/admin/*` allows the microphone for the Agent's voice notes (`Permissions-Policy` in `next.config.ts`; the browser asks first). Incoming email is shown with remote images blocked until the admin clicks "Show images". Connecting Instagram sets no cookie (the OAuth state is signed). None of this touches the public pages.
- **Auth cookies** are strictly necessary and appear only when someone signs in.
  - `__Secure-yrc.session_token` keeps a member signed in until 400 days after the last visit (`yrc.session_token` on plain http). An email link needs no cookie, so it works on any device.
  - Three `strava_…` cookies live for at most 10 minutes, during a Strava sign-in.
  - Old `sb-…` cookies from before the move are deleted when a browser still sends them (`worker/old-cookies.ts`).
- **Cloudflare's own cookies**: `cf_clearance` only when the firewall asks for a check. Bot Fight Mode stays off: it would set `__cf_bm` for every visitor, and `/terms#cookies` doesn't name it.
- **Keeping the policy in sync**: every new cookie, storage key or third-party load updates `/terms#cookies` and the privacy section in the same change ([SEO and legal](seo-and-legal.md)). `e2e/third-party-loads.spec.ts` guards the list.
- **If something needs consent** (analytics, cookie-setting embeds, newsletter open/click tracking), replace the note with a real consent banner. It needs equal Accept and Reject on the first layer, and nothing may load before consent.
