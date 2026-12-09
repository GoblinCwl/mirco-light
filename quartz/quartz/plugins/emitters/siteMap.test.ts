import assert from "node:assert/strict"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import type { BuildCtx } from "../../util/ctx"
import { SiteMap } from "./siteMap"

test("robots.txt advertises the sitemap emitted by the same build", async () => {
  const output = await mkdtemp(path.join(tmpdir(), "quartz-robots-"))
  try {
    const ctx = {
      argv: { output },
      cfg: { configuration: { baseUrl: "example.org", defaultDateType: "modified" }, plugins: { emitters: [{name: "HomePage"}] } },
    } as unknown as BuildCtx
    const files: string[] = []
    const notes = [
      {slug: "Memo/中文"},
      {slug: "Memo/draft", frontmatter: {draft: true}},
      {slug: "Memo/locked", frontmatter: {passphrase: "test"}},
    ].map(data => [{}, {data}]) as unknown as Parameters<ReturnType<typeof SiteMap>["emit"]>[1]
    for await (const file of await SiteMap().emit(ctx, notes, { css: [], js: [], additionalHead: [] })) files.push(file)
    const robots = await readFile(path.join(output, "robots.txt"), "utf8")
    assert.equal(robots, "User-agent: *\nAllow: /\n\nSitemap: https://example.org/sitemap.xml\n")
    const index = await readFile(path.join(output, "sitemap.xml"), "utf8")
    assert.match(index, /https:\/\/example.org\/sitemap-pages\.xml/)
    assert.match(index, /https:\/\/example.org\/sitemap-works\.xml/)
    const pages = await readFile(path.join(output, "sitemap-pages.xml"), "utf8")
    assert.ok(pages.includes("<loc>https://example.org/</loc>"))
    assert.ok(pages.includes(encodeURIComponent("中文")))
    assert.doesNotMatch(pages, /draft|locked/)
    assert.ok(files.includes(path.join(output, "sitemap.xml")))
  } finally {
    await rm(output, { recursive: true, force: true })
  }
})
