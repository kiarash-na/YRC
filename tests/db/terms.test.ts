import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { LEGAL_LINKS, LEGAL_SECTIONS, legalHref } from "@/components/legal-sections";
import TermsPage, { metadata } from "@/app/(marketing)/terms/page";

import { query, withDatabase } from "../helpers/db";

withDatabase();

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

const render = async () => renderToStaticMarkup(await TermsPage());
let html = "";
beforeAll(async () => {
  html = await render();
});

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
    expect(html).toContain('Last updated: <time dateTime="2026-12-28">28 December 2026</time>');
    for (const placeholder of PLACEHOLDERS) expect(html).toContain(placeholder);
    // No mailto: while the email is still a placeholder.
    expect(html).not.toContain("mailto:[");
  });

  it("lists every cookie and storage key the site sets, and no consent banner claim", () => {
    for (const key of [
      "__Secure-yrc.session_token",
      "strava_oauth_state",
      "strava_oauth_next",
      "strava_link_user",
      "cf_clearance",
      "yrc-cookie-notice",
    ]) {
      expect(html, key).toContain(`>${key}</code>`);
    }
    // No menu of models any more: the Agent runs on one.
    expect(html).not.toContain("yrc-agent-model");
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

it("takes the facts from the content block legal.contact", async () => {
  await query(`INSERT INTO content_blocks (key, items) VALUES ('legal.contact', ?)`, JSON.stringify([{ street: "Musterweg 1", email: "legal@example.test", phone: "" }]));
  const text = await render();
  expect(text).toContain("Musterweg 1, [Postcode and city], Germany");
  expect(text).toContain('href="mailto:legal@example.test"');
  expect(text).not.toContain("Phone:");
});

it("shows a fact as it was typed", async () => {
  await query(`UPDATE content_blocks SET items = ? WHERE key = 'legal.contact'`, JSON.stringify([{ street: `Größe & "Co" <b>&lt; 1`, city: "O'Ort" }]));
  const text = await render();
  expect(text).toContain("Größe &amp; &quot;Co&quot; &lt;b&gt;&amp;lt; 1, O&#x27;Ort, Germany");
});

it("names nobody who no longer gets data, except for the copy from before the move", async () => {
  const [before, item, after] = (await render()).split(/(Our former database:[\s\S]*?<\/li>)/);
  expect(item).toContain("delete it by 31 January 2027");
  expect(before + after).not.toMatch(/Vercel|Supabase|Anthropic|DeepSeek|OpenAI/);
});
