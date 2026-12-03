# Mobile: both sides, non-negotiable

Most visitors and admins are on a phone. **The public site is mobile-first; the admin and member pages must be just as good on a phone**, because admins run events from the start line. Every UI change is checked at 360 px and 390 px wide (plus desktop) before it ships:

- No sideways scroll, nothing overlapping, nothing cut off that matters. When the full value is needed, long names, emails and keys wrap with `[overflow-wrap:anywhere]` instead of `truncate`.
- Rows that sit side by side on desktop stack on phones (`flex-col sm:flex-row`). A fixed-width/`shrink-0` block next to text is the usual cause of overlap.
- Touch targets are at least 44 px.
  - Admin pages (`.yrc-admin`) and member pages (`.yrc-member`, the `(auth)` layout) get this from the `pointer: coarse` rule in `globals.css`, for every `Button`/`Input`/select/menu item. Don't fight it.
  - Plain links and custom controls use `min-h-11 … md:min-h-0` or `h-11 sm:h-8`.
- Navigation never hides sections in a sideways strip. The admin uses `AdminMobileBar` (a sticky bar plus a Menu with every section, `src/components/admin-sidebar.tsx`).
- `e2e/smoke.spec.ts` checks public pages for sideways scroll at 390 px, and admin pages at 360 px (including the Menu). Look at screenshots for the rest: overlaps don't show up as overflow.
