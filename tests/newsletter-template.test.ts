import { describe, expect, it } from "vitest";

import {
  extractNewsletterSource,
  renderNewsletterHtml,
  withoutUnsubscribePlaceholder,
} from "@/lib/newsletter-template";

/** Just the rendered body (between the content cell's markers). */
const body = (text: string) => {
  const html = renderNewsletterHtml(text);
  const start = html.indexOf("line-height:1.625\">\n") + "line-height:1.625\">\n".length;
  return html.slice(start, html.indexOf("\n</td></tr>", start));
};

const LINK = 'style="color:#171717;text-decoration:underline"';

/**
 * Structural XSS check: outside the fixed template, the only tags the
 * renderer may emit are these, and every <a> is exactly href + style with a
 * quote-free http(s) href. Any other tag or attribute means user text
 * escaped into markup.
 */
function assertSafeMarkup(html: string) {
  const tags = html.match(/<[^>]*>/g) ?? [];
  for (const tag of tags) {
    expect(tag, tag).toMatch(
      /^(<\/?(p|ul|li|strong|h2|br|a)>|<(p|ul|li|h2) style="[^"<>]*">|<a href="https?:\/\/[^"<>\s]*" style="[^"<>]*">|<br>)$/,
    );
  }
  // Anchors never nest.
  let depth = 0;
  for (const tag of tags) {
    if (tag.startsWith("<a ")) depth += 1;
    if (tag === "</a>") depth -= 1;
    expect(depth, html).toBeLessThanOrEqual(1);
  }
  expect(depth).toBe(0);
}

describe("renderNewsletterHtml — formatting", () => {
  it("turns blank-line blocks into paragraphs and single newlines into <br>", () => {
    expect(body("Hello runners,\nsee you Sunday.\n\nCoffee after.")).toBe(
      '<p style="margin:0 0 18px">Hello runners,<br>see you Sunday.</p>\n<p style="margin:0 0 18px">Coffee after.</p>',
    );
  });

  it("normalises CRLF and collapses extra blank lines", () => {
    expect(body("One\r\n\r\n\r\n\r\nTwo")).toBe(body("One\n\nTwo"));
    expect(body("  \n\nOne\n\n")).toBe('<p style="margin:0 0 18px">One</p>');
  });

  it("renders headings (#, ##, ###) only on their own block", () => {
    expect(body("# Race week")).toBe(
      '<h2 style="margin:28px 0 12px;font-size:20px;line-height:1.3;color:#171717">Race week</h2>',
    );
    expect(body("### Small")).toContain("<h2");
    expect(body("#### Too deep")).toContain("<p");
    expect(body("#no space")).toContain("<p");
    expect(body("# Heading\nwith a second line")).toContain("<p");
  });

  it("renders bullet lists with - or *, and only when every line is a bullet", () => {
    expect(body("- Water\n* Gel\n  - Cap")).toBe(
      '<ul style="margin:0 0 18px;padding-left:20px">' +
        '<li style="margin:0 0 6px">Water</li><li style="margin:0 0 6px">Gel</li><li style="margin:0 0 6px">Cap</li></ul>',
    );
    expect(body("Bring:\n- Water")).toContain("<p");
    expect(body("**Bold** start")).toBe('<p style="margin:0 0 18px"><strong>Bold</strong> start</p>');
  });

  it("links [text](url) and bare http(s) URLs", () => {
    expect(body("[Register](https://yasrise.run/events/x)")).toBe(
      `<p style="margin:0 0 18px"><a href="https://yasrise.run/events/x" ${LINK}>Register</a></p>`,
    );
    expect(body("Details: https://yasrise.run/events (soon)")).toBe(
      `<p style="margin:0 0 18px">Details: <a href="https://yasrise.run/events" ${LINK}>https://yasrise.run/events</a> (soon)</p>`,
    );
    expect(body("(https://yasrise.run)")).toContain(`(<a href="https://yasrise.run" ${LINK}>https://yasrise.run</a>)`);
    // Ampersands in URLs are escaped once, as HTML requires.
    expect(body("[Map](https://maps.example/?a=1&b=2)")).toContain('href="https://maps.example/?a=1&amp;b=2"');
  });

  it("doesn't nest a bare URL inside a link's text", () => {
    const html = body("[see https://a.example](https://b.example)");
    expect(html).toBe(`<p style="margin:0 0 18px"><a href="https://b.example" ${LINK}>see https://a.example</a></p>`);
  });

  it("does not link other schemes", () => {
    for (const text of ["[x](javascript:alert(1))", "javascript:alert(1)", "[x](data:text/html,hi)", "[x](//evil.example)"]) {
      expect(body(text), text).not.toContain("<a ");
    }
  });
});

describe("renderNewsletterHtml — escaping (XSS)", () => {
  const payloads = [
    // (A body that *starts* with "<" is raw HTML by design — see below.)
    "Hi <script>alert(1)</script>",
    'Hi <img src=x onerror="alert(1)">',
    '"><svg onload=alert(1)>',
    "**<b onmouseover=alert(1)>x</b>**",
    "- <iframe src=javascript:alert(1)>",
    "# <style>body{display:none}</style>",
    '[click](https://a.example/"onmouseover="alert(1))',
    "[<img src=x onerror=alert(1)>](https://a.example)",
    'https://a.example/"><script>alert(1)</script>',
    // A bare URL inside a link's href used to be autolinked a second time,
    // closing the href early and turning the rest into attributes.
    "[a](https://x.example/(https://onmouseover=alert`1`//)",
    "[a](https://x.example/(https://x.example/onfocus=alert`1`//autofocus)",
    "**[x](https://a.example/**)**",
    "(https://a.example/(https://b.example\"onmouseover=alert(1)//)",
  ];

  for (const payload of payloads) {
    it(`keeps ${JSON.stringify(payload)} as text`, () => {
      const html = body(payload);
      assertSafeMarkup(html);
      expect(html).not.toMatch(/<(script|img|svg|iframe|style|b)[\s>]/i);
    });
  }

  it("escapes &, <, > and quotes", () => {
    expect(body('Tom & Jerry <3 "fast"')).toBe('<p style="margin:0 0 18px">Tom &amp; Jerry &lt;3 &quot;fast&quot;</p>');
  });

  it("escapes the preview text", () => {
    const html = renderNewsletterHtml("Hi", '"><script>alert(1)</script>');
    expect(html).toContain(
      '<div style="display:none;max-height:0;overflow:hidden">&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;</div>',
    );
    expect(html).not.toContain("<script>");
    expect(renderNewsletterHtml("Hi")).not.toContain("display:none");
  });

  it("passes a body starting with < through as raw HTML (admin-authored), only wrapped", () => {
    const raw = '<table><tr><td>Custom</td></tr></table>';
    expect(renderNewsletterHtml(`  ${raw}`)).toContain(`  ${raw}`);
  });
});

describe("renderNewsletterHtml — template", () => {
  it("is a full HTML document with the brand frame and the unsubscribe placeholder", () => {
    const html = renderNewsletterHtml("Hello");
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("Yas Rise Community");
    expect(html).toContain('<a href="{{{RESEND_UNSUBSCRIBE_URL}}}"');
    expect(html.trimEnd().endsWith("</html>")).toBe(true);
  });

  it("swaps the unsubscribe placeholder for one-off sends", () => {
    const html = withoutUnsubscribePlaceholder(renderNewsletterHtml("Hello"));
    expect(html).not.toContain("RESEND_UNSUBSCRIBE_URL");
    expect(html).toContain('<a href="https://yasrise.run" style="color:#737373">Unsubscribe</a>');
  });
});

describe("newsletter source round trip", () => {
  it("restores the exact plain-text source, unicode and all", () => {
    for (const text of [
      "Hello",
      "",
      "Grüße aus Berlin — ☕️ 🏃‍♀️\n\n- Wasser\n- **Gel**",
      "--> <!-- not a comment end -->",
      "<p>raw html</p>",
    ]) {
      expect(extractNewsletterSource(renderNewsletterHtml(text))).toBe(text);
    }
  });

  it("can't be broken out of by the body (base64 only)", () => {
    const html = renderNewsletterHtml("--> <script>alert(1)</script> <!--");
    const comment = html.match(/<!--yrc-source:[^]*?-->/)![0];
    expect(comment).toMatch(/^<!--yrc-source:[A-Za-z0-9+/=]*-->$/);
  });

  it("returns null for foreign or broken HTML", () => {
    expect(extractNewsletterSource(null)).toBeNull();
    expect(extractNewsletterSource(undefined)).toBeNull();
    expect(extractNewsletterSource("<p>Made in Resend</p>")).toBeNull();
    expect(extractNewsletterSource("<!--yrc-source:@@@-->")).toBeNull();
    expect(extractNewsletterSource("<!--yrc-source:/w==-->")).toBeNull(); // not UTF-8
  });
});
