import { isNonPreviewLink } from "../../util/previewPolicy"
import { projectReference } from "../../util/projectReference"

export function enableMarkdownPreview(anchor: HTMLAnchorElement) {
  if (anchor.getAttribute("href")?.startsWith("#") || isNonPreviewLink(anchor.href, location.href)) return
  const project = projectReference(anchor.href, location.origin)
  anchor.classList.add("internal")
  if (project?.slug.startsWith("Repo/")) anchor.dataset.repoHover = "true"
  if (project?.slug.startsWith("Video/")) {
    anchor.dataset.markdownVideoPreview = project.slug.slice("Video/".length)
    anchor.dataset.noPopover = "true"
  }
}
