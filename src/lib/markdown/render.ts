import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import type { Root } from "hast";
import type { MDXComponents } from "mdx/types";
import type { ReactNode } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified, type PluggableList } from "unified";
import { SKIP, visit } from "unist-util-visit";

/** Raw HTML never reaches the page (it would be a stored-XSS sink). */
function rehypeRemoveRaw() {
  return (tree: Root) => {
    visit(tree, "raw", (_node, index, parent) => {
      if (parent && typeof index === "number") {
        parent.children.splice(index, 1);
        return [SKIP, index];
      }
    });
  };
}

/**
 * Markdown → React elements, without code generation: Workers forbid `eval`,
 * so the usual compile-to-JavaScript step can't run while a page is made.
 */
export async function renderMarkdown(
  source: string,
  { components, remarkPlugins = [] }: { components?: MDXComponents; remarkPlugins?: PluggableList } = {},
): Promise<ReactNode> {
  const processor = unified()
    .use(remarkParse)
    .use(remarkPlugins)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRemoveRaw);
  const tree = await processor.run(processor.parse(source));
  return toJsxRuntime(tree, {
    Fragment,
    jsx,
    jsxs,
    components: components as never,
  });
}
