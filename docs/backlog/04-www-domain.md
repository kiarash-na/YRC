# www.yasrise.run redirect (owner: Vercel + Cloudflare)

- `www.yasrise.run` has no DNS record yet, so it doesn't resolve. yasrise.run stays the one canonical domain.
- Vercel → project → Settings → Domains → add `www.yasrise.run` → choose "Redirect to yasrise.run" (308).
- Cloudflare → zone yasrise.run → DNS → add a CNAME record: name `www`, target `cname.vercel-dns.com` (or whatever value Vercel shows), proxy status "DNS only" (grey cloud).
- The `next.config.ts` host redirect is already deployed as a safety net. Check: `curl -sI https://www.yasrise.run/events` answers 308 with `location: https://yasrise.run/events`.
