import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { withMovedPaths } from "@/lib/media-folders";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/e2e", () => ({ isE2ERequest: async () => false }));

const { JournalError, journalFields, postSlug } = await import("@/lib/journal-admin");
const instagram = await import("@/lib/instagram");

describe("journal post fields", () => {
  it("makes slugs from titles", () => {
    expect(postSlug("Long Run along the Isar!")).toBe("long-run-along-the-isar");
    expect(postSlug("Straße & Füße")).toBe("strasse-fusse");
    expect(postSlug("!!!")).toBe("post");
  });

  it("checks a new post and fills the slug", () => {
    const fields = journalFields(
      { title: " Long Run ", body: "Text", tags: ["Community", "community", " Trail "], cover: "/YRC/Journal/a.jpg", date: "2026-12-19", eventId: null },
      { creating: true },
    );
    expect(fields).toMatchObject({ title: "Long Run", slug: "long-run", body: "Text", tags: ["community", "trail"], cover: "/YRC/Journal/a.jpg", date: "2026-12-19", event_id: null });
  });

  it("refuses what the site can't show", () => {
    const bad = [
      [{ body: "x" }, true],
      [{ title: "x" }, true],
      [{ title: "x", body: "y", slug: "Bad Slug" }, true],
      [{ cover: "https://x.com/a.jpg" }, false],
      [{ date: "19.12.2026" }, false],
      [{ highlights: ["not-a-path"] }, false],
      [{ title: "x".repeat(161) }, false],
    ] as const;
    for (const [input, creating] of bad) expect(() => journalFields(input as never, { creating }), JSON.stringify(input)).toThrow(JournalError);
  });

  it("changes only what is given", () => {
    expect(journalFields({ excerpt: "New" }, { creating: false })).toEqual({ excerpt: "New" });
  });
});

describe("media folders", () => {
  it("swaps moved paths in covers, galleries and posters", () => {
    const moved = new Map([
      ["/YRC/Agent/Uploads/a.jpg", "/YRC/Events/x/a.jpg"],
      ["/YRC/Agent/Uploads/v.jpg", "/YRC/Events/x/v.jpg"],
    ]);
    const out = withMovedPaths(
      { cover: "/YRC/Agent/Uploads/a.jpg", gallery: [{ src: "/YRC/Agent/Uploads/v.mp4", type: "video" as const, poster: "/YRC/Agent/Uploads/v.jpg" }] },
      moved,
    );
    expect(out.cover).toBe("/YRC/Events/x/a.jpg");
    expect(out.gallery).toEqual([{ src: "/YRC/Agent/Uploads/v.mp4", type: "video", poster: "/YRC/Events/x/v.jpg" }]);
  });
});

describe("Instagram connection", () => {
  process.env.INSTAGRAM_APP_ID = "123";
  process.env.INSTAGRAM_APP_SECRET = "test-secret-value";

  it("binds the OAuth state to the admin and 15 minutes", () => {
    const now = Date.parse("2026-12-19T10:00:00Z");
    const state = instagram.connectState("user-1", now);
    expect(instagram.stateValid(state, "user-1", now + 60_000)).toBe(true);
    expect(instagram.stateValid(state, "user-2", now + 60_000)).toBe(false);
    expect(instagram.stateValid(state, "user-1", now + 16 * 60_000)).toBe(false);
    expect(instagram.stateValid(`${state}x`, "user-1", now)).toBe(false);
    expect(instagram.stateValid(null, "user-1", now)).toBe(false);
  });

  it("asks for the publishing scopes on Instagram's consent screen", () => {
    const url = new URL(instagram.authorizeUrl("s"));
    expect(url.origin).toBe("https://www.instagram.com");
    expect(url.searchParams.get("client_id")).toBe("123");
    expect(url.searchParams.get("scope")).toContain("instagram_business_content_publish");
    expect(url.searchParams.get("redirect_uri")).toMatch(/\/admin\/studio\/instagram\/callback$/);
  });

  it("verifies Meta's signed requests", () => {
    const payload = Buffer.from(JSON.stringify({ algorithm: "HMAC-SHA256", user_id: 1789, issued_at: 1 })).toString("base64url");
    const sig = createHmac("sha256", "test-secret-value").update(payload).digest("base64url");
    expect(instagram.parseSignedRequest(`${sig}.${payload}`)).toEqual({ user_id: "1789" });
    expect(instagram.parseSignedRequest(`${sig}.${payload}`, "other-secret")).toBeNull();
    expect(instagram.parseSignedRequest("garbage")).toBeNull();
    expect(instagram.parseSignedRequest(undefined)).toBeNull();
  });
});
