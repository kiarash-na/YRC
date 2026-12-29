# SEO and the legal page: indexing, share cards and `/terms`

## SEO

- `src/app/sitemap.ts` lists the static pages plus every event/journal slug from the DB; `src/app/robots.ts` sits next to it.
- The canonical origin and "is this production" live in `src/lib/site.ts`.
  - Only the build of `main`, and only on the host yasrise.run, is indexable.
  - Every other host gets `X-Robots-Tag: noindex` and a `robots.txt` with `Disallow: /`. Both are set in the Worker's entry (`worker/for-host.ts`), after the page cache, which doesn't know the host.
- The default share card (OG image) is in the root layout; event and journal pages use their cover.

## Legal page `/terms`

- `src/app/(marketing)/terms/page.tsx` puts the Impressum, privacy policy, community terms and cookies on one page, with a table of contents.
- Anchors come from `LEGAL_SECTIONS` / `legalHref()` in `src/components/legal-sections.tsx`. The footer, login, settings and every member page link to it.
- **Contact facts** (street, postcode and city, email, phone) belong to a private person and this repo is public, so they are never in the code. The page reads them from the content block `legal.contact`, one item with `street`, `city`, `email` and `phone`. A missing fact shows its `[placeholder]`; an empty `phone` (`""`) drops the phone line. Enter them in the database's console in Cloudflare; the page shows them within 15 minutes:

  ```sql
  INSERT INTO content_blocks (key, items)
  VALUES ('legal.contact', '[{"street":"…","city":"…","email":"…","phone":"…"}]')
  ON CONFLICT (key) DO UPDATE SET items = excluded.items;
  ```
- The other open facts (`RETENTION`) are constants in the page ([legal placeholders](../backlog/07-legal-placeholders.md)).
- "Our former database" and "Our former media storage" (How long we keep data) name the copies from before the move and the day they are deleted, `FORMER_COPIES_GONE_BY` and `FORMER_MEDIA_GONE_BY` (ImageKit; `null` promises no day). Take the items out once the copies at Supabase, in the R2 archive and at ImageKit are deleted. With ImageKit closed, its sentence in the "Remove" dialog (`src/components/admin-media-library.tsx`) and its steps in [taking a file down](media.md#taking-a-file-down) go too.
- `tests/db/terms.test.ts` guards the sections, the cookie list, the contact facts and that no former service is named elsewhere.
- Bump `LAST_UPDATED` on every text change.
- Update the privacy and cookie text whenever a new service, cookie, storage key or kind of personal data is added ([privacy and cookies](privacy-and-cookies.md)).
