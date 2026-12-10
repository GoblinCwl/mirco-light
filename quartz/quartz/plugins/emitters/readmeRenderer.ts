import { build } from "esbuild"
import { relative } from "node:path"
import type { QuartzEmitterPlugin } from "../types"
import type { FullSlug } from "../../util/path"
import { write } from "./helpers"

export const ReadmeRenderer: QuartzEmitterPlugin = () => ({
  name: "ReadmeRenderer",
  async *emit(ctx) {
    const dir = "static/readme-renderer"
    const result = await build({
      entryPoints: { index: "quartz/components/scripts/readmeRenderer.ts" },
      bundle: true, platform: "browser", format: "esm", splitting: true,
      outdir: dir, write: false, minify: true,
      plugins: [{
        name: "omit-transformer-page-assets",
        setup(builder) {
          builder.onLoad({ filter: /\.inline\.(ts|js)$|\.scss$/ }, () => ({ contents: 'export default ""' }))
        },
      }],
    })
    for (const file of result.outputFiles) {
      yield write({ ctx, slug: (dir + "/" + relative(dir, file.path)) as FullSlug, ext: "", content: Buffer.from(file.contents) })
    }
  },
  async *partialEmit() {},
})
