# Styling and images: the `cn` helper and ImageKit media

## Class merging (`cn`)

- Always `import { cn } from "@/lib/utils"`, never from the `cn` package directly. ESLint `no-restricted-imports` enforces this.
- The project `cn` registers the custom type scale (`text-hero`, `text-display`, `text-h1`…`text-caption`) as font-size. The stock merger treats them as colors and silently drops the size when a `text-<color>` follows.
- `shadcn add` writes `from "cn"`: rewrite the import after adding a component.
- New `--text-*` tokens in `globals.css` must be added to `src/lib/utils.ts` too.

## Images (ImageKit)

- Always use `Image`/`Video` from `@/components/imagekit` for ImageKit-hosted assets (drop-in replacements for `next/image` / `<video>`). Never raw `<img>`/`<video>`.
- `urlEndpoint` comes from the provider in the root layout; never pass it per-component unless overriding.
- Keep `responsive` at its default `true` so the srcset is generated for you. Always set explicit `width`/`height` (or `fill`) to prevent layout shift (CLS).
- Lazy loading is the default; use `loading="eager"` or `priority` only for above-the-fold/LCP images.
- For hero/LCP images use the official LQIP pattern: `buildSrc` with `transformation: [{ quality: 10, blur: 90 }]` as a background-image placeholder, cleared in `onLoad`.
- Never hardcode output format (`f-*`) or quality. Automatic format conversion (AVIF/WebP via the Accept header) and the default quality of 80 are already optimal per the ImageKit docs. Use `transformation` only for sizing/cropping.
- No query strings in `src`; use the `queryParameters` prop. `src` is a relative path against the urlEndpoint.
- Videos: `preload="none"` plus a poster (see [motion and video](motion-and-video.md) for which poster to use).
- Image boxes on public pages are slots: see [site media](media.md).
