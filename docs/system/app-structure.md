# App structure: route groups, the proxy, the Worker and where code goes

Next.js 16 App Router, React 19, TypeScript, built with [vinext](https://github.com/cloudflare/vinext) for Cloudflare Workers. Next differs from older Next.js: read the matching guide in `node_modules/next/dist/docs/` before writing code (the block at the top of [AGENTS.md](../../AGENTS.md) says so too).

- **Route groups** (`src/app/`):
  - `(marketing)` is the public site; Navbar/Footer/cookie note live in its layout.
  - `(auth)` holds login, `/profile` and `/checkin/[token]`.
  - `(admin)` holds `/admin/*`.
  - The root layout keeps only html/body/font.
- **Proxy**: route gating happens in `src/proxy.ts` (Next 16 renamed middleware to proxy): it sends guests of `/profile`, `/checkin` and `/admin` to `/login?next=…` and prolongs a session. It stays away from cached public pages, so no visitor's cookie gets into the cache. Who may see what is decided by the page or action itself.
- **The Worker's entry** (`worker/index.ts`): hosts, the jobs' clock, old cookies, photos and videos (`worker/media.ts`, [site media](media.md)), and the test pages of every build but `main`; everything else goes on to vinext.
- **Who is asking**: `currentMember()` (`src/lib/current-member.ts`) and `requireAdmin()` (`src/lib/admin.ts`), asked once per request. Both give the actor that `src/db/` wants ([database](database.md)).
- **Where code goes**:
  - SQL: `src/db/`, and nowhere else.
  - Server actions: `src/lib/actions/`.
  - Pure logic: `src/lib/*.ts`, unit-tested in `tests/`.
  - Route-only loaders sit next to their page (`participants-data.ts`).
  - Shared UI: `src/components/`; shadcn primitives: `src/components/ui/`.
- **File names** are kebab-case. Next.js special files (`page.tsx`, `layout.tsx`, `route.ts`, `loading.tsx`, `not-found.tsx`, `sitemap.ts`, `robots.ts`, `proxy.ts`) keep their reserved names.
- **Error and 404 pages**:
  - `src/app/not-found.tsx` handles unknown URLs. `(marketing)/not-found.tsx` handles unknown event/journal slugs, inside the site chrome; both use `PageNotFound`. `(admin)/not-found.tsx` keeps the admin menu.
  - `src/app/error.tsx` is the error boundary; its `retry` prop is the Next 16.5 name.
  - Right after a publish one of a page's own files can be missing for a moment. `src/lib/missing-files.ts` (a small script in the root layout, and both error pages) then loads the page again, once, and stores nothing for it.
  - `src/app/global-error.tsx` covers errors in the root layout; it is styled inline because it gets no global CSS.
- **No loading screen on public pages**: `(marketing)/loading.tsx` is gone, because with it the cached page would be the skeleton. A slow click keeps the old page until the new one is there. `/admin` has one ([admin](admin.md)).
- **Redirects and headers** live in `next.config.ts`: security headers (HSTS only in production), the www → apex redirect, and old event slugs.
