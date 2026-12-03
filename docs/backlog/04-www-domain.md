# www.yasrise.run redirect (owner: Cloudflare DNS)

- Vercel already redirects `www.yasrise.run` to `https://yasrise.run` (checked 2026-12-03: a request with that host gets a 307 from Vercel). But `www` has no DNS record (NXDOMAIN), so browsers never get there.
- Cloudflare → zone yasrise.run → DNS → add a CNAME record: name `www`, target `cname.vercel-dns.com` (or the value Vercel → Domains shows for www), proxy status "DNS only" (grey cloud).
- Optional: in Vercel → Domains → `www.yasrise.run` → Edit, change the redirect from 307 to 308 (permanent), so search engines treat yasrise.run as the only address.
- `next.config.ts` also redirects the www host (308) as a safety net. Check: `curl -sI https://www.yasrise.run/events` answers 307/308 with `location: https://yasrise.run/events`.
