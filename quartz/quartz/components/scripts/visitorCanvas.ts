import { visitorRegionLabel } from "./visitorRegion"
export type VisitorMeteor = { id: string; arrivedOn: string; region?: string | null }
export type VisitorSkyData = { meteors: VisitorMeteor[]; meteorId?: string }
export type CometBody = {
  id: string; label: string; own: boolean; color: string; radius: number; phase: number; period: number
  rx: number; ry: number; cosTilt: number; sinTilt: number; offsetX: number; offsetY: number
  x: number; y: number; scale: number; trail: Float64Array
}
const colors = ['#638fa8', '#9984aa', '#699d91', '#ae905c', '#758faf']
export function visitorCanvasBodies(data: VisitorSkyData, width: number, height: number, ownId?: string) {
  const times = data.meteors.map(m => Date.parse(m.arrivedOn)).filter(Number.isFinite)
  const earliest = Math.min(...times), latest = Math.max(...times)
  const count = Math.min(500, data.meteors.length), sparse = Math.max(0, 1 - (count - 1) / 15)
  const bodies: CometBody[] = []
  for (const meteor of data.meteors.slice(0, 500)) {
    if (!/^[a-f\d]{24}$/.test(meteor.id) || !/^\d{4}-\d{2}-\d{2}$/.test(meteor.arrivedOn)) continue
    let seed = parseInt(meteor.id.slice(0, 8), 16) || 1
    const random = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296 }
    const arrival = Date.parse(meteor.arrivedOn)
    const recency = latest > earliest ? Math.max(0, Math.min(1, (arrival - earliest) / (latest - earliest))) : 1
    const own = (data.meteorId ?? ownId) === meteor.id
    const radius = own ? (0.9 + 3.8 + 1.1) * 1.55 + 0.5 : 0.9 + recency ** 1.8 * 3.8 + sparse * 1.1
    const color = own ? '#83d9ff' : colors[Math.floor(random() * colors.length)]
    const family = Math.floor(random() * 4)
    const rx = width * (.27 + family * .045 + random() * .025) * (1 - sparse * .32)
    const ry = height * (.12 + family * .045 + random() * .025) * (1 - sparse * .15)
    const tilt = (-26 + family * 14) * Math.PI / 180
    const randomPhase = random() * Math.PI * 2
    const phase = sparse > 0 ? bodies.length / Math.max(1, count) * Math.PI * 2 + randomPhase * .18 : randomPhase
    bodies.push({ id: meteor.id, label: `${own ? '你的彗星 · ' : ''}${visitorRegionLabel(meteor.region)} · ${meteor.arrivedOn}`,
      own, color, radius, phase, period: 35 + random() * 90, rx, ry, cosTilt: Math.cos(tilt), sinTilt: Math.sin(tilt),
      offsetX: (random() - .5) * width * .08, offsetY: (random() - .5) * height * .12,
      x: 0, y: 0, scale: 1, trail: new Float64Array(((own ? 14 : 7) + 1) * 2) })
  }
  // Preserve SVG painting and hit-test priority: the owner's comet is on top.
  return { sparse, bodies: [...bodies.filter(body => !body.own), ...bodies.filter(body => body.own)] }
}
export function updateVisitorComet(body: CometBody, elapsed: number, sparse: number, width: number, height: number) {
  const angle = body.phase + elapsed / body.period * Math.PI * 2, front = (Math.sin(angle) + 1) / 2
  body.scale = .38 + sparse * .24 + front * (.62 - sparse * .24)
  const arc = (.12 + front * .2) * (1 + sparse * .55) * (body.own ? 2.1 : 1)
  for (let i = 0; i < body.trail.length / 2; i++) {
    const at = angle - arc * i / 7, x = Math.cos(at) * body.rx, y = Math.sin(at) * body.ry
    body.trail[i * 2] = width / 2 + body.offsetX + x * body.cosTilt - y * body.sinTilt
    body.trail[i * 2 + 1] = height / 2 + body.offsetY + x * body.sinTilt + y * body.cosTilt
  }
  body.x = body.trail[0]; body.y = body.trail[1]
  return front
}
export function hitVisitorComet(bodies: CometBody[], x: number, y: number) {
  for (let i = bodies.length - 1; i >= 0; i--) {
    const body = bodies[i], radius = (body.own ? 44 : 20) * body.scale
    if ((body.x - x) ** 2 + (body.y - y) ** 2 <= radius ** 2) return body
  }
}

function cometHead(body: CometBody, ratio: number) {
  const radius = body.radius * (body.own ? .96 : .83)
  const extent = radius * 2.1 + 1, image = document.createElement('canvas')
  image.width = image.height = Math.ceil(extent * 2 * ratio)
  const paint = image.getContext('2d')!
  paint.setTransform(ratio, 0, 0, ratio, image.width / 2, image.height / 2)
  const halo = paint.createRadialGradient(0, 0, 0, 0, 0, radius * 2.1)
  halo.addColorStop(0, body.color + (body.own ? '55' : '36'))
  halo.addColorStop(1, body.color + '00')
  paint.fillStyle = halo
  paint.fillRect(-extent, -extent, extent * 2, extent * 2)

  const core = paint.createLinearGradient(0, -radius, 0, radius)
  core.addColorStop(0, body.own ? '#ffe3a5' : '#e5f0f5')
  core.addColorStop(.52, body.own ? '#e9bc6c' : body.color)
  core.addColorStop(1, body.own ? '#b7813b' : body.color)
  paint.fillStyle = core
  const spread = radius * .76, inset = radius * .19
  paint.beginPath()
  paint.moveTo(0, -radius)
  paint.quadraticCurveTo(inset, -inset, spread, 0)
  paint.quadraticCurveTo(inset, inset, 0, radius)
  paint.quadraticCurveTo(-inset, inset, -spread, 0)
  paint.quadraticCurveTo(-inset, -inset, 0, -radius)
  paint.fill()
  return { image, extent: image.width / ratio / 2 }
}

function drawComet(context: CanvasRenderingContext2D, body: CometBody, front: number, head: ReturnType<typeof cometHead>) {
  const { trail } = body
  const last = trail.length - 2
  const tailWidth = body.radius * body.scale * (body.own ? .32 : .25)
  context.globalAlpha = (body.own ? .78 : .63) * (.32 + front * .68)
  context.fillStyle = body.color
  context.beginPath()
  context.moveTo(trail[last], trail[last + 1])
  // Trace both sides of the orbit samples as a single tapering ribbon.
  for (const side of [-1, 1]) {
    const first = side < 0 ? last - 2 : 0
    const end = side < 0 ? -2 : last
    for (let i = first; i !== end; i += side * 2) {
      const previous = Math.max(0, i - 2), next = i + 2
      const dx = trail[next] - trail[previous], dy = trail[next + 1] - trail[previous + 1]
      const offset = side * tailWidth * (1 - i / last) ** 1.65 / (Math.hypot(dx, dy) || 1)
      context.lineTo(trail[i] - dy * offset, trail[i + 1] + dx * offset)
    }
  }
  context.closePath()
  context.fill()

  context.globalAlpha = body.own ? 1 : .68 + front * .25
  const extent = head.extent * body.scale
  context.drawImage(head.image, body.x - extent, body.y - extent, extent * 2, extent * 2)
}

export function visitorRecordIcon(meteor: VisitorMeteor, own: boolean) {
  const canvas = document.createElement("canvas")
  canvas.className = "visitor-record-mark"
  canvas.setAttribute("aria-hidden", "true")
  const size = 28, ratio = Math.min(window.devicePixelRatio || 1, 3)
  canvas.width = canvas.height = Math.ceil(size * ratio)
  const ctx = canvas.getContext("2d")
  const { bodies, sparse } = visitorCanvasBodies({ meteors: [meteor], meteorId: own ? meteor.id : undefined }, 120, 80)
  const body = bodies[0]
  if (!ctx || !body) return canvas
  const front = updateVisitorComet(body, 0, sparse, 120, 80)
  const head = cometHead(body, ratio)
  const pad = head.extent * body.scale
  let left = body.x - pad, right = body.x + pad, top = body.y - pad, bottom = body.y + pad
  for (let i = 0; i < body.trail.length; i += 2) {
    left = Math.min(left, body.trail[i]); right = Math.max(right, body.trail[i])
    top = Math.min(top, body.trail[i + 1]); bottom = Math.max(bottom, body.trail[i + 1])
  }
  const scale = (canvas.width - 2 * ratio) / Math.max(right - left, bottom - top)
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.scale(scale, scale)
  ctx.translate(-(left + right) / 2, -(top + bottom) / 2)
  drawComet(ctx, body, front, head)
  return canvas
}

export function createVisitorCanvas(options: {
  data: VisitorSkyData; width: number; height: number; epoch: number; ownId?: string
  reducedMotion: boolean; visible: () => boolean
}) {
  const { width, height, epoch, reducedMotion } = options
  const canvas = document.createElement('canvas'), tooltip = document.createElement('div')
  canvas.className = 'visitor-canvas'
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', '每颗彗星代表一个独立浏览器的来访')
  tooltip.className = 'home-visitor-tooltip'; tooltip.hidden = true; tooltip.setAttribute('role', 'status')
  const ratio = Math.min(window.devicePixelRatio || 1, 3)
  canvas.width = Math.ceil(width * ratio); canvas.height = Math.ceil(height * ratio)
  const context = canvas.getContext('2d', { alpha: true })
  if (!context) throw Error('Canvas unavailable')
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  const { bodies, sparse } = visitorCanvasBodies(options.data, width, height, options.ownId)
  const sprites = new Map<string, { image: HTMLCanvasElement; extent: number }>()
  const heads = bodies.map(body => {
    const key = `${body.radius}:${body.color}:${body.own}`
    let sprite = sprites.get(key)
    if (sprite) return sprite
    sprite = cometHead(body, ratio)
    sprites.set(key, sprite)
    return sprite
  })
  let frame = 0, disposed = false, painted = false, lastPaint = -Infinity
  let pointer: { x: number; y: number } | undefined
  const refreshTooltip = () => {
    const body = pointer && hitVisitorComet(bodies, pointer.x, pointer.y)
    if (!body) { tooltip.hidden = true; return }
    if (tooltip.textContent !== body.label) tooltip.textContent = body.label
    tooltip.dataset.own = String(body.own); tooltip.hidden = false
  }
  const move = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect()
    pointer = { x: (event.clientX - box.left) * width / box.width, y: (event.clientY - box.top) * height / box.height }
    tooltip.style.left = `${Math.max(8, Math.min(width - 8, pointer.x))}px`
    tooltip.style.top = `${Math.max(8, Math.min(height - 8, pointer.y))}px`
    tooltip.dataset.side = pointer.x > width * .62 ? 'left' : 'right'
    refreshTooltip()
  }
  const leave = () => { pointer = undefined; tooltip.hidden = true }
  canvas.addEventListener('pointerenter', move); canvas.addEventListener('pointerdown', move)
  canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerleave', leave)
  const paint = (now: number) => {
    if (disposed) return
    if (painted && !canvas.isConnected) { dispose(); return }
    if (!painted || (options.visible() && !document.hidden && now - lastPaint >= 32)) {
      lastPaint = now; painted = true
      const elapsed = reducedMotion ? 0 : (now - epoch) / 1000
      context.clearRect(0, 0, width, height)
      for (let index = 0; index < bodies.length; index++) {
        const body = bodies[index], front = updateVisitorComet(body, elapsed, sparse, width, height)
        drawComet(context, body, front, heads[index])
      }
      context.globalAlpha = 1
      refreshTooltip()
    }
    if (!reducedMotion) frame = requestAnimationFrame(paint)
  }
  const dispose = () => {
    if (disposed) return
    disposed = true; cancelAnimationFrame(frame)
    canvas.removeEventListener('pointerenter', move); canvas.removeEventListener('pointerdown', move)
    canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerleave', leave)
    sprites.clear()
  }
  // Paint after the caller has attached the canvas and tooltip.
  frame = requestAnimationFrame(paint)
  return { canvas, tooltip, dispose }
}
