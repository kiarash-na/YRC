# Motion and video: the primitives to use and the autoplay rule

All motion is slow, subtle and gated on `prefers-reduced-motion`, except video autoplay (below). See the "Motion" notes in `globals.css`. Use the existing primitives instead of new libraries:

- **Page motion**:
  - `.yrc-hero-in`: CSS load-in for above-the-fold page heroes; stagger it with an inline `animationDelay`.
  - `<Reveal>` (`@/components/reveal`) for everything below the fold; sections are wrapped at page level. `<Reveal className="yrc-stagger …">` makes its direct children arrive one by one (card grids).
- **Accents**:
  - `.yrc-drift` (slow breathing zoom) on large hero images.
  - `.yrc-lift` on cards.
  - `.yrc-live-dot` for "next/live" accents.
  - `.yrc-tick` on success check icons.
  - `<CountUp>` for scoreboard numbers.
  - `.yrc-read-progress` on articles.
- **Cover morph**: covers morph between card and detail page via React `<ViewTransition name="event-cover-<slug>" | "post-cover-<slug>" share="yrc-morph" default="none">`. A name must appear once per page, which is why `PostCard` only morphs with the `morph` prop.

## Video

**Every video autoplays, muted, for every visitor.** This is a site decision and includes reduced-motion and Save-Data visitors.

- **Where it applies**:
  - the hero reel;
  - the home next-event box (`EventSlideshow`; clips play to their end);
  - the event-page slideshow;
  - event gallery cards (every card at least half on screen plays);
  - `<AmbientVideo>` clips.
- **How each video behaves**:
  - It plays only while on screen.
  - It always has a pause toggle (WCAG 2.2.2).
  - Set `el.muted = true` before `play()` (iOS).
  - Browsers that block autoplay outright (iOS Low Power Mode) keep the poster.
- **Decorative/ambient clips** use `<AmbientVideo>` (`@/components/ambient-video`): muted loop, image poster underneath, pause toggle (`controls` for content clips).
- **Serving and posters**: videos are served with `ORIGINAL_VIDEO` (`tr=orig-true`), and posters are real images.
  - Why: the ImageKit video-transformation quota ran out in Nov 2026 and `ik-thumbnail.jpg` failed then.
  - Since the Dec reset it works again: the Events "Training process" clip uses `IMG_2484.MP4/ik-thumbnail.jpg` as its still.
  - Prefer real images for new posters.
- **Known clips**:
  - **Hero background reel** (`useHeroReel`, `src/lib/use-hero-reel.ts`):
    - Four clips in `/YRC/Home/hf_2026*.mp4`: the 1168×768 golden-hour clip plus three 1920×1080 clips from 2026-12-02.
    - It plays 4 s of each via start/end marks and crossfades them in a loop.
    - The new originals are HEVC with an audio track, so the hero serves them with `HERO_VIDEO` (`tr=vc-h264,ac-none`: H.264, no audio; about 0.5–1.5 MB each). It falls back to the original for a clip whose transform fails.
    - Video transforms work again since the Dec 2026 quota reset. ImageKit may answer 302/500 for about a minute while it first generates a variant.
  - `/YRC/19538560-uhd_3840_2160_24fps.mp4`: the old hero clip, 4K landscape, about 47 MB, unused.
  - `/YRC/Community/IMG_2483.MP4` and `IMG_2484.MP4`: portrait balance-board drills, 576×1024. Use them in 3:4 / 4:5 slots.
