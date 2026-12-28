import { expect, test } from "vitest"
import { answerBetweenVersions, withOwnStage } from "../worker/between-versions"

const URL = "https://yasrise.run/events"
const mismatch = () => new Response(null, { status: 503, headers: { "cache-control": "no-store" } })

async function run(first: Response, second: Response, init: RequestInit = { headers: { accept: "text/html" } }) {
  let alone = 0
  const response = await answerBetweenVersions(
    new Request(URL, init), async () => first, async () => { alone++; return second },
  )
  return { response, alone }
}

test("a visitor gets the page when the cached part is another version", async () => {
  const { response, alone } = await run(mismatch(), new Response("page"))
  expect([response.status, await response.text(), alone]).toEqual([200, "page", 1])
})

test("without any answer there is a page that reloads, and no page for data", async () => {
  const { response } = await run(mismatch(), mismatch())
  expect(response.status).toBe(503)
  expect(response.headers.get("retry-after")).toBe("5")
  expect(response.headers.get("cache-control")).toBe("no-store")
  expect(await response.text()).toContain('http-equiv="refresh"')
  const data = await run(mismatch(), mismatch(), { headers: { rsc: "1", accept: "text/x-component" } })
  expect(data.response.body).toBeNull()
})

test("everything else passes untouched and is asked once", async () => {
  for (const response of [new Response("x"), new Response(null, { status: 404 }), new Response("down", { status: 503 })]) {
    const result = await run(response, new Response("second"))
    expect(result.response).toBe(response)
    expect(result.alone).toBe(0)
  }
  expect((await run(mismatch(), new Response("x"), { method: "POST", body: "x" })).alone).toBe(0)
})

test("only the cached part is replaced, the cache and background work stay real", async () => {
  const calls: unknown[] = []
  class Own {
    ctx!: { props: unknown }
    env!: unknown
    async fetch() { return Response.json([this.ctx.props, this.env]) }
  }
  const other = () => "other"
  const real = {
    ctx: "real",
    exports: { VinextCachedResponse: () => ({ purge: (options: unknown) => calls.push(options) }), Other: other },
    waitUntil(this: { ctx: string }, promise: unknown) { calls.push([this.ctx, promise]) },
  } as unknown as ExecutionContext
  const ctx = withOwnStage(real, "env", Own)
  const parts = ctx.exports as unknown as Record<string, (o: object) => { fetch(r: Request): Promise<Response>; purge(o: object): void }>
  const stage = parts.VinextCachedResponse({ props: { page: 1 } })
  expect(await (await stage.fetch(new Request(URL))).json()).toEqual([{ page: 1 }, "env"])
  expect(parts.Other as unknown).toBe(other)
  stage.purge({ tags: ["a"] })
  const work = Promise.resolve()
  ctx.waitUntil(work)
  expect(calls).toEqual([{ tags: ["a"] }, ["real", work]])
})
