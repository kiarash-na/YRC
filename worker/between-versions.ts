/**
 * While a new version spreads (up to one and a half minutes), the part of vinext
 * that holds cached pages can still be the old version. vinext then answers an
 * empty 503 on purpose (cloudflare/vinext issue 3623). Waiting doesn't help, so
 * the page is made a second time by this version itself, without the cache.
 * Can go when the framework solves it.
 */
type Stage = { fetch(request: Request): Promise<Response> }
type StageClass = { prototype: Stage }
type StageFactory = (options: { props: unknown }) => Stage & Partial<Record<"purge" | "invalidate", unknown>>

const CACHED_STAGE = "VinextCachedResponse"

/** The same context, but the cached part is the class of this version. */
export function withOwnStage(ctx: ExecutionContext, env: unknown, ownClass: StageClass): ExecutionContext {
  const base = {
    props: ctx.props,
    cache: ctx.cache,
    waitUntil: (promise: Promise<unknown>) => ctx.waitUntil(promise),
    passThroughOnException: () => ctx.passThroughOnException(),
  }
  const real = ctx.exports as unknown as Record<string, unknown>
  const own: StageFactory = ({ props }) => {
    const entrypoint = () => (real[CACHED_STAGE] as StageFactory)({ props }) as unknown as CacheContext
    return {
      fetch: (request) =>
        ownClass.prototype.fetch.call({ ctx: { ...base, exports: real, props }, env }, request),
      // The cache itself still belongs to the real part.
      purge: (options: CachePurgeOptions) => entrypoint().purge(options),
    }
  }
  const exports = new Proxy(real, {
    get: (target, name) => (name === CACHED_STAGE ? own : Reflect.get(target, name)),
  })
  return { ...base, exports } as unknown as ExecutionContext
}

// The brand's black and yellow (--yrc-accent in globals.css).
const PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="4"><title>One moment — YRC</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0a0a;color:#fafafa;font-family:Poppins,ui-sans-serif,system-ui,sans-serif;font-size:16px">
<p style="padding:24px;text-align:center"><span style="color:#ffcc04;font-weight:700">YAS RISE</span><br><br>We are updating the site. This page reloads by itself in a few seconds.</p>
</body>
</html>`

export async function answerBetweenVersions(
  request: Request,
  answer: () => Promise<Response>,
  answerAlone: () => Promise<Response>,
): Promise<Response> {
  const isMismatch = (response: Response) => response.status === 503 && response.body === null

  const first = await answer()
  if (!isMismatch(first) || (request.method !== "GET" && request.method !== "HEAD")) return first
  const second = await answerAlone()
  if (!isMismatch(second)) {
    console.log("versions don't match, made without the cache")
    return second
  }

  console.error("versions don't match, no answer")
  const headers = new Headers({ "cache-control": "no-store", "retry-after": "5" })
  // Only a visitor who opens a page gets one. Data for a page stays an error.
  const isPage = request.method === "GET" && request.headers.get("accept")?.includes("text/html")
  if (isPage) headers.set("content-type", "text/html; charset=utf-8")
  return new Response(isPage ? PAGE : null, { status: 503, headers })
}
