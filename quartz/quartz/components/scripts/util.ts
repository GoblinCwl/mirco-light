export function registerEscapeHandler(outsideContainer: HTMLElement | null, cb: () => void) {
  if (!outsideContainer) return
  function click(this: HTMLElement, e: HTMLElementEventMap["click"]) {
    if (e.target !== this) return
    e.preventDefault()
    e.stopPropagation()
    cb()
  }

  function esc(e: HTMLElementEventMap["keydown"]) {
    if (!e.key.startsWith("Esc")) return
    if (!outsideContainer?.checkVisibility()) return
    const modal = document.querySelector("dialog:modal")
    if (modal && !modal.contains(outsideContainer)) return
    e.preventDefault()
    cb()
  }

  outsideContainer?.addEventListener("click", click)
  // @ts-ignore
  window.addCleanup(() => outsideContainer?.removeEventListener("click", click))
  document.addEventListener("keydown", esc)
  // @ts-ignore
  window.addCleanup(() => document.removeEventListener("keydown", esc))
}

export function removeAllChildren(node: HTMLElement) {
  while (node.firstChild) {
    node.removeChild(node.firstChild)
  }
}

// Direct page requests already receive the site layout from the blog gateway.
// Only older/unmarked page responses need the SPA fallback; APIs are not affected.
export const SITE_NOT_FOUND_PATH = "/static/site-404.html"
export async function fetchNavigationPage(url: URL): Promise<Response> {
  const response = await fetch(url)
  if (response.status !== 404 || response.headers.get("X-Site-Error") === "404" || url.pathname === SITE_NOT_FOUND_PATH) return response
  const fallback = await fetch(new URL(SITE_NOT_FOUND_PATH, url))
  return fallback.ok ? fallback : response
}

// In-place project navigation reuses the document head.
export function updateProjectCanonical(path: string) {
  const link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!link) return
  link.href = new URL(path, new URL(link.href).origin).href
  for (const meta of document.head.querySelectorAll<HTMLMetaElement>('meta[property="og:url"], meta[property="twitter:url"]')) {
    meta.content = link.href
  }
}

export function setProjectNoindex(excluded: boolean) {
  const existing = document.head.querySelector("meta[data-project-noindex]")
  if (!excluded) existing?.remove()
  else if (!existing) {
    const meta = document.createElement("meta")
    meta.name = "robots"
    meta.content = "noindex"
    meta.dataset.projectNoindex = ""
    document.head.append(meta)
  }
}

// Repo and Video can change work without replacing the document head.
export function updateWorkMetadata(title: string, description: string, schema?: Record<string, unknown>) {
  document.title = title
  for (const [key, value] of Object.entries({
    "og:title": title, "twitter:title": title, description,
    "og:description": description, "twitter:description": description,
  })) {
    const attr = key.startsWith("og:") ? "property" : "name"
    const existing = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
    if (!value) {
      existing?.remove()
      continue
    }
    const tag = existing ?? document.createElement("meta")
    tag.setAttribute(attr, key)
    tag.content = value
    if (!existing) document.head.append(tag)
  }
  const current = document.head.querySelector<HTMLScriptElement>("script[data-project-schema]")
  if (!schema) {
    current?.remove()
    return
  }
  const script = current ?? document.createElement("script")
  script.type = "application/ld+json"
  script.dataset.projectSchema = ""
  const url = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href
  script.textContent = JSON.stringify({ "@context": "https://schema.org", url, description: description || undefined, ...schema })
  if (!current) document.head.append(script)
}
