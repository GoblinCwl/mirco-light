import { showSiteDialog, closeSiteDialog } from "./siteDialog"

export type ActivityDetails = {
  scene: string | null
  threads: { name: string | null; role: string | null; confidence: number | null; startedAt: string | null }[]
  previousScene: { name: string | null; endedAt: string | null } | null
}

const element = (tag: string, text?: string, className?: string) => {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (className) node.className = className
  return node
}
const clock = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
})
const day = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", year: "numeric",
})
function sceneTime(value: string | null, suffix: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return ""
  const date = new Date(value)
  const prefix = day.format(date) === day.format(new Date()) ? "" : day.format(date) + " "
  return prefix + clock.format(date) + " " + suffix
}

export const missingSceneLabel = "神隠し🍃"

export function createActivityDetails(button: HTMLElement) {
  const dialog = document.createElement("dialog")
  dialog.className = "activity-details activity-voyage"
  dialog.setAttribute("aria-label", "罗盘 · 活动详情")
  const header = element("div", undefined, "activity-details-header")
  header.append(element("strong", "罗盘 · 活动详情"))
  const close = document.createElement("button")
  close.type = "button"
  close.setAttribute("aria-label", "关闭活动详情")
  close.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>'
  header.append(close)
  const body = element("div", undefined, "activity-details-body")
  let loadingStartedAt = 0
  let renderTimer: ReturnType<typeof setTimeout> | undefined
  body.setAttribute("aria-busy", "true")
  dialog.append(header, body)
  document.body.append(dialog)
  close.addEventListener("click", () => void closeSiteDialog(dialog))
  dialog.addEventListener("close", () => {if(dialog.open)return;
    clearTimeout(renderTimer)
    button.setAttribute("aria-expanded", "false")
  })
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return
    const rect = dialog.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) void closeSiteDialog(dialog)
  })
  let lastView = ""
  return {
    get isOpen() { return dialog.open },
    open() {
      if (!dialog.open) {
        clearTimeout(renderTimer)
        lastView = ""
        loadingStartedAt = performance.now()
        const loader = element("div", undefined, "activity-details-loading")
        loader.setAttribute("role", "status")
        loader.setAttribute("aria-label", "正在加载活动详情")
        const spinner = element("span", undefined, "activity-details-spinner")
        spinner.setAttribute("aria-hidden", "true")
        loader.append(spinner)
        body.replaceChildren(loader)
        body.classList.remove("is-ready")
        body.setAttribute("aria-busy", "true")
        showSiteDialog(dialog)
        button.setAttribute("aria-expanded", "true")
      }
    },
    render(data: ActivityDetails) {
      if (!dialog.open) return
      const wait = 300 - (performance.now() - loadingStartedAt)
      if (wait > 0) {
        clearTimeout(renderTimer)
        renderTimer = setTimeout(() => this.render(data), wait)
        return
      }
      const current = data.scene
      const primary = data.threads.find(t => t.role === "primary")
      const branches = new Map<string, ActivityDetails["threads"][number]>()
      if (current) {
        for (const thread of data.threads) {
          const title = thread.name?.trim()
          if (thread.role !== "secondary" || !title || title === current || branches.has(title)) continue
          branches.set(title, thread)
          if (branches.size === 2) break
        }
      }
      const view = JSON.stringify([current, primary, [...branches], data.previousScene, day.format(new Date())])
      if (lastView === view) return
      lastView = view
      const scrollTop = body.scrollTop
      body.replaceChildren()
      body.setAttribute("aria-busy", "false")
      body.classList.add("is-ready")
      const hero = element("div", undefined, "voyage-now")
      hero.dataset.state = current ? "active" : "unknown"
      const star = element("span", undefined, "voyage-beacon")
      star.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><g class="voyage-supernova-rays" fill="currentColor"><path d="m32 3 5 24 24 5-24 5-5 24-5-24-24-5 24-5Z"/><path opacity=".4" d="m12 12 20 13 20-13-13 20 13 20-20-13-20 13 13-20Z"/></g><circle cx="32" cy="32" r="7" fill="currentColor"/><circle cx="32" cy="32" r="3.5" fill="#fff9e9"/></svg>'
      star.setAttribute("aria-hidden", "true")
      const caption = (role: string, stamp: string) => {
        const line = element("div", undefined, "voyage-caption")
        line.append(element("span", role))
        if (stamp) line.append(element("small", stamp))
        return line
      }
      const heading = element("div", undefined, "voyage-content")
      heading.append(
        caption(current ? "主线" : "当前状态", sceneTime(primary?.startedAt ?? null, "开始")),
        element("strong", current || missingSceneLabel),
      )
      hero.append(star, heading)
      body.append(hero)
      for (const [title, thread] of branches) {
        const row = element("div", undefined, "voyage-branch")
        row.append(caption("并行", sceneTime(thread.startedAt, "开始")), element("strong", title))
        body.append(row)
      }
      const previous = data.previousScene
      if (previous?.name) {
        const row = element("div", undefined, "voyage-previous")
        const history = element("span", undefined, "voyage-history")
        history.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 2.6-6.4L3 8m0-5v5h5M12 7v5l3 2"/></svg>'
        row.append(history, caption("上一站", sceneTime(previous.endedAt, "结束")), element("span", previous.name))
        body.append(row)
      }
      body.scrollTop = scrollTop
    },
    destroy() { clearTimeout(renderTimer); dialog.close(); dialog.remove() },
  }
}
