# Legal page placeholders and processor paperwork (owner)

- Enter street, city, email and phone in the database ([SEO and legal](../system/seo-and-legal.md) has the statement), and fill `RETENTION.imagekitLogs` and `IMAGEKIT_REGION` in `src/app/(marketing)/terms/page.tsx`, then bump `LAST_UPDATED` ([SEO and legal](../system/seo-and-legal.md)).
- Confirm the day in `FORMER_DATABASE_GONE_BY`, delete the copies from before the move (Supabase, R2 archive) by then, and take the item out of the page.
- Sign data processing agreements (DPAs) with ImageKit, Resend and CARTO (Cloudflare's is part of its terms), and check their EU-US Data Privacy Framework listings.
- Name the right supervisory authority (BayLDA only if the operator is in Bavaria).
- The newsletter is single opt-in. German practice expects double opt-in.
