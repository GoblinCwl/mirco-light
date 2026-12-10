import { setupTocHighlighting } from "./tocHighlighting"

import { toggleToc } from "./tocToggle"

function setupToc() {
  for (const toc of document.getElementsByClassName("toc")) {
    const button = toc.querySelector(".toc-header")
    const content = toc.querySelector(".toc-content")
    if (!button || !content) continue
    button.addEventListener("click", toggleToc)
    // @ts-ignore
    window.addCleanup(() => button.removeEventListener("click", toggleToc))
  }
}

document.addEventListener("nav", () => {
  setupToc()
  window.addCleanup(setupTocHighlighting())
})
