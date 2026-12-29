# Studio, brand and journal: designs from code templates, the brand guideline, journal drafts

## Brand (`/admin/brand`)

- One source: `src/lib/brand.ts` (client-safe). Colours (Ink `#181818`, Paper, one accent: YRC yellow `#ffcc04`), type (Mansalva for hand-marker titles, Poppins for information), layout (1080 px canvas, 90 px margins, meta row, footer, story safe zones), the pieces (chevron, hollow title, pill, sun badge…), voice, do's and don'ts, hashtags. The page renders it with the four template examples; the Agent gets it as `brandBrief()` in its prompt.
- The look mixes the Canva running-club template it started from with the site's own identity. Canva's fonts and pictures are never committed (the repo is public); the free stand-ins and their licences are in `src/assets/fonts/` (README there). The chevron is also drawn in code (`Chevron` in `render.tsx`).
- Mansalva is loaded on admin pages only (`src/components/brand-fonts.ts`, next/font/local).

## Studio (`/admin/studio`)

- **Designs are data**: a `DesignSpec` (`src/lib/studio/spec.ts`, client-safe, unit-tested) is a template plus a few fields. Templates: `photo-title` (a run photo + hollow title + #number + "YRC Munich × Partner"; the feed's raw look), `event-poster` (the one poster per event), `lineup`, `announcement`. Sizes: post 4:5, story 9:16, square. `normalizeSpec` checks every field (photos must be library paths of images; videos are refused).
- **Drawing**: `src/lib/studio/render.tsx` (server-only) draws a spec with `next/og` (Satori + Resvg) from the brand: fonts from `src/assets/fonts`, built into the code with `?inline` because a Worker has no files; `vite.config.ts` keeps Next's own copy of the engine, because the newer one spaces the letters differently, grain and glows as SVG/gradients, photos from the media library cropped to the format (`forDesign`, handed over as data because Satori can't read the bucket). Satori gotchas: fully transparent text isn't drawn (hollow titles use an almost-clear fill plus a stroke); no `inset`; components returning fragments lay out in a row (wrap them).
- **Preview route**: `GET /admin/studio/render?spec=<base64url>` (admin-only, `&download=1` for a file). The editor (`src/components/admin-studio.tsx`) and the Agent's design cards load it.
- **Saving** (`src/lib/studio/designs.ts`): render → upload the PNG to `/YRC/Studio/<yyyy-mm>/` (`uploadFile`, `src/lib/media-library.ts`) → a `studio_designs` row with the spec, caption (≤ 2,200 characters, ≤ 30 hashtags), event and Instagram state. A chat photo used by a design is copied to `/YRC/Studio/photos` after the render. "Edit a copy" reopens the spec; removing a design keeps the image in the media library.
- **Instagram**: each saved design can be posted to the feed (with its caption) or as a story once Instagram is connected ([instagram](instagram.md)).

## Journal (`/admin/journal`)

- List (drafts and published) and an editor at `/admin/journal/<id>` or `/new`: title, slug, date, author, excerpt, cover (upload to `/YRC/Journal/<slug>`), Markdown body, tags, the event, highlights. "Save draft" / "Publish" (or "Unpublish"); a preview of the saved body uses the public page's renderer (`markdownOnly`).
- `posts.status`: the public pages read only published posts (`publishedPosts`, `src/db/content.ts`), so drafts never leak; `posts.event_id` links a post to its event. Code: `src/lib/journal-admin.ts` (server-only; validation in `journalFields`, unit-tested), actions in `src/lib/actions/journal.ts`. Saving revalidates `/journal`, the post and the sitemap.

## Agent tools

`src/lib/agent/tools-content.ts`: `list_journal_posts`, `get_journal_post`, `save_journal_post` (a `JournalPreview` card), `save_design` (a `DesignPreview` card with the rendered image), `list_designs`, `publish_instagram` (an `InstagramPreview` card; only when connected), `read_link_document`. The prompt's "Journal posts and social media" section says how a voice note becomes a post, a poster and stories ([admin agent](admin-agent.md)).

In e2e test mode journal and design writes are checked but never sent, and Instagram counts as not connected.
