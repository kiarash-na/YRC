import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { markdownOnly, stripMdxComments } from "@/components/mdx";
import { renderMarkdown } from "@/lib/markdown/render";

vi.mock("@/components/imagekit", () => ({ Image: () => null, Video: () => null, buildSrc: () => "" }));

const html = async (source: string) =>
  renderToStaticMarkup(await renderMarkdown(stripMdxComments(source), markdownOnly));

/** Compared once with next-mdx-remote on every seeded event and post: same HTML. */
describe("renderMarkdown", () => {
  it("drops raw HTML, comments and expressions as code, and keeps the text", async () => {
    expect((await html("a <b>x</b> <script>alert(1)</script>\n\n<div>\n\nhi {1+1}\n\n</div>\n\n<!-- c -->{/* gone */}")).replace(/\n+/g, "\n").trim()).toBe(
      "<p>a x alert(1)</p>\n<p>hi {1+1}</p>",
    );
  });

  it("never lets a javascript: link through", async () => {
    expect(await html("[l](javascript:alert(1))")).not.toContain("alert(1)");
  });

  it("keeps indented lines as paragraphs and fenced code verbatim", async () => {
    expect(await html("    indented\n\n```js\n{/* x */}\n```")).toBe(
      '<p>indented</p>\n<pre><code class="language-js">{/* x */}\n</code></pre>',
    );
  });

  it("renders the usual parts", async () => {
    expect(await html("# h *e*\n\n1. a\n2. b\n\n---\n\n[r][1]\n\n[1]: https://example.test \"t\"")).toBe(
      '<h1>h <em>e</em></h1>\n<ol>\n<li>a</li>\n<li>b</li>\n</ol>\n<hr/>\n<p><a href="https://example.test" title="t">r</a></p>',
    );
  });
});
