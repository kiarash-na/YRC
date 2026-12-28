# App structure: route groups, the proxy, Supabase clients and where code goes

Next.js 16 App Router, React 19, TypeScript. It differs from older Next.js: read the matching guide in `node_modules/next/dist/docs/` before writing code (the block at the top of [AGENTS.md](../../AGENTS.md) says so too).

- **Route groups** (`src/app/`):
  - `(marketing)` is the public site; Navbar/Footer/cookie note live in its layout.
  - `(auth)` holds login, `/profile` and `/checkin/[token]`.
  - `(admin)` holds `/admin/*`.
  - The root layout keeps only html/body/font/ImageKit.
- **Proxy**: session refresh and route gating happen in `src/proxy.ts` (Next 16 renamed middleware to proxy). Its matcher skips static files, `vendor/` and `avatar`.
- **Supabase clients**: `src/lib/supabase/{client,server,admin,public}.ts`. `admin.ts` is the service role (server-only, bypasses RLS): never import it from client components.
- **Where code goes**:
  - Server actions: `src/lib/actions/`.
  - Pure logic: `src/lib/*.ts`, unit-tested in `tests/`.
  - Route-only loaders sit next to their page (`participants-data.ts`, `members-query.ts`).
  - Shared UI: `src/components/`; shadcn primitives: `src/components/ui/`.
- **File names** are kebab-case. Next.js special files (`page.tsx`, `layout.tsx`, `route.ts`, `loading.tsx`, `not-found.tsx`, `sitemap.ts`, `robots.ts`, `proxy.ts`) keep their reserved names.
- **Error and 404 pages**:
  - `src/app/not-found.tsx` handles unknown URLs. `(marketing)/not-found.tsx` handles unknown event/journal slugs, inside the site chrome; both use `PageNotFound`. `(admin)/not-found.tsx` keeps the admin menu.
  - `src/app/error.tsx` is the error boundary; its `retry` prop is the Next 16.5 name.
  - Right after a publish one of a page's own files can be missing for a moment. `src/lib/missing-files.ts` (a small script in the root layout, and both error pages) then loads the page again, once, and stores nothing for it.
  - `src/app/global-error.tsx` covers errors in the root layout; it is styled inline because it gets no global CSS.
- **Redirects and headers** live in `next.config.ts`: security headers (HSTS only in production), the www → apex redirect, and old event slugs.
