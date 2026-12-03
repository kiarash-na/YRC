import type { MDXComponents } from "mdx/types";
import type { compileMDX } from "next-mdx-remote/rsc";

import { Image } from "@/components/imagekit";

/**
 * Compile options for every body stored in the database (events, journal):
 * plain Markdown, never MDX. MDX renders raw JSX/HTML from the source straight
 * into the page — `<script>`, `<iframe srcDoc>`, `<meta http-equiv="refresh">`
 * — which would make any event body written in the admin form or by the
 * Agent a stored-XSS sink on the public site. In "md" mode raw HTML is
 * dropped; `javascript:` links are already neutralized by React.
 */
type MdxOptions = NonNullable<NonNullable<Parameters<typeof compileMDX>[0]["options"]>["mdxOptions"]>;
type PluggableList = NonNullable<MdxOptions["remarkPlugins"]>;

export const markdownOnly: { format: "md"; remarkPlugins: PluggableList } = {
  format: "md",
  remarkPlugins: [remarkNoIndentedCode],
};

/*
 * Parity with the MDX parsing bodies had before the Markdown-only switch:
 * MDX doesn't treat 4-space-indented lines as code (they stay paragraphs),
 * and silently removed `{/* comments *\/}` (pass the source through
 * stripMdxComments). Raw JSX/HTML and `{expressions}` stay off (that was the
 * stored-XSS sink); `<!-- comments -->` also hide text.
 */
function remarkNoIndentedCode(this: { data(): unknown }) {
  const data = this.data() as { micromarkExtensions?: unknown[] };
  (data.micromarkExtensions ??= []).push({ disable: { null: ["codeIndented"] } });
}

const MDX_COMMENT = /\{\/\*[\s\S]*?\*\/\}/g;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/**
 * Removes MDX `{/* comments *\/}` from a body before it is parsed — anywhere
 * outside fenced code blocks, also when the comment holds Markdown or blank
 * lines (as MDX did). Fenced code keeps them verbatim.
 */
export function stripMdxComments(source: string): string {
  if (!source.includes("{/*")) return source;
  const out: string[] = [];
  let prose: string[] = [];
  let fence: string | null = null;
  const flush = () => {
    if (prose.length) out.push(prose.join("\n").replace(MDX_COMMENT, ""));
    prose = [];
  };
  for (const line of source.split("\n")) {
    const marker = FENCE.exec(line)?.[1];
    if (fence === null) {
      if (marker) {
        flush();
        fence = marker;
        out.push(line);
      } else {
        prose.push(line);
      }
    } else {
      out.push(line);
      // A fence closes with the same character, at least as long.
      if (marker && marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker) fence = null;
    }
  }
  flush();
  return out.join("\n");
}

/**
 * Component map for Markdown bodies rendered via next-mdx-remote/rsc
 * compileMDX (with `markdownOnly`).
 * Style lock: white background, grayscale type scale, Poppins.
 */
export const mdxComponents: MDXComponents = {
  h2: ({ children }) => (
    <h2 className="text-h3 md:text-h2 mt-12 first:mt-0">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-h4 md:text-h3 mt-10 first:mt-0">{children}</h3>
  ),
  p: ({ children }) => (
    <p className="text-body-small md:text-body mt-5 text-muted-foreground">
      {children}
    </p>
  ),
  ul: ({ children }) => (
    <ul className="text-body-small md:text-body mt-5 list-disc space-y-2 pl-6 text-muted-foreground marker:text-foreground">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="text-body-small md:text-body mt-5 list-decimal space-y-2 pl-6 text-muted-foreground marker:text-foreground">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="pl-1">{children}</li>,
  a: ({ children, href }) => (
    <a
      href={href}
      className="font-medium text-primary underline underline-offset-4 transition-opacity hover:opacity-75"
    >
      {children}
    </a>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold text-foreground">{children}</strong>
  ),
  blockquote: ({ children }) => (
    <blockquote className="mt-6 border-l-2 border-yrc-accent pl-5">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="mt-10 border-border" />,
  img: ({ src, alt }) => (
    <span className="relative mt-8 block aspect-video w-full overflow-hidden rounded-xl border border-border bg-muted">
      <Image
        src={typeof src === "string" ? src : ""}
        alt={alt ?? ""}
        fill
        sizes="(min-width: 1024px) 720px, 100vw"
        className="object-cover object-center"
      />
    </span>
  ),
};
