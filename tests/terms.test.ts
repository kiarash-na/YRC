import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { LEGAL_LINKS, LEGAL_SECTIONS, legalHref } from "@/components/legal-sections";
import TermsPage, { metadata } from "@/app/(marketing)/terms/page";

/**
 * The legal page (/terms): the four anchored sections, the in-page links
 * that point at them, the links other pages use, and the placeholders the
 * owner still has to fill in.
 */

// The page's share card reads the ImageKit endpoint (lib/imagekit), which
// pulls in the ImageKit/next-image components — not loadable outside Next.
vi.mock("@/components/imagekit", () => ({ Image: () => null, Video: () => null, buildSrc: () => "" }));

const SECTIONS = [
  { id: "legal-notice", heading: "Legal notice" },
  { id: "privacy", heading: "Privacy policy" },
  { id: "community-terms", heading: "Community terms" },
  { id: "cookies", heading: "Cookies &amp; storage" },
];

const PLACEHOLDERS = ["[Street and house number]", "[Postcode and city]", "[Email address]", "[Phone]"];

const html = renderToStaticMarkup(TermsPage());

describe("legal page", () => {
  it("has the four sections, each with an id and its h2", () => {
    expect(LEGAL_SECTIONS.map((s) => s.id)).toEqual(SECTIONS.map((s) => s.id));
    for (const { id, heading } of SECTIONS) {
      expect(html.match(new RegExp(`id="${id}"`, "g"))).toHaveLength(1);
      expect(html).toContain(`<h2 id="${id}-heading"`);
      expect(html).toMatch(new RegExp(`<h2 id="${id}-heading"[^>]*>${heading}</h2>`));
    }
  });

  it("only links to anchors that exist on the page", () => {
    const anchors = [...html.matchAll(/href="(?:\/terms)?#([^"]+)"/g)].map((m) => m[1]);
    expect(anchors.length).toBeGreaterThanOrEqual(SECTIONS.length);
    for (const anchor of anchors) {
      expect(html, `#${anchor}`).toContain(`id="${anchor}"`);
    }
  });

  it("names the responsible person, the update date and every placeholder", () => {
    expect(html).toContain("Kambiz Shojaei");
    expect(html).toContain('Last updated: <time dateTime="2026-12-19">19 December 2026</time>');
    for (const placeholder of PLACEHOLDERS) expect(html).toContain(placeholder);
    // No mailto: while the email is still a placeholder.
    expect(html).not.toContain("mailto:[");
  });

  it("lists every cookie and storage key the site sets, and no consent banner claim", () => {
    for (const key of [
      "sb-…-auth-token",
      "sb-…-auth-token-code-verifier",
      "sb-…-flow-…-code-verifier",
      "sb-…-flows-code-verifier",
      "strava_oauth_state",
      "strava_oauth_next",
      "strava_link_user",
      "_vcrcs",
      "yrc-cookie-notice",
      "yrc-agent-model",
    ]) {
      expect(html, key).toContain(`>${key}</code>`);
    }
    expect(html).not.toContain("unpkg");
    // The Tally join form is gone; joining is the member account.
    expect(html).not.toContain("Tally");
    expect(html).toContain("WhatsApp community");
    expect(html).not.toContain("cookie banner to click away");
    expect(html).toContain('id="right-to-object"');
  });

  it("has its own title, description and canonical URL", () => {
    expect(metadata.title).toBe("Legal notice, privacy & terms — YRC");
    expect(metadata.description).toBeTruthy();
    expect(metadata.alternates?.canonical).toBe("/terms");
    expect(metadata.robots).toBeUndefined(); // indexable like the other public pages
  });
});

describe("links to the legal page", () => {
  it("point at existing sections", () => {
    expect(legalHref("privacy")).toBe("/terms#privacy");
    expect(LEGAL_LINKS.map((l) => l.href)).toEqual([
      "/terms#legal-notice",
      "/terms#privacy",
      "/terms#community-terms",
      "/terms#cookies",
    ]);
    for (const { href } of LEGAL_LINKS) {
      expect(html).toContain(`id="${href.split("#")[1]}"`);
    }
  });
});
