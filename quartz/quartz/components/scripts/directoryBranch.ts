// A disclosure with separate focus targets for expansion and navigation.
// Match the open/toggle contract used by native, single-action directories.
export type DirectoryDisclosure = HTMLElement & { open: boolean }

if (!customElements.get("directory-branch")) {
  customElements.define("directory-branch", class extends HTMLElement {
    private pending = false
    get open() { return this.hasAttribute("open") }
    set open(value: boolean) {
      if (this.open === value) return
      this.toggleAttribute("open", value)
      if (this.pending) return
      this.pending = true
      queueMicrotask(() => {
        this.pending = false
        this.dispatchEvent(new Event("toggle"))
      })
    }
  })
}
