# Tally join form removed, WhatsApp community added

Shipped 2026-12-04.

- **Tally is gone.** Sign-up is the member account itself, so every former Tally trigger now links to `/login` (`JOIN_YRC_HREF`, [auth and members](../system/auth-and-members.md)): the footer's Join YRC link and button, home "Start your journey", and the strength/mobility rows and camp cards on `/events`. Deleted `src/lib/tally.ts` and `src/components/tally-on-demand.tsx` (the on-click script loader in the marketing layout).
- The cookie note no longer says "the Join form loads only when you open it" (`src/components/cookie-notice.tsx`).
- `/terms`: the "Join form" privacy section, the Tally processor entry, the Sentry and Google Fonts transfer entries (both came only with Tally's form page), the retention line and the cookies-page item are removed; a short "WhatsApp community" note replaces the privacy section. `LAST_UPDATED` is 4 December 2026.
- **WhatsApp community** (one invite link, `src/lib/whatsapp.ts`; components in `src/components/whatsapp-community.tsx`, see [privacy and cookies](../system/privacy-and-cookies.md)):
  - event page: "Contact organiser" next to Add to calendar in the aside, and a small card under the slideshow, kept away from Register on purpose ([events](../system/events.md));
  - `/community`: a "Join us on WhatsApp" section before the Strava club;
  - `/profile`: the card under the member's profile card;
  - `/events` international section: its "Join the Community" button opens the WhatsApp community;
  - footer and menu: a WhatsApp link next to Instagram and Strava.
- Gotcha: the label is "Contact organiser" (British spelling, as in the rest of the site's copy).
- e2e: the Tally popup tests became link tests in `e2e/third-party-loads.spec.ts`; `whatsapp.com` / `whatsapp.net` joined the never-before-a-click hosts.
