# Site media: photo and video slots, how files are stored and served, uploads

## Site media (`/admin/media`)

- **Slots**: every image/video box on the public pages is a named slot in `src/lib/site-media.ts`. `SITE_MEDIA_SLOTS` holds each slot's page, label, box shape, fixed count or min/max, and built-in defaults.
- **Loading**: pages load slots with `getSlotsMedia()` (`src/lib/site-media-db.ts`) and pass them to their sections as `media`. Sections pair fixed cards with slot items by position via `withMedia`.
- **Overrides**: an admin override lives in `site_media`.
  - Everybody reads it; admins write it via `src/lib/actions/site-media.ts`, validated by `normalizeSlotItems`.
  - "Reset" deletes the override.
- **New image boxes on public pages must be added as a slot**, never hard-coded.
- Use real Yas Rise photos only (no stock). Repeating a photo across pages is fine.
- **The library**: the "Library" tab and the per-slot "Choose" picker (`src/components/admin-media-library.tsx`, `useMediaPicker`): folders, search by words of the path, upload into the open folder. On `/admin/media` each file also has "Copy path" and "Remove" ([taking a file down](#taking-a-file-down)).
- Event media stays on each event ([events](events.md)).

## Storage and serving

- **Bucket** `yrc-media` (`yrc-test-media` for every other build), private, no public address. The key is the decoded path without its first slash: `/YRC/Community/a%20(1).jpg` in a row is `YRC/Community/a (1).jpg`. Rows may be encoded or not; `mediaKey` (`src/lib/media.ts`) reads both.

  | Key | What |
  |---|---|
  | `YRC/…` | originals; they never leave the Worker |
  | `web/YRC/…` | a copy that is used instead of the original: a clip without its metadata, a light hero clip, a photo that is over the 20 MB Cloudflare Images reads |
  | `sizes/<size>/YRC/…` | finished sizes, made on the first request; safe to delete at any time |

- **Addresses**: `/media/<size>/<path>`, answered by `worker/media.ts` before vinext, through the Worker's own entrypoint `Media`, because only there the edge cache is on for it. Sizes: `w<width>`, `w<width>-<crop>`, `blur`, `share` (JPEG), `video`, and `design-png` / `design-jpeg` for `YRC/Studio/` only. Anything else is a 404.
- **A size is made once** (`src/lib/media-store.ts`, the `IMAGES` binding), stored and kept in Cloudflare's cache for 30 days, in a browser for one day (the edge can be cleared, a browser can't). A new original under the same name makes new ones; the edge may show the old ones until then, which is why uploads always get a new name.
- **Crops always have their shape**: nothing is enlarged, so a photo smaller than the size gives the largest crop it has room for.
- **Right after a publish** the cached entrypoint can still be the old version for about a minute. If it throws or answers 503, the new version answers itself, without the cache.
- **If a size can't be made** (the month's limit, a broken file), the most similar finished one goes out, kept for a minute only.
- **No metadata leaves**: photos go out as WebP or JPEG without EXIF, place or author. Clips (`src/lib/mp4.ts`) lose their notes, place, recording time and every track that isn't picture or sound; the length stays the same. A clip that can't be cleaned isn't sent (404); any other trouble is a 503 that nothing keeps. When we change what is taken out, raise the number in `cleanedFrom` and the copies are made again.
- **Clips** answer `Range` with 206, which Safari needs.
- Builds other than `main` draw a stand-in for a missing photo (`worker/placeholder.ts`).

## Taking a file down

`/terms` promises it. "Remove" (`removeFile` in `src/lib/media-library.ts`, admins only) asks first and works with `media_writes` off too.

- **Refused while used**: in an event, post, design, box or text (`mediaTexts`, `src/db/content.ts`), as a built-in default of a slot, or in the code (`standsInCode`; `tests/media-in-code.test.ts` keeps that list whole).
- **Deleted**: `YRC/…`, `web/YRC/…` and the file in every folder of `sizes/`; the same file in `/YRC/Agent/Uploads` if unused; with an older clip its `<name>-poster.jpg`.
- **Named in the answer, not deleted**: other folders with the same file, and the still of an uploaded clip. That has ten characters of its own (`run_<a>.mov`, `run-poster_<b>.jpg`), so it is found by the name before them, and two clips can share that.
- **Cache**: every `/media` answer carries a `Cache-Tag` (the key, percent-encoded). `Media.forget` clears them in one purge; it has to run in that entrypoint, because each has its own cache. A browser that already has the photo can keep it for a day.
- A saved design is a picture of its own: delete the design, then remove its PNG in `/YRC/Studio/<yyyy-mm>/` in the library too.
- **ImageKit**: a file from before 29 December 2026 still answers at its old public address there. Delete it at ImageKit too and clear its cache there.

By hand, if the button can't be used:

1. Take the file off every page that shows it.
2. In the bucket, delete `YRC/<path>`, `web/YRC/<path>` and `sizes/<size>/YRC/<path>` for every folder under `sizes/`; for a clip also its still, `<name>-poster.jpg` or `<name>-poster_<ten characters>.jpg`, in the same places. Look in `YRC/Agent/Uploads/` for the same name.
3. Delete a file from before 29 December 2026 at ImageKit too, and clear its cache there.
4. Publish the site again: each version starts with an empty cache.

## Uploads

- `useMediaUpload` (`src/components/admin-media-upload.tsx`) sends the file to `PUT /api/media`: admins only, from our own origin, and only with the switch `media_writes` on ([database](database.md)).
- The server goes by the content, not by the name or the ending (`fileKind`): JPEG, PNG, GIF, WebP, HEIC, MP4, MOV. The stored name is a safe version of the old one plus ten random characters. A photo is tried at once in two sizes, a clip is cleaned at once; what can't be used isn't kept.
- **Limits**: 20 MB per photo, 100 MB per clip. In the browser (`src/lib/video-shrink.ts`) a larger photo is made smaller first, and a clip over 40 MB, in H.265 or in WebM is re-encoded with WebCodecs (`mediabunny`, loaded only then) to H.264 MP4, at most 1080p (`shrinkPlan`). The button shows "Shrinking … %". If the browser can't, the message says why; a clip that then goes up in H.265 comes with a warning, and the home page's reel refuses it, also from the library (`clipCodec`).
- Event covers go to `/YRC/Events`.
- The path fields (`MediaUploadField` in `src/components/admin-media-field.tsx`, the event gallery, the journal's highlights) have a "Choose" button that opens the library.

## Media library folders

- `src/lib/media-folders.ts` names them: `/YRC/Agent/Uploads` (Agent chat drops), `/YRC/Events/<slug>`, `/YRC/Journal/<slug>`, `/YRC/Studio` (saved designs by month, design photos in `/YRC/Studio/photos`), `/YRC/Brand` (logos).
- Server-side library work (`src/lib/media-library.ts`): `fileUploads` copies chat uploads into their place when a change is confirmed; the chat's copy stays, so the same photo can go into a post, then a design, then a story. `uploadFile` stores server-made files (Studio PNGs).
- How to show media on a page: [styling and images](styling-and-images.md).
