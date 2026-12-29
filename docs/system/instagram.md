# Instagram: connecting @yrc_munich and posting from the dashboard

- **API**: Instagram API with Instagram Login (graph.instagram.com, `v27.0`), no Facebook Page needed. The account must be a professional (business or creator) account. Code: `src/lib/instagram.ts` (server-only).
- **Meta app setup** (owner to-do: [instagram setup](../backlog/02-instagram-setup.md)): a Meta app with the "Instagram API with Instagram login" product, the account added as an Instagram tester (standard access needs no App Review for the app owner's own account), and these URLs:
  - OAuth redirect URI: `https://yasrise.run/admin/studio/instagram/callback`
  - Deauthorize callback: `https://yasrise.run/api/instagram/deauthorize`
  - Data deletion request: `https://yasrise.run/api/instagram/data-deletion`
  - Env (secrets of the Cloudflare Worker): `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`. Until both are set, `/admin/studio` shows these steps instead of "Connect".
- **Connect**: `/admin/studio/instagram/connect` (admin-only) sends the admin to Instagram's consent screen with the scopes `instagram_business_basic`, `…_content_publish`, `…_manage_comments`, `…_manage_insights`. The `state` is an HMAC of the admin's user id and a timestamp (15 minutes), so no cookie is set. The callback swaps the code for a short token, then a 60-day token, reads the account (`/me`) and stores it in `instagram_connection` (one row, read by the server only).
- **Refresh**: the daily job `instagram` (04:40 UTC, [database](database.md)) renews the token once it is a week old; an expired token shows on the Studio card and in the logs (connect again).
- **Publishing** (`publishImage`): the design's address as JPEG (`/media/design-jpeg/…`, which Meta fetches from us) → `POST /<ig-user>/media` (with caption for the feed, `media_type=STORIES` for a story) → poll `status_code` until FINISHED (≈ 30 s max) → `media_publish` → the permalink. Feed images must be 4:5 to 1.91:1, so story-format designs go out as stories only. Meta allows 50 posts per rolling 24 hours (`content_publishing_limit`). The design row records `instagram_media_id` and `posted_at`.
- **Meta's callbacks** verify `signed_request` (HMAC-SHA256 with the app secret) and drop the stored connection; the data deletion one answers with a confirmation code and a link to `/terms#privacy`.
- **Where it is used**: the Studio's design cards ("Post", "Story") and the Agent's `publish_instagram` tool, which always shows the image and caption first. Not yet: carousels, reels, comments and insights (the scopes are already asked for).
