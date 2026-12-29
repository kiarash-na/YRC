# Legal page placeholders and processor paperwork (owner)

- Enter street, city, email and phone in the database ([SEO and legal](../system/seo-and-legal.md) has the statement) and check the rest of `src/app/(marketing)/terms/page.tsx`, then bump `LAST_UPDATED` ([SEO and legal](../system/seo-and-legal.md)).
- Confirm the day in `FORMER_COPIES_GONE_BY`, name one for ImageKit in `FORMER_MEDIA_GONE_BY` (none is promised so far), delete the copies from before the move (Supabase, R2 archive, ImageKit) by then, and take the two "former" items out of the page. Only the files the site uses were copied to `yrc-media`: look through the rest at ImageKit before anything is deleted there.
- Sign data processing agreements (DPAs) with Resend and CARTO (Cloudflare's is part of its terms), and check their EU-US Data Privacy Framework listings.
- ImageKit: whether its data processing agreement was ever confirmed as signed, and in which region it stores the copies, is unknown; `/terms` says neither.
- Name the right supervisory authority (BayLDA only if the operator is in Bavaria).
- The newsletter is single opt-in. German practice expects double opt-in.
