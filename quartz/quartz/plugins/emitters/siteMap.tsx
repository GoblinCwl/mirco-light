import { getDate } from "../../components/Date"
import { FullSlug, joinSegments } from "../../util/path"
import { QuartzEmitterPlugin } from "../types"
import { isListed } from "../../util/contentVisibility"
import { escapeHTML } from "../../util/escape"
import { write } from "./helpers"

interface Options { enableSiteMap: boolean; enableRSS: boolean }

// Content discovery comes from the server index. This emitter only produces
// the build-time sitemap, robots.txt and the RSS discovery link.
export const SiteMap: QuartzEmitterPlugin<Partial<Options>> = (options) => {
 const opts={enableSiteMap:true,enableRSS:true,...options}
 return {
  name:"SiteMap",discoveryOnly:true,
  async *emit(ctx,content){
   if(!opts.enableSiteMap)return
   const baseUrl = ctx.cfg.configuration.baseUrl
   const directives = ["User-agent: *", "Allow: /"]
   if (baseUrl) directives.push("", `Sitemap: https://${joinSegments(baseUrl, "sitemap.xml")}`)
   yield write({ ctx, content: directives.join("\n") + "\n", slug: "robots" as FullSlug, ext: ".txt" })
   if (!baseUrl) return
   const origin = `https://${baseUrl}`
   const urls = new Map<string, Date | undefined>()
   const enabled = new Set(ctx.cfg.plugins.emitters.map(plugin => plugin.name))
   function add(slug: string, date?: Date) {
     const path = slug.replace(/(^|\/)index$/, "$1").split("/").map(encodeURIComponent).join("/")
     urls.set(new URL("/" + path, origin).href, date)
   }
   const portals = {HomePage: ["index"], RepoPage: ["Repo/index"], VideoPage: ["Video/index"],
     ToolsPage: ["Share/index"], PortalPages: ["friends/index", "reading/index"],
     TagPage: ["tags/index"], ArchivePage: ["archives/index"]}
   for (const [plugin, slugs] of Object.entries(portals)) {
     if (enabled.has(plugin)) for (const slug of slugs) add(slug)
   }
   for (const [, file] of content) {
     const slug = file.data.slug
     if (!slug || !isListed(file.data, ctx.cfg.configuration) || file.data.frontmatter?.passphrase) continue
     add(slug, getDate(ctx.cfg.configuration, file.data))
   }
   const namespace = "http://www.sitemaps.org/schemas/sitemap/0.9"
   const pages = Array.from(urls, ([url,date]) =>
     `<url><loc>${escapeHTML(url)}</loc>${date ? `<lastmod>${date.toISOString()}</lastmod>` : ""}</url>`).join("")
   yield write({ctx, content: `<urlset xmlns="${namespace}">${pages}</urlset>`, slug: "sitemap-pages" as FullSlug, ext: ".xml"})
   const maps = ["sitemap-pages.xml", "sitemap-works.xml"].map(name =>
     `<sitemap><loc>${escapeHTML(new URL(name, origin).href)}</loc></sitemap>`).join("")
   yield write({ctx, content: `<sitemapindex xmlns="${namespace}">${maps}</sitemapindex>`, slug: "sitemap" as FullSlug, ext: ".xml"})
  },
  externalResources:ctx=>opts.enableRSS?{additionalHead:[<link rel="alternate" type="application/rss+xml" title="RSS Feed" href={`https://${ctx.cfg.configuration.baseUrl}/index.xml`}/>]}:undefined,
 }
}
