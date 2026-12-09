import { visitorRegionLabel, visitorRegionQuery } from "./visitorRegion"
import { visitorRecordIcon } from "./visitorCanvas"
import {visitorDistribution} from './visitorDistribution'
import { visitorHeaders, ownMeteorId } from "./visitorIdentity"
import { createInfiniteScroll } from "./infiniteScroll"
import { showSiteDialog, closeSiteDialog } from "./siteDialog"
import { createDatePicker } from "./datePicker"

type Visit = { id: string; region: string | null; city?: string | null; browser?: string | null; arrivedOn: string; lastSeenOn: string; firstSeenAt?: string; lastSeenAt?: string }
type Records = { total: number; page: number; pages: number; meteorId?: string; records: Visit[]; distributionTotal?: number; distribution: { region: string; count: number }[] }

const visitTime = (value: string | undefined, fallback: string) => value && Number.isFinite(Date.parse(value))
  ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value)) : fallback
const node = (tag: string, text = "", className = "") => {
  const el = document.createElement(tag)
  el.textContent = text
  if (className) el.className = className
  return el
}

export function setupVisitorDetails() {
  const trigger = document.querySelector<HTMLButtonElement>("[data-visitors-open]")
  if (!trigger) return
  const dialog = document.createElement("dialog")
  dialog.className = "activity-details visitor-details"
  dialog.setAttribute("aria-label", "彗星 · 来访记录")
  const header = node("div", "", "activity-details-header")
  header.append(node("strong", "彗星 · 来访记录"))
  const close = document.createElement("button")
  close.type = "button"
  close.setAttribute("aria-label", "关闭来访记录")
  close.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>'
  header.append(close)
  const body = node("div", "", "visitor-details-body")
  const chart = node("section", "", "visitor-distribution")
  chart.setAttribute("aria-label", "来访地区分布")
  const form = document.createElement("form")
  form.className = "visitor-details-filters"
  const region = document.createElement("input")
  region.type = "search"; region.placeholder = "省份或国家"; region.maxLength = 60
  region.setAttribute("aria-label", "按省份或国家查询")
  const datePicker = createDatePicker({ label: "首次来访日期", placeholder: "选择来访日期", clearable: true, onChange: () => {} })
  const rangeDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", year:"numeric", month:"2-digit", day:"2-digit" })
  const limitDates=()=>{const today=rangeDate.format(new Date()),start=new Date(`${today}T00:00:00+08:00`);start.setUTCDate(start.getUTCDate()-6);datePicker.set(datePicker.input.value,rangeDate.format(start),today)}
  limitDates()
  const date = datePicker.input
  const dateField = datePicker.element
  const search = document.createElement("button")
  search.type = "submit"; search.textContent = "查询"
  form.append(region, dateField, search)
  const rangeNote=node("p","＊ 表示国家。来访记录仅显示最近 7 天，地区统计保留历史数据。","visitor-details-caption")
  const results = node("div", "", "visitor-details-results")
  results.setAttribute("aria-live", "polite")
  const pagination = node("div", "", "infinite-scroll-trigger")
  const pageInfo = node("span")
  const retry = document.createElement("button")
  retry.type = "button"; retry.textContent = "重试"; retry.hidden = true
  pagination.append(pageInfo, retry)
  body.append(chart, rangeNote, form, results, pagination)
  dialog.append(header, body)
  document.body.append(dialog)
  const lifecycle = new AbortController()
  header.after(form)
  const seen = new Set<string>()
  let page = 0, hasMore = false, queryRegion = "", queryDay = ""
  const paging = createInfiniteScroll(pagination, () => load(true), { root: body, signal: lifecycle.signal })
  let rankingObserver: ResizeObserver | undefined
  let request: AbortController | undefined
  const load = async (append = false) => {
    paging.setEnabled(false)
    retry.hidden = true
    if (!append) { rankingObserver?.disconnect(); page = 0; seen.clear(); body.scrollTop = 0 }
    request?.abort()
    const pending = request = new AbortController()
    results.setAttribute("aria-busy", "true")
    if (!append) chart.setAttribute("aria-busy", "true")
    const loading = node("div", "", "visitor-details-loading")
    loading.append(node("span", "", "activity-details-spinner"), node("span", "正在追溯来访星迹…"))
    if (!append) results.replaceChildren(loading)
    pagination.hidden = !append
    pageInfo.textContent = append ? "正在追溯来访星迹…" : ""
    const started = performance.now()
    try {
      const params = new URLSearchParams({ page: String(page + 1), region: queryRegion, day: queryDay })
      const response = await fetch(`/api/visitors/records?${params}`, { credentials: "omit", cache: "no-store", headers: visitorHeaders(), signal: AbortSignal.any([pending.signal, AbortSignal.timeout(12000)]) })
      if (!response.ok) throw new Error("Unavailable")
      const data: Records = await response.json()
      if (!Array.isArray(data.records)) throw new Error("Invalid records")
      await new Promise(resolve => setTimeout(resolve, Math.max(0, 250 - (performance.now() - started))))
      if (pending.signal.aborted || !dialog.open) return
      page = data.page
      if (!append) {
        chart.replaceChildren(node("strong", "来访星系", "visitor-distribution-title"))
        const distribution = visitorDistribution(data.distribution)
        if (distribution.length) {
          const layout = node("div", "", "visitor-region-layout")
          const ring = node("div", "", "visitor-region-ring")
          const total = distribution.reduce((sum, item) => sum + item.count, 0)
          ring.append(node("strong", total.toLocaleString()), node("small", "颗彗星"))
          const ranking = node("div", "", "visitor-region-ranking")
          let end = 0
          const segments = distribution.map((item, index) => {
            const start = end
            end += item.percent
            return { color: `oklch(var(--region-lightness) var(--region-chroma) ${(235 + index * 137.508) % 360})`, range: `${start}% ${end}%` }
          })
          const highlight = (active: number) => {
            const stops = segments.map(({ color, range }, index) => {
              const fill = active < 0 || active === index ? color : `color-mix(in srgb, ${color} 35%, var(--light))`
              return `${fill} ${range}`
            })
            ring.style.setProperty("--region-segments", stops.length === 1 ? segments[0].color : `conic-gradient(${stops.join(", ")})`)
            Array.from(ranking.children).forEach((row, index) => row.classList.toggle("is-active", index === active))
          }
          distribution.forEach((item, index) => {
            const row = document.createElement("button")
            row.type = "button"
            row.style.setProperty("--region-color", segments[index].color)
            row.append(node("span", visitorRegionLabel(item.region)), node("span", `${item.count} 颗`), node("span", `${item.percent.toFixed(1)}%`))
            row.onpointerenter = row.onfocus = row.onclick = () => highlight(index)
            ranking.append(row)
          })
          const restoreFocus = () => highlight(Array.from(ranking.children).indexOf(document.activeElement!))
          ranking.onpointerleave = restoreFocus
          ranking.addEventListener("focusout", () => queueMicrotask(restoreFocus))
          highlight(-1)
          layout.append(ring, ranking)
          chart.append(layout)
          const updateEdges = () => {
            ranking.toggleAttribute("data-fade-top", ranking.scrollTop > 1)
            ranking.toggleAttribute("data-fade-bottom", ranking.scrollHeight - ranking.clientHeight - ranking.scrollTop > 1)
          }
          ranking.addEventListener("scroll", updateEdges, { passive: true })
          rankingObserver = new ResizeObserver(updateEdges)
          rankingObserver.observe(ranking)
          updateEdges()
        }
        if (!distribution.length) chart.append(node("p", "暂无对应地区记录", "visitor-details-caption"))
      }
      const list = append ? results.querySelector(".visitor-records") || node("ol", "", "visitor-records") : node("ol", "", "visitor-records")
      for (const visit of data.records) {
        if (seen.has(visit.id)) continue
        seen.add(visit.id)
        const item = node("li", "", "visitor-record")
        const own = (data.meteorId ?? ownMeteorId()) === visit.id
        if (own) item.classList.add("is-own")
        const mark = visitorRecordIcon(visit, own)
        const info = node("div", "", "visitor-record-info")
        const location = [visitorRegionLabel(visit.region), visit.city && visit.city !== visit.region ? visit.city : null].filter(Boolean).join(" · ")
        info.append(node("strong", location), node("span", own ? "你的彗星" : `星迹 ${visit.id.slice(0, 6).toUpperCase()}`, "visitor-record-code"))
        const dates = node("div", "", "visitor-record-dates")
        const lastTime = node("time", visitTime(visit.lastSeenAt, visit.lastSeenOn))
        if (visit.lastSeenAt) lastTime.setAttribute("datetime", visit.lastSeenAt)
        dates.append(node("span", visit.browser || "深空", "visitor-record-browser"), lastTime)
        item.append(mark, info, dates)
        list.append(item)
      }
      if (!append) results.replaceChildren(data.records.length ? list : node("div", "没有找到对应的来访星迹", "visitor-details-loading"))
      hasMore = data.page < data.pages && data.records.length > 0
      pagination.hidden = !hasMore
      pageInfo.textContent = ""
      paging.setEnabled(hasMore)
    } catch {
      if (!pending.signal.aborted && dialog.open) {
        if (!append) { results.replaceChildren(node("div", "信号暂不可达，请重新查询", "visitor-details-loading")); chart.replaceChildren() }
        pagination.hidden = false
        pageInfo.textContent = append ? "信号暂不可达" : ""
        retry.hidden = false
      }
    } finally { if (!pending.signal.aborted) { results.setAttribute("aria-busy", "false"); chart.setAttribute("aria-busy", "false") } }
  }
  const open = () => {
    if (dialog.open) return
    limitDates()
    showSiteDialog(dialog)
    trigger.setAttribute("aria-expanded", "true")
    void load()
  }
  trigger.addEventListener("click", open)
  close.addEventListener("click", () => void closeSiteDialog(dialog))
  dialog.addEventListener("close", () => { if(dialog.open)return;rankingObserver?.disconnect();datePicker.close(); paging.setEnabled(false); request?.abort(); trigger.setAttribute("aria-expanded", "false") })
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return
    const rect = dialog.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) void closeSiteDialog(dialog)
  })
  form.addEventListener("submit", event => { event.preventDefault(); queryRegion = visitorRegionQuery(region.value); queryDay = date.value; void load() })
  retry.addEventListener("click", () => void load(page > 0))
  window.addCleanup(() => { rankingObserver?.disconnect(); lifecycle.abort(); request?.abort(); trigger.removeEventListener("click", open); dialog.close(); dialog.remove() })
}
