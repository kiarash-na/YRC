import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SERVER } from "@/db/access";
import { setSwitch } from "@/db/switches";
import { pictureSize } from "@/lib/picture-bytes";

import { env, exports } from "../helpers/cloudflare-workers";
import { addEvent, query, withDatabase } from "../helpers/db";
import { photo } from "../helpers/pictures";

/** The media library on a real bucket: what goes out, what comes in, what moves. */

const admin = vi.hoisted(() => ({ is: true }));
vi.mock("@/lib/admin", () => ({
  requireAdmin: async () => {
    if (!admin.is) throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
    return { admin: { kind: "admin", id: "a0000000-0000-4000-8000-000000000001" } };
  },
}));

withDatabase();

const bucket = () => env.MEDIA as R2Bucket;
const keys = async (prefix = "") => (await bucket().list({ prefix })).objects.map((file) => file.key);
const text = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");
const CLIP = new Uint8Array(readFileSync("tests/fixtures/clip-with-place.mov"));

const get = async (path: string, headers: Record<string, string> = {}) =>
  (await import("../../worker/media")).media(new Request(`https://yasrise.run/media/${path}`, { headers }));
/** Runs `work` while these of the bucket's methods fail. */
async function withBroken<T>(methods: string[], work: () => Promise<T>): Promise<T> {
  const real = bucket();
  const broken = async () => {
    throw new Error("bucket away");
  };
  env.MEDIA = { head: (key: string) => real.head(key), get: (key: string, options?: R2GetOptions) => real.get(key, options), ...Object.fromEntries(methods.map((name) => [name, broken])) };
  try {
    return await work();
  } finally {
    env.MEDIA = real;
  }
}
const bytesOf = async (response: Response) => new Uint8Array(await response.arrayBuffer());

beforeEach(async () => {
  vi.stubEnv("YRC_BUILD", "main");
  vi.spyOn(console, "error").mockImplementation(() => {});
  admin.is = true;
  await setSwitch(SERVER, "media_writes", true);
  for (const key of await keys()) await bucket().delete(key);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("/media", () => {
  it("makes a size once, without metadata, and never sends the original", async () => {
    const original = await photo(900, 600);
    await bucket().put("YRC/My run/a (1).jpg", original);
    const first = await get("w640/YRC/My%20run/a%20%281%29.jpg");
    expect(first.headers.get("content-type")).toBe("image/webp");
    expect(first.headers.get("cache-control")).toBe("public, max-age=86400, s-maxage=2592000");
    expect(first.headers.get("x-content-type-options")).toBe("nosniff");
    const made = await bytesOf(first);
    expect(pictureSize(made)).toEqual({ width: 640, height: 427 });
    expect(text(made)).not.toContain("SECRET-NOTE");
    expect(await keys("sizes/")).toEqual(["sizes/w640/YRC/My run/a (1).jpg"]);

    const input = vi.spyOn(env.IMAGES as ImagesBinding, "input");
    expect(await bytesOf(await get("w640/YRC/My%20run/a%20(1).jpg?anything=1"))).toEqual(made);
    expect(input).not.toHaveBeenCalled();

    // Never larger than the photo, crops in their shape.
    expect(pictureSize(await bytesOf(await get("w2880/YRC/My%20run/a%20(1).jpg")))).toEqual({ width: 900, height: 600 });
    expect(pictureSize(await bytesOf(await get("w384-3x4/YRC/My%20run/a%20(1).jpg")))).toEqual({ width: 384, height: 512 });
    const share = await get("share/YRC/My%20run/a%20(1).jpg");
    expect(share.headers.get("content-type")).toBe("image/jpeg");
    expect(text(await bytesOf(share))).not.toContain("SECRET-NOTE");
  });

  it("keeps the shape of a crop when the photo is smaller than the size", async () => {
    await bucket().put("YRC/small.jpg", await photo(960, 1280));
    expect(pictureSize(await bytesOf(await get("w1200-4x5/YRC/small.jpg")))).toEqual({ width: 960, height: 1200 });
    await bucket().put("YRC/tall.jpg", await photo(1072, 1600));
    expect(pictureSize(await bytesOf(await get("w1200-3x4/YRC/tall.jpg")))).toEqual({ width: 1072, height: 1429 });
    await bucket().put("YRC/wide.jpg", await photo(900, 600));
    expect(pictureSize(await bytesOf(await get("share/YRC/wide.jpg")))).toEqual({ width: 900, height: 473 });
  });

  it("answers without the cache when the cached part throws or is still the old version", async () => {
    const { answerMedia } = await import("../../worker/media");
    await bucket().put("YRC/a.jpg", await photo(300, 200));
    vi.spyOn(console, "log").mockImplementation(() => {});
    const ask = (fetch: () => Promise<Response>, method = "GET") =>
      answerMedia(new Request("https://yasrise.run/media/w256/YRC/a.jpg", { method }), { exports: { Media: { fetch } } } as unknown as Parameters<typeof answerMedia>[1]);
    const old = async (): Promise<Response> => {
      throw new Error("no such entrypoint");
    };
    expect(pictureSize(await bytesOf(await ask(old)))).toEqual({ width: 256, height: 171 });
    expect((await ask(async () => new Response("Try again", { status: 503 }))).status).toBe(200);
    const head = await ask(old, "HEAD");
    expect(head.status).toBe(200);
    expect((await bytesOf(head)).length).toBe(0);
    expect((await ask(async () => new Response("Not found", { status: 404 }))).status).toBe(404);
    const down = await withBroken(["get", "head"], () => ask(old));
    expect(down.status).toBe(503);
    expect(down.headers.get("cache-control")).toBe("no-store");
  });

  it("keeps a PNG a PNG in a mail", async () => {
    const { FOR_MAIL, FOR_MAIL_PNG, picture } = await import("@/lib/media-store");
    await bucket().put("YRC/logo.png", await photo(60, 40, "png"));
    expect((await picture("/YRC/logo.png", FOR_MAIL))?.type).toBe("image/jpeg");
    expect((await picture("/YRC/logo.png", FOR_MAIL_PNG))?.type).toBe("image/png");
  });

  it("makes new sizes for a new original, and prefers the copy for the web", async () => {
    await bucket().put("YRC/a.jpg", await photo(300, 200));
    await get("w256/YRC/a.jpg");
    await bucket().put("YRC/a.jpg", await photo(200, 300, "jpeg", "#2980b9"));
    expect(pictureSize(await bytesOf(await get("w256/YRC/a.jpg")))).toEqual({ width: 200, height: 300 });
    await bucket().put("web/YRC/a.jpg", await photo(400, 100));
    expect(pictureSize(await bytesOf(await get("w256/YRC/a.jpg")))).toEqual({ width: 256, height: 64 });
  });

  it.each(["w641/YRC/a.jpg", "original/YRC/a.jpg", "agent/YRC/a.jpg", "mail/YRC/a.jpg", "w640-1x1/YRC/a.jpg", "design-png/YRC/a.jpg", "w640/web/YRC/a.jpg", "w640/sizes/w640/YRC/a.jpg", "w640/YRC/none.jpg", "video/YRC/a.jpg", "w640/YRC/..%2f..%2fx", ""])(
    "answers 404 for %s",
    async (path) => {
      await bucket().put("YRC/a.jpg", await photo(300, 200));
      const response = await get(path);
      expect(response.status).toBe(404);
      expect(await keys("sizes/")).toEqual([]);
    },
  );

  it("shows the most similar size when one can't be made, only for a short time", async () => {
    await bucket().put("YRC/a.jpg", await photo(1000, 600));
    await get("w256/YRC/a.jpg");
    await get("w828/YRC/a.jpg");
    vi.spyOn(env.IMAGES as ImagesBinding, "input").mockImplementation(() => {
      throw new Error("IMAGES_TRANSFORM_ERROR 9422: limit");
    });
    const instead = await get("w640-4x5/YRC/a.jpg");
    expect(pictureSize(await bytesOf(instead))?.width).toBe(828);
    expect(instead.headers.get("cache-control")).toBe("public, max-age=60");
    await bucket().put("YRC/b.jpg", await photo(10, 10));
    expect((await get("w640/YRC/b.jpg")).status).toBe(404);
  });

  it("sends a clip whole or in part, always without its place", async () => {
    await bucket().put("YRC/c.mov", CLIP);
    const whole = await get("video/YRC/c.mov");
    expect(whole.status).toBe(200);
    expect(whole.headers.get("accept-ranges")).toBe("bytes");
    const clean = await bytesOf(whole);
    expect(clean.length).toBe(CLIP.length);
    expect(text(clean)).not.toMatch(/48\.0001|secret note/);

    const part = await get("video/YRC/c.mov", { range: "bytes=10-19" });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe(`bytes 10-19/${CLIP.length}`);
    expect(await bytesOf(part)).toEqual(clean.slice(10, 20));
    const end = await get("video/YRC/c.mov", { range: "bytes=-5" });
    expect(end.headers.get("content-range")).toBe(`bytes ${CLIP.length - 5}-${CLIP.length - 1}/${CLIP.length}`);
    expect(await bytesOf(end)).toEqual(clean.slice(-5));
    const rest = await get("video/YRC/c.mov", { range: "bytes=4000-" });
    expect(rest.headers.get("content-range")).toBe(`bytes 4000-${CLIP.length - 1}/${CLIP.length}`);
  });

  it("says so when a part starts after the end", async () => {
    await bucket().put("YRC/c.mov", CLIP);
    const response = await get("video/YRC/c.mov", { range: "bytes=999999-" });
    expect(response.status).toBe(416);
    expect(response.headers.get("content-range")).toBe(`bytes */${CLIP.length}`);
  });

  it("sends no clip it can't clean, but one that was put in web/ by hand", async () => {
    await bucket().put("YRC/bad.mp4", new Uint8Array(100).fill(1));
    expect((await get("video/YRC/bad.mp4")).status).toBe(404);
    await bucket().put("web/YRC/bad.mp4", new Uint8Array([1, 2, 3]));
    expect(await bytesOf(await get("video/YRC/bad.mp4"))).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("doesn't call a clip missing when storing its copy fails", async () => {
    await bucket().put("YRC/c.mov", CLIP);
    await withBroken(["put"], () => expect(get("video/YRC/c.mov")).rejects.toThrow("bucket away"));
  });

  it("makes a clean copy again when the recipe has changed", async () => {
    const original = await bucket().put("YRC/c.mov", CLIP);
    await bucket().put("web/YRC/c.mov", "old copy", { customMetadata: { from: original!.etag } });
    expect((await bytesOf(await get("video/YRC/c.mov"))).length).toBe(CLIP.length);
  });

  it("draws a stand-in for a missing photo only outside the real site", async () => {
    vi.stubEnv("YRC_BUILD", "test");
    expect((await get("w640/YRC/none.jpg")).headers.get("content-type")).toBe("image/svg+xml");
  });
});

describe("uploads", () => {
  const upload = async (body: Uint8Array | string, name: string, folder = "/YRC/Events", headers: Record<string, string> = {}) => {
    const { PUT } = await import("@/app/api/media/route");
    const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
    const response = await PUT(
      new Request(`https://yasrise.run/api/media?${new URLSearchParams({ folder, name })}`, {
        method: "PUT",
        body: bytes as Uint8Array<ArrayBuffer>,
        headers: { origin: "https://yasrise.run", "content-length": String(bytes.length), ...headers },
      }),
    );
    return { status: response.status, ...((await response.json()) as { error?: string; path?: string; name?: string; width?: number; height?: number }) };
  };

  it("stores a photo under a new name with the ending of what it is", async () => {
    const got = await upload(await photo(120, 80, "png"), "Läufer Foto (1).JPG");
    expect(got).toMatchObject({ status: 200, width: 120, height: 80 });
    expect(got.path).toMatch(/^\/YRC\/Events\/Laufer-Foto-1_\w{10}\.png$/);
    expect(await keys("YRC/")).toEqual([got.path!.slice(1)]);
    expect((await get(`w128${got.path}`)).status).toBe(200);
    expect((await upload(await photo(120, 80), "../../x/..jpg")).path).toMatch(/^\/YRC\/Events\/[\w.-]+_\w{10}\.jpg$/);
  });

  it("takes a photo even when the month's sizes are used up", async () => {
    vi.spyOn(env.IMAGES as ImagesBinding, "input").mockImplementation(() => {
      throw Object.assign(new Error("limit reached"), { code: 9422 });
    });
    expect(await upload(await photo(120, 80), "a.jpg")).toMatchObject({ status: 200, width: 120, height: 80 });
  });

  it("stores a clip and its clean copy", async () => {
    const got = await upload(CLIP, "run.mov");
    expect(got.path).toMatch(/^\/YRC\/Events\/run_\w{10}\.mov$/);
    expect(await keys("web/")).toEqual([`web${got.path}`]);
  });

  it("keeps nothing of what can't be used", async () => {
    expect(await upload("<script>alert(1)</script> and some more text", "photo.jpg")).toMatchObject({ status: 422, error: expect.stringContaining("Only photos") });
    const broken = new Uint8Array(500).fill(7);
    broken.set([0xff, 0xd8, 0xff, 0xe0]);
    expect(await upload(broken, "broken.jpg")).toMatchObject({ status: 422, error: expect.stringContaining("can't be used") });
    const half = await photo(400, 400, "png");
    expect((await upload(half.slice(0, half.length / 2), "half.png")).status).toBe(422);
    expect((await upload(CLIP.slice(0, 900), "half.mp4")).status).toBe(422);
    expect(await upload(await photo(9, 9), "big.jpg", "/YRC", { "content-length": "20000001" })).toMatchObject({ status: 422, error: expect.stringMatching(/over \d+ MB/) });
    expect((await upload(await photo(9, 9), "a.jpg", "/web/YRC")).status).toBe(422);
    expect((await upload(await photo(9, 9), "a.jpg", "/YRC/../x")).status).toBe(422);
    expect((await upload("", "a.jpg")).status).toBe(422);
    expect(await keys()).toEqual([]);
  });

  it("are for admins, from our own pages, and only with the switch on", async () => {
    admin.is = false;
    expect((await upload(await photo(9, 9), "a.jpg")).status).toBe(403);
    admin.is = true;
    expect((await upload(await photo(9, 9), "a.jpg", "/YRC", { origin: "https://evil.example" })).status).toBe(403);
    await setSwitch(SERVER, "media_writes", false);
    expect(await upload(await photo(9, 9), "a.jpg")).toMatchObject({ status: 422, error: expect.stringContaining("switched off") });
    expect(await keys()).toEqual([]);
  });
});

describe("the library", () => {
  it("shows folders and files, finds by words, hides what we made", async () => {
    for (const key of ["YRC/top.jpg", "YRC/Home/a.jpg", "YRC/Home/Trail run/b.MP4", "YRC/Events/c.jpg", "web/YRC/top.jpg", "sizes/w128/YRC/top.jpg"]) await bucket().put(key, "x");
    const { listLibrary } = await import("@/lib/media-library");
    expect(await listLibrary("/YRC")).toEqual({ folders: ["Events", "Home"], files: [{ path: "/YRC/top.jpg", name: "top.jpg", type: "image", size: 1 }], more: false });
    expect((await listLibrary("/YRC/Home")).folders).toEqual(["Trail run"]);
    expect((await listLibrary("/YRC", "run TRAIL")).files).toEqual([{ path: "/YRC/Home/Trail%20run/b.MP4", name: "b.MP4", type: "video", size: 1 }]);
    await expect(listLibrary("/web")).rejects.toThrow("isn't in the media library");
  });

  it("copies chat uploads to their place; the chat's copy stays for the next use", async () => {
    await bucket().put("YRC/Agent/Uploads/a_1.jpg", await photo(60, 40));
    await bucket().put("YRC/Agent/Uploads/c_1.mp4", CLIP);
    await get("video/YRC/Agent/Uploads/c_1.mp4");
    await get("w128/YRC/Agent/Uploads/a_1.jpg");
    const { fileUploads } = await import("@/lib/media-library");
    const fields = { cover: "/YRC/Agent/Uploads/a_1.jpg", gallery: [{ src: "/YRC/Agent/Uploads/c_1.mp4", type: "video" as const }, { src: "/YRC/x.jpg", type: "image" as const }] };
    const { fields: filed } = await fileUploads(fields, "/YRC/Events/run");
    expect(filed).toEqual({ cover: "/YRC/Events/run/a_1.jpg", gallery: [{ src: "/YRC/Events/run/c_1.mp4", type: "video" }, { src: "/YRC/x.jpg", type: "image" }] });
    expect(await keys("YRC/")).toEqual(["YRC/Agent/Uploads/a_1.jpg", "YRC/Agent/Uploads/c_1.mp4", "YRC/Events/run/a_1.jpg", "YRC/Events/run/c_1.mp4"]);
    // A post, then a design with the same photo.
    expect((await fileUploads({ cover: fields.cover }, "/YRC/Studio/photos")).fields.cover).toBe("/YRC/Studio/photos/a_1.jpg");
    expect((await get("video/YRC/Events/run/c_1.mp4")).status).toBe(200);
  });

  it("copies nothing while the switch is off, or when a file is gone", async () => {
    const { copyFiles } = await import("@/lib/media-library");
    expect((await copyFiles(["/YRC/Agent/Uploads/gone.jpg"], "/YRC/Events/run")).size).toBe(0);
    await bucket().put("YRC/Agent/Uploads/a.jpg", "x");
    await setSwitch(SERVER, "media_writes", false);
    expect((await copyFiles(["/YRC/Agent/Uploads/a.jpg"], "/YRC/Events/run")).size).toBe(0);
  });
});

describe("taking a file down", () => {
  const ADMIN = { kind: "admin", id: "a0000000-0000-4000-8000-000000000001" } as const;
  const remove = async (path: string) => (await import("@/lib/media-library")).removeFile(ADMIN, path);
  const forget = vi.fn(async () => true);
  beforeEach(() => {
    forget.mockClear().mockResolvedValue(true);
    exports.Media = { forget };
  });

  it("deletes the file, its copy for the web, every size and the cached answers", async () => {
    await bucket().put("YRC/Home/My run.jpg", await photo(60, 40));
    await bucket().put("YRC/Home/other.jpg", await photo(60, 40, "jpeg", "#2980b9"));
    for (const path of ["w128/YRC/Home/My%20run.jpg", "w256-4x5/YRC/Home/My%20run.jpg", "w128/YRC/Home/other.jpg"]) await get(path);
    // A size we no longer make, and a copy made by hand.
    await bucket().put("sizes/w999/YRC/Home/My run.jpg", "x");
    await bucket().put("web/YRC/Home/My run.jpg", "x");
    // Works with the switch off: somebody may have asked us to.
    await setSwitch(SERVER, "media_writes", false);
    expect(await remove("/YRC/Home/My%20run.jpg")).toBe("Removed My run.jpg.");
    expect(await keys()).toEqual(["YRC/Home/other.jpg", "sizes/w128/YRC/Home/other.jpg"]);
    expect(forget).toHaveBeenCalledExactlyOnceWith(["YRC/Home/My run.jpg"]);
    await expect(remove("/YRC/Home/My%20run.jpg")).rejects.toThrow("isn't in the library any more");
    await expect(remove("/web/YRC/Home/other.jpg")).rejects.toThrow("isn't in the library any more");
  });

  it("takes the unused chat copy and a clip's still with it, and names other copies", async () => {
    const same = await photo(60, 40);
    for (const folder of ["Agent/Uploads", "Events/run", "Journal/post"]) await bucket().put(`YRC/${folder}/a_1.jpg`, same);
    expect(await remove("/YRC/Events/run/a_1.jpg")).toBe("Removed a_1.jpg. Still there: /YRC/Journal/post/a_1.jpg. Remove that too if it has to go.");
    expect(await keys("YRC/")).toEqual(["YRC/Journal/post/a_1.jpg"]);
    await bucket().put("YRC/Events/c_1.mp4", CLIP);
    await bucket().put("YRC/Events/c_1-poster.jpg", same);
    await remove("/YRC/Events/c_1.mp4");
    expect(await keys("YRC/Events/")).toEqual([]);
  });

  it("names the still of an uploaded clip, also the chat's, and no other clip's", async () => {
    const store = async (name: string, bytes: Uint8Array, folder: string) => {
      const { storeUpload } = await import("@/lib/media-library");
      const body = new Response(bytes as BodyInit).body!;
      return (await storeUpload(body, bytes.length, name, folder)).path;
    };
    const still = await photo(60, 40);
    for (const name of ["run", "Läufer (1)", "x".repeat(90)]) {
      const clip = await store(`${name}.mov`, CLIP, "/YRC/Events");
      const its = [await store(`${name}-poster.jpg`, still, "/YRC/Events"), await store(`${name}-poster.jpg`, still, "/YRC/Agent/Uploads")];
      const others = [await store(`${name}-2-poster.jpg`, still, "/YRC/Journal"), await store("trail-run-poster.jpg", still, "/YRC/Events")];
      const said = await remove(clip);
      for (const path of its) expect(said).toContain(path);
      for (const path of others) expect(said).not.toContain(path);
      for (const path of its) expect(await keys(path.slice(1))).toHaveLength(1);
    }
  });

  it("refuses while it is used: in a box, in a text, as a built-in picture, in the code", async () => {
    const { SITE_MEDIA_SLOTS } = await import("@/lib/site-media");
    const { saveSiteMedia } = await import("@/db/content");
    await bucket().put("YRC/Home/My run.jpg", await photo(60, 40));
    await saveSiteMedia(ADMIN, SITE_MEDIA_SLOTS[1].key, [{ src: "/YRC/Home/My%20run.jpg", alt: "x" }]);
    await expect(remove("/YRC/Home/My%20run.jpg")).rejects.toThrow(`It's still used: the box “${SITE_MEDIA_SLOTS[1].label}”`);
    await bucket().put("YRC/Home/SRK09793.jpg", await photo(60, 40));
    await expect(remove("/YRC/Home/SRK09793.jpg")).rejects.toThrow("the built-in picture of");
    await bucket().put("YRC/Brand/Logo/logo-black.png", await photo(60, 40, "png"));
    await expect(remove("/YRC/Brand/Logo/logo-black.png")).rejects.toThrow("the site's own code");
    expect(await keys("YRC/")).toHaveLength(3);
    expect(forget).not.toHaveBeenCalled();
  });

  it.each(["/YRC/Events/run/a%20b.jpg", "/YRC/Events/run/a b.jpg"])("refuses while an event names it as %s", async (cover) => {
    await bucket().put("YRC/Events/run/a b.jpg", await photo(60, 40));
    await addEvent(5, { title: "Night run", cover });
    await expect(remove("/YRC/Events/run/a%20b.jpg")).rejects.toThrow("the event “Night run”");
    await addEvent(6, { title: "Clip run", body: "![](/YRC/Events/run/c.mp4/ik-thumbnail.jpg)" });
    await bucket().put("YRC/Events/run/c-poster.jpg", await photo(60, 40));
    await expect(remove("/YRC/Events/run/c-poster.jpg")).rejects.toThrow("the event “Clip run”");
  });

  it("says so when the cache couldn't be cleared", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await bucket().put("YRC/a.jpg", await photo(60, 40));
    forget.mockRejectedValue(new Error("rate limit"));
    expect(await remove("/YRC/a.jpg")).toContain("couldn't be cleared");
    expect(await keys()).toEqual([]);
  });

  it("clears by the name each answer carries", async () => {
    const { Media } = await import("../../worker/media");
    await bucket().put("YRC/My run/ä,1.jpg", await photo(60, 40));
    const tag = (await get("w128/YRC/My%20run/%C3%A4%2C1.jpg")).headers.get("cache-tag");
    expect(tag).toMatch(/^[\x21-\x7e]+$/);
    expect(tag).not.toContain(",");
    const purge = vi.fn(async () => ({ success: true }));
    const entry = new (Media as unknown as new (ctx: unknown, env: unknown) => { forget(keys: string[]): Promise<boolean> })({ cache: { purge } }, {});
    expect(await entry.forget(["YRC/My run/ä,1.jpg"])).toBe(true);
    expect(purge).toHaveBeenCalledWith({ tags: [tag] });
  });

  it("is for admins only", async () => {
    await bucket().put("YRC/a.jpg", await photo(60, 40));
    admin.is = false;
    const { removeFromLibrary } = await import("@/lib/actions/media");
    await expect(removeFromLibrary("/YRC/a.jpg")).rejects.toThrow("404");
    expect(await keys("YRC/")).toEqual(["YRC/a.jpg"]);
  });
});

it("a post shows every photo and clip the library takes", async () => {
  const highlights = ["/YRC/a.HEIC", "/YRC/b.gif", "/YRC/c.m4v", "/YRC/d.jpg", "/YRC/e.mov"];
  await query(
    "INSERT INTO posts (id, slug, title, excerpt, cover, date, author, tags, highlights, body, status) VALUES (?, 'all-kinds', 'All kinds', '', '/YRC/d.jpg', '2026-12-01', 'YRC', '[]', ?, 'x', 'published')",
    crypto.randomUUID(),
    JSON.stringify(highlights),
  );
  const { getPostSummaries } = await import("@/lib/posts-db");
  const post = (await getPostSummaries()).find(({ slug }) => slug === "all-kinds");
  expect(post?.highlights).toEqual(highlights.map((src, i) => ({ src, type: i === 2 || i === 4 ? "video" : "image" })));
});
