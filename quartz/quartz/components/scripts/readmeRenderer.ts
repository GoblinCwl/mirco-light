import { visit } from "unist-util-visit"
import type { Element } from "hast"
import { unified } from "unified"
import remarkParse from "remark-parse"
import remarkFrontmatter from "remark-frontmatter"
import remarkRehype from "remark-rehype"
import remarkMath from "remark-math"
import { VFile } from "vfile"
import { toHtml } from "hast-util-to-html"
import { fromHtml } from "hast-util-from-html"
import type { BuildCtx } from "../../util/ctx"
import { GitHubFlavoredMarkdown } from "../../plugins/transformers/gfm"
import { HardLineBreaks } from "../../plugins/transformers/linebreaks"
import { Furigana } from "../../plugins/transformers/furigana"
import { Subscript } from "../../plugins/transformers/subscript"
import { Images } from "../../plugins/transformers/images"
import { ObsidianFlavoredMarkdown } from "../../plugins/transformers/ofm"

// Publication metadata and repository paths are handled by the Repo page.
const plugins = [
  ObsidianFlavoredMarkdown({ enableInHtmlEmbed: false, mermaid: false }),
  GitHubFlavoredMarkdown(), HardLineBreaks(), Furigana(), Subscript(), Images(),
]
const context = { allSlugs: [] } as unknown as BuildCtx
const processor = unified().use(remarkParse).use(remarkFrontmatter, ["yaml", "toml"])
  .use(plugins.flatMap(plugin => plugin.markdownPlugins?.(context) ?? []))
  .use(remarkMath).use(remarkRehype, { allowDangerousHtml: true })
  .use(plugins.flatMap(plugin => plugin.htmlPlugins?.(context) ?? []))

export async function renderReadme(text: string, sanitize: (html: string) => string) {
  for (const plugin of plugins) text = plugin.textTransform?.(context, text) ?? text
  const file = new VFile(text)
  const tree = await processor.run(processor.parse(file), file)
  const safeHtml = sanitize(toHtml(tree))
  const clean = fromHtml(safeHtml, { fragment: true })
  // Pretty Code also transforms unrecognised fenced blocks. Leave diagrams and
  // display math in the form expected by their dedicated renderers.
  let highlightCode = false
  const reserved: Element[] = []
  visit(clean, "element", node => {
    const code = node.children[0]
    if (node.tagName !== "pre" || code?.type !== "element" || code.tagName !== "code") return
    const classes = code.properties.className
    if (Array.isArray(classes) && (classes.includes("language-mermaid") || classes.includes("math-display"))) {
      reserved.push(code)
      code.tagName = "span"
    } else highlightCode = true
  })
  if (highlightCode) {
    const { SyntaxHighlighting } = await import("../../plugins/transformers/syntax")
    await unified().use(SyntaxHighlighting().htmlPlugins!(context)).run(clean)
  }
  for (const code of reserved) code.tagName = "code"
  if (/class="[^"]*math-(?:inline|display)/.test(safeHtml)) {
    const { default: katex } = await import("rehype-katex")
    await unified().use(katex, { output: "html" }).run(clean)
  }
  return toHtml(clean)
}
