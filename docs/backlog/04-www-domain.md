# www.yasrise.run redirect (owner: Cloudflare)

- `www` has no DNS record, so browsers never get to the site.
- Add `www.yasrise.run` as a second custom domain of the Worker `yrc` (or a redirect rule in the zone). `next.config.ts` then answers 308 to `https://yasrise.run`.
- Check: `curl -sI https://www.yasrise.run/events` answers 308 with `location: https://yasrise.run/events`.
