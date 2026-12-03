import { describe, expect, it } from "vitest";

import { AVATAR_SOURCES, avatarSrc, parseAvatarUrl, sniffImageType } from "@/lib/avatar";

const STRAVA = "https://dgalywyr863hv.cloudfront.net/pictures/athletes/12345/67890/2/large.jpg";
const GOOGLE = "https://lh3.googleusercontent.com/a/ACg8ocExample=s96-c";
const GOOGLE_DASH = "https://lh3.googleusercontent.com/a-/AOh14GExample=s96-c";

describe("member photos", () => {
  it("routes allowlisted Strava and Google photos through /avatar", () => {
    for (const url of [STRAVA, GOOGLE, GOOGLE_DASH]) {
      expect(parseAvatarUrl(url)?.href).toBe(url);
      expect(avatarSrc(url)).toBe(`/avatar?u=${encodeURIComponent(url)}`);
    }
  });

  it("keeps the whole URL (query and all) in one encoded parameter", () => {
    const url = `${STRAVA}?v=2&x=y`;
    const src = avatarSrc(url)!;
    expect(new URLSearchParams(src.split("?")[1]).get("u")).toBe(url);
  });

  it("drops every other source, so the initials show", () => {
    for (const raw of [
      "https://example.com/pictures/athletes/1/large.jpg", // unknown host
      "http://dgalywyr863hv.cloudfront.net/pictures/athletes/1/large.jpg", // http
      "https://dgalywyr863hv.cloudfront.net/other/1.jpg", // Strava path outside /pictures/athletes/
      "https://lh3.googleusercontent.com/proxy/abc", // Google path outside /a/ and /a-/
      "https://lh3.googleusercontent.com.evil.example/a/abc", // look-alike host
      "https://user:pass@lh3.googleusercontent.com/a/abc", // credentials
      "https://lh3.googleusercontent.com:8443/a/abc", // port
      "avatar/athlete/large.png", // Strava's placeholder
      "//lh3.googleusercontent.com/a/abc", // protocol-relative
      "javascript:alert(1)",
      "not a url",
      "",
    ]) {
      expect(avatarSrc(raw), raw).toBeUndefined();
      expect(parseAvatarUrl(raw), raw).toBeNull();
    }
    expect(avatarSrc(null)).toBeUndefined();
    expect(avatarSrc(undefined)).toBeUndefined();
  });

  it("passes same-origin paths through unchanged", () => {
    expect(avatarSrc("/images/member.jpg")).toBe("/images/member.jpg");
    expect(avatarSrc("/avatar?u=x")).toBe("/avatar?u=x");
  });

  it("types photos from their bytes, and refuses anything that isn't a raster image", () => {
    const bytes = (...values: number[]) => Uint8Array.from(values);
    const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10))).toBe("image/jpeg");
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe("image/png");
    expect(sniffImageType(ascii("GIF89a…"))).toBe("image/gif");
    expect(sniffImageType(ascii("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "))).toBe("image/webp");
    expect(sniffImageType(ascii("\u0000\u0000\u0000\u001cftypavif"))).toBe("image/avif");
    for (const text of ['<svg xmlns="http://www.w3.org/2000/svg"/>', "<!doctype html><script>", "", "RIFF", "ÿØ"]) {
      expect(sniffImageType(ascii(text)), JSON.stringify(text)).toBeNull();
    }
  });

  it("only allows https sources with a path prefix", () => {
    for (const source of AVATAR_SOURCES) {
      expect(source.host).not.toContain("/");
      expect(source.pathPrefix).toMatch(/^\/.+\/$/);
    }
  });
});
