import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SERVER } from "@/db/access";
import { setSwitch } from "@/db/switches";
import { pictureSize } from "@/lib/picture-bytes";

import { env } from "../helpers/cloudflare-workers";
import { withDatabase } from "../helpers/db";
import { photo } from "../helpers/pictures";

/** The media library on a real bucket: what goes out, what comes in, what moves. */

const admin = vi.hoisted(() => ({ is: true }));
vi.mock("@/lib/admin", () => ({
  requireAdmin: async () => {
    if (!admin.is) throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
    return {};
  },
}));

withDatabase();

const bucket = () => env.MEDIA as R2Bucket;
const keys = async (prefix = "") => (await bucket().list({ prefix })).objects.map((file) => file.key);
const text = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");
const CLIP = new Uint8Array(readFileSync("tests/fixtures/clip-with-place.mov"));

const get = async (path: string, headers: Record<string, string> = {}) =>
  (await import("../../worker/media")).media(new Request(`https://yasrise.run/media/${path}`, { headers }));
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
    expect(first.headers.get("cache-control")).toBe("public, max-age=2592000");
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

  it("files chat uploads; the old copy goes only after saving", async () => {
    await bucket().put("YRC/Agent/Uploads/a_1.jpg", await photo(60, 40));
    await bucket().put("YRC/Agent/Uploads/c_1.mp4", CLIP);
    await get("video/YRC/Agent/Uploads/c_1.mp4");
    await get("w128/YRC/Agent/Uploads/a_1.jpg");
    const { fileUploads, removeMoved } = await import("@/lib/media-library");
    const fields = { cover: "/YRC/Agent/Uploads/a_1.jpg", gallery: [{ src: "/YRC/Agent/Uploads/c_1.mp4", type: "video" as const }, { src: "/YRC/x.jpg", type: "image" as const }] };
    const { fields: filed, moved } = await fileUploads(fields, "/YRC/Events/run");
    expect(filed).toEqual({ cover: "/YRC/Events/run/a_1.jpg", gallery: [{ src: "/YRC/Events/run/c_1.mp4", type: "video" }, { src: "/YRC/x.jpg", type: "image" }] });
    expect(await keys("YRC/Agent/")).toHaveLength(2);
    await removeMoved(moved);
    expect((await keys()).sort()).toEqual(["YRC/Events/run/a_1.jpg", "YRC/Events/run/c_1.mp4", "web/YRC/Events/run/c_1.mp4"]);
    expect((await get("video/YRC/Events/run/c_1.mp4")).status).toBe(200);
  });

  it("moves nothing while the switch is off, or when a file is gone", async () => {
    const { moveFiles } = await import("@/lib/media-library");
    expect((await moveFiles(["/YRC/Agent/Uploads/gone.jpg"], "/YRC/Events/run")).size).toBe(0);
    await bucket().put("YRC/Agent/Uploads/a.jpg", "x");
    await setSwitch(SERVER, "media_writes", false);
    expect((await moveFiles(["/YRC/Agent/Uploads/a.jpg"], "/YRC/Events/run")).size).toBe(0);
  });
});
