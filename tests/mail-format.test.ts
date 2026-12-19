import { describe, expect, it } from "vitest";

import {
  AddressError,
  defaultSignature,
  emailDocument,
  emailHtml,
  forwardSubject,
  hasRemoteImages,
  htmlToText,
  parseAddressList,
  quoteOf,
  replySubject,
  signatureHtml,
  snippet,
  splitAddress,
  textToHtml,
  withoutQuotedHistory,
  withQuote,
  withSignature,
} from "@/lib/mail-format";

describe("mail addresses", () => {
  it("splits names from addresses and parses typed lists", () => {
    expect(splitAddress('"Ana Ruiz" <Ana@X.com>')).toEqual({ name: "Ana Ruiz", email: "ana@x.com" });
    expect(splitAddress("ana@x.com")).toEqual({ name: "", email: "ana@x.com" });
    expect(parseAddressList("a@x.com; Bo <b@x.com>\nA@x.com")).toEqual(["a@x.com", "b@x.com"]);
    expect(() => parseAddressList("a@x.com, nope")).toThrow(AddressError);
    expect(() => parseAddressList(["a@x.com", "b@x.com"], 1)).toThrow(/At most 1/);
  });
});

describe("mail text", () => {
  it("turns HTML-only email into readable text", () => {
    const text = htmlToText(
      '<html><head><style>p{color:red}</style></head><body><p>Hi&nbsp;there &amp; welcome</p><ul><li>One</li><li>Two</li></ul><p>See <a href="https://yasrise.run/events">the events</a></p><script>x()</script></body></html>',
    );
    expect(text).toContain("Hi there & welcome");
    expect(text).toContain("- One");
    expect(text).toContain("the events (https://yasrise.run/events)");
    expect(text).not.toContain("color:red");
    expect(text).not.toContain("x()");
  });

  it("cuts quoted history from replies, in English and German", () => {
    expect(withoutQuotedHistory("Sounds good!\n\nOn Mon, 1 Dec 2026, Lena wrote:\n> Can we come?")).toBe("Sounds good!");
    expect(withoutQuotedHistory("Passt!\nAm 1. Dez. 2026 um 10:00 schrieb Lena <l@x.de>:\n> Hallo")).toBe("Passt!");
    expect(withoutQuotedHistory("Yes\n> a\n> b")).toBe("Yes");
    expect(snippet("  Hello\n\n  world  ")).toBe("Hello world");
  });

  it("quotes the original under a reply, and writes simple HTML", () => {
    const body = withQuote("Yes, come along.", { from: "Lena <l@x.de>", receivedAt: "2026-12-01T09:00:00Z", text: "Can we come?\n\nLena" });
    expect(body.startsWith("Yes, come along.\n\nOn ")).toBe(true);
    expect(body).toContain("Lena wrote:\n> Can we come?\n>\n> Lena");
    const html = textToHtml("Hi <b>\n\nSee https://yasrise.run\n\n> quoted");
    expect(html).toContain("Hi &lt;b&gt;");
    expect(html).toContain('href="https://yasrise.run"');
    expect(html).toContain("<blockquote");
  });

  it("doesn't stack subject prefixes", () => {
    expect(replySubject("Saturday")).toBe("Re: Saturday");
    expect(replySubject("AW: Samstag")).toBe("AW: Samstag");
    expect(forwardSubject("Fwd: x")).toBe("Fwd: x");
    expect(forwardSubject("")).toBe("Fwd: (no subject)");
  });

  it("shows incoming HTML with remote loads blocked unless images are allowed", () => {
    const html = '<img src="https://tracker.example/p.gif">';
    expect(hasRemoteImages(html)).toBe(true);
    expect(emailDocument(html)).toContain("img-src data: cid:;");
    expect(emailDocument(html, { showImages: true })).toContain("img-src data: cid: https:;");
  });
});

describe("signatures", () => {
  const sig = "Kambiz Shojaei\nCrew Lead\n\nyasrise.run · kambiz@yasrise.run";

  it("goes under the text after the -- line, and not at all when empty", () => {
    expect(withSignature("Hi Lena\n\nSee you Saturday.\n\n", sig)).toBe(`Hi Lena\n\nSee you Saturday.\n\n-- \n${sig}`);
    expect(withSignature("Hi", null)).toBe("Hi");
    expect(withSignature("Hi", "   ")).toBe("Hi");
    expect(withSignature("", sig)).toBe(`-- \n${sig}`);
  });

  it("renders as an escaped block with the name bold and links", () => {
    const html = signatureHtml("Kambiz <b>Shojaei</b>\nyasrise.run · strava.com/clubs/YRCMunich\nkambiz@yasrise.run");
    expect(html).toContain("&lt;b&gt;Shojaei&lt;/b&gt;");
    expect(html).not.toContain("<b>");
    expect(html).toContain('font-weight:700');
    expect(html).toContain('href="https://yasrise.run"');
    expect(html).toContain('href="https://strava.com/clubs/YRCMunich"');
    expect(html).toContain('href="mailto:kambiz@yasrise.run"');
    expect(html).toContain("#ffcc04");
  });

  it("sits between the reply and the quote in the HTML part", () => {
    const quote = quoteOf({ from: "Lena <l@x.de>", receivedAt: "2026-12-01T09:00:00Z", text: "Can we come?" });
    const html = emailHtml({ body: "Yes!", signature: sig, quote });
    const [reply, signature, quoted] = ["Yes!", "Kambiz Shojaei", "Can we come?"].map((t) => html.indexOf(t));
    expect(reply).toBeGreaterThan(-1);
    expect(reply).toBeLessThan(signature);
    expect(signature).toBeLessThan(quoted);
    expect(emailHtml({ body: "Yes!" })).toBe(textToHtml("Yes!"));
  });

  it("offers the owner a personal template and the others the club's", () => {
    expect(defaultSignature("kambiz@yasrise.run").split("\n")[0]).toBe("Kambiz Shojaei");
    expect(defaultSignature("info@yasrise.run").split("\n")[0]).toBe("Yas Rise Community");
    expect(defaultSignature("info@yasrise.run")).toContain("yasrise.run");
  });
});
