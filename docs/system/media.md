# Site media and uploads: image/video slots on public pages, ImageKit uploads

## Site media (`/admin/media`, 0013)

- **Slots**: every image/video box on the public pages is a named slot in `src/lib/site-media.ts`. `SITE_MEDIA_SLOTS` holds each slot's page, label, box shape, fixed count or min/max, and built-in defaults.
- **Loading**: pages load slots with `getSlotsMedia()` (`src/lib/site-media-db.ts`) and pass them to their sections as `media`. Sections pair fixed cards with slot items by position via `withMedia`.
- **Overrides**: an admin override lives in `site_media`.
  - Public read; service-role write via `src/lib/actions/site-media.ts`, validated by `normalizeSlotItems`.
  - "Reset" deletes the override.
- **New image boxes on public pages must be added as a slot**, never hard-coded.
- Use real Yas Rise photos only (no stock). Repeating a photo across pages is fine.
- **ImageKit library**: the admin page embeds ImageKit's official Media Library widget (`imagekit-media-library-widget`, `src/components/imagekit-library.tsx`). It appears as the "ImageKit library" tab and as the per-slot "Choose" picker.
  - The ImageKit dashboard itself can't be framed (X-Frame-Options DENY).
  - The widget asks the admin to sign in to ImageKit once.
- Event media stays on each event ([events](events.md)).

## Uploads

- `MediaUploadField` / `useImageKitUpload` (`src/components/admin-media-upload.tsx`) upload straight from the browser to ImageKit.
- They use a one-time token signed by `getImageKitUploadAuth()` (`src/lib/actions/media.ts`, admin-only).
- This needs `IMAGEKIT_PUBLIC_KEY` + `IMAGEKIT_PRIVATE_KEY` (server-only).
- Event covers go to `/YRC/Events`.

## Media library folders

- `src/lib/media-folders.ts` names them: `/YRC/Agent/Uploads` (Agent chat drops, waiting to be filed), `/YRC/Events/<slug>`, `/YRC/Journal/<slug>`, `/YRC/Studio` (saved designs by month, design photos in `/YRC/Studio/photos`), `/YRC/Brand` (logos).
- Server-side library work (`src/lib/media-library.ts`, needs `IMAGEKIT_PRIVATE_KEY`): `moveFiles` / `fileUploads` move chat uploads into their place once a change is confirmed; `uploadFile` stores server-made files (Studio PNGs).
- How to render ImageKit media: [styling and images](styling-and-images.md).
