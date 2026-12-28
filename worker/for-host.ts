import { isRealSite } from "@/lib/real-site";

/**
 * What depends on the address, set after the cache: the page cache doesn't
 * know the host, workers.dev and yasrise.run share one copy of each page.
 */
export function forHost(request: Request, response: Response, build?: string): Response {
  const { hostname, pathname } = new URL(request.url);
  if (isRealSite(hostname, build)) return response;
  if (pathname === "/robots.txt" && response.ok) {
    return new Response("User-Agent: *\nDisallow: /\n", {
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" },
    });
  }
  const marked = new Response(response.body, response);
  marked.headers.set("X-Robots-Tag", "noindex");
  return marked;
}
