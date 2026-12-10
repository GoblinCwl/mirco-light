import { enableMarkdownPreview } from "./markdownPreviewLink"
import {applyContentLinkPolicy} from "../../util/linkPolicy"
import {renderRepoMermaid} from './repoMermaid'
import {library,loadMarkdownRuntime,runtime} from "./markdownRuntime"
import {repoMarkdownLink,type RepoInfo} from "./repoShared"
export async function markdown(host: HTMLElement, text: string, filename: string, info: Pick<RepoInfo,"name">, ref: string, signal: AbortSignal, revealHash = true) {
  const isReadme = host.hasAttribute("data-repo-readme") || /(?:^|\/)readme\.(?:md|markdown|mdown)$/i.test(filename) && !host.hasAttribute("data-release-body")
  if (isReadme) await library("dompurify/3.2.7/dist/purify.min.js")
  else await loadMarkdownRuntime()
  const sanitize = (html: string) => runtime.DOMPurify!.sanitize(html, {
    FORBID_TAGS: ["style", "form", "iframe", "input", "button"], FORBID_ATTR: ["style", "srcset"],
  })
  let html: string
  if (isReadme) {
    const url = new URL("/static/readme-renderer/index.js", location.origin).href
    const renderer: typeof import("./readmeRenderer") = await import(/* @vite-ignore */ url)
    html = await renderer.renderReadme(text, html => {
      const fragment = runtime.DOMPurify!.sanitize(html, {
        RETURN_DOM_FRAGMENT: true, FORBID_TAGS: ["style", "form", "iframe", "button"],
        FORBID_ATTR: ["style", "srcset", "data-clipboard"],
      })
      for (const input of fragment.querySelectorAll("input")) {
        if (input.type !== "checkbox") { input.remove(); continue }
        const checkbox = document.createElement("input")
        checkbox.type = "checkbox"
        checkbox.disabled = true
        checkbox.toggleAttribute("checked", input.checked)
        input.replaceWith(checkbox)
      }
      const wrapper = document.createElement("div")
      wrapper.append(fragment)
      return wrapper.innerHTML
    })
  } else {
    html = sanitize(await runtime.marked!.parse(text, { gfm: true }))
  }
  if (signal.aborted) return
  host.innerHTML = html
  if (isReadme) {
    for (const table of host.querySelectorAll("table")) {
      const wrapper = document.createElement("div")
      wrapper.className = "table-container"
      table.replaceWith(wrapper)
      wrapper.append(table)
    }
  }
  for (const image of host.querySelectorAll<HTMLImageElement>("img")) {
    image.src = repoMarkdownLink(image.getAttribute("src") || "", filename, info.name, ref, true)
    image.loading = "lazy"; image.referrerPolicy = "no-referrer"
  }
  for (const anchor of host.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    const href = anchor.getAttribute("href") || ""
    const target = isReadme && anchor.matches(".tag-link") && href.startsWith("/tags/?tag=")
      ? href : repoMarkdownLink(href, filename, info.name, ref)
    anchor.href = target || "#"
    if (!anchor.hasAttribute("download")) enableMarkdownPreview(anchor)
    applyContentLinkPolicy(anchor)
  }
  const ids = new Set<string>()
  for (const heading of host.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6")) {
    if (isReadme && heading.id) continue
    const slug = (heading.textContent || "").trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-") || "section"
    let id = slug
    let suffix = 0
    while (ids.has(id)) id = `${slug}-${++suffix}`
    ids.add(id)
    heading.id = id
  }
  await renderRepoMermaid(host,signal,svg=>runtime.DOMPurify!.sanitize(svg,{USE_PROFILES:{svg:true,svgFilters:true},FORBID_TAGS:["foreignObject"],FORBID_ATTR:["onload","onclick"]}))
  if (signal.aborted) return
  if (revealHash && host.isConnected && location.hash) {
    try { document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView() } catch { /* Ignore malformed fragments. */ }
  }
}

