# SEO and the legal page: indexing, share cards and `/terms`

## SEO

- `src/app/sitemap.ts` lists the static pages plus every event/journal slug from the DB; `src/app/robots.ts` sits next to it.
- The canonical origin and "is this production" live in `src/lib/site.ts`.
  - Only Vercel production / yasrise.run is indexable.
  - Vercel preview deployments and local dev send `noindex` + `Disallow: /`.
  - `IS_PRODUCTION_SITE` is false on every Vercel environment except production.
- The default share card (OG image) is in the root layout; event and journal pages use their cover.

## Legal page `/terms`

- `src/app/(marketing)/terms/page.tsx` puts the Impressum, privacy policy, community terms and cookies on one page, with a table of contents.
- Anchors come from `LEGAL_SECTIONS` / `legalHref()` in `src/components/legal-sections.tsx`. The footer, login, settings and every member page link to it.
- Contact placeholders live in its `CONTACT` object (open: [legal placeholders](../backlog/07-legal-placeholders.md)).
- Bump `LAST_UPDATED` on every text change.
- Update the privacy and cookie text whenever a new service, cookie, storage key or kind of personal data is added ([privacy and cookies](privacy-and-cookies.md)).
