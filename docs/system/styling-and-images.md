# Styling and images: the `cn` helper, photos and videos

## Class merging (`cn`)

- Always `import { cn } from "@/lib/utils"`, never from the `cn` package directly. ESLint `no-restricted-imports` enforces this.
- The project `cn` registers the custom type scale (`text-hero`, `text-display`, `text-h1`…`text-caption`) as font-size. The stock merger treats them as colors and silently drops the size when a `text-<color>` follows.
- `shadcn add` writes `from "cn"`: rewrite the import after adding a component.
- New `--text-*` tokens in `globals.css` must be added to `src/lib/utils.ts` too.

## Photos and videos

- Always use `Image`/`Video` from `@/components/media` with a library path as `src` (`/YRC/…`). Never raw `<img>`/`<video>`. How the files are served: [site media](media.md).
- Always set explicit `width`/`height`, or `fill`, to prevent layout shift (CLS), and `sizes` that say how wide the picture really is: the browser picks from the srcset by it.
- **Sizes are a closed list**: `WIDTHS` and `CROPS` in `src/lib/media.ts`. Everything else is a 404. A new width or crop makes a new file of every photo that uses it, and only 5,000 a month are free for all our projects together, so add one only when a page really needs it.
- `crop="4x5"` cuts a photo around its most interesting part. Where the automatic choice cuts badly, `KEEP` in `src/lib/media-store.ts` holds a fixed point.
- Lazy loading is the default; use `loading="eager"` or `priority` only for above-the-fold/LCP images. Large ones show `blurUrl` as a background until they have loaded.
- Outside of components: `pictureUrl` (one address), `shareUrl` (link previews, JPEG), `videoUrl`.
- Videos: `preload="none"` plus a poster (see [motion and video](motion-and-video.md)).
- Image boxes on public pages are slots: see [site media](media.md).
