// From what a program damaged to rectangles of its buffer, and the size a surface has.
import type { Rect } from '../../seams.js'

export interface Geometry {
  scale: number
  transform: number
  source: Rect | null
  destination: { width: number, height: number } | null
}

/** The buffer's size as the surface sees it: turned, then divided by the buffer scale. */
function turned (buffer: { width: number, height: number }, g: Geometry): { width: number, height: number } {
  const side = (g.transform & 1) === 1
  return { width: (side ? buffer.height : buffer.width) / g.scale, height: (side ? buffer.width : buffer.height) / g.scale }
}

/** wl_output.transform: the point of the buffer that shows the surface's point (x, y). */
function turn (transform: number, { width: w, height: h }: { width: number, height: number }, x: number, y: number): { x: number, y: number } {
  const out = [[x, y], [h - y, x], [w - x, h - y], [y, w - x], [w - x, y], [h - y, w - x], [x, h - y], [y, x]][transform] ?? [x, y]
  return { x: out[0] ?? x, y: out[1] ?? y }
}

const MAX_DAMAGE = 64

/** Adds a rectangle of damage; a long list becomes the one rectangle around it. */
export function collect (list: Rect[], rect: Rect): void {
  if (rect.width <= 0 || rect.height <= 0) return
  list.push(rect)
  if (list.length <= MAX_DAMAGE) return
  const x = Math.min(...list.map(r => r.x)), y = Math.min(...list.map(r => r.y))
  list.splice(0, list.length, { x, y, width: Math.max(...list.map(r => r.x + r.width)) - x, height: Math.max(...list.map(r => r.y + r.height)) - y })
}

export function contentSize (buffer: { width: number, height: number }, g: Geometry): { width: number, height: number } {
  if (g.destination !== null) return g.destination
  if (g.source !== null) return { width: g.source.width, height: g.source.height }
  const size = turned(buffer, g)
  return { width: Math.floor(size.width), height: Math.floor(size.height) }
}

export function bufferDamage (surface: readonly Rect[], pixels: readonly Rect[], buffer: { width: number, height: number }, g: Geometry): Rect[] {
  const whole: Rect = { x: 0, y: 0, width: buffer.width, height: buffer.height }
  const size = contentSize(buffer, g)
  const upright = turned(buffer, g)
  const from = g.source ?? { x: 0, y: 0, ...upright }
  const kx = from.width / size.width
  const ky = from.height / size.height
  const mapped = surface.map(r => {
    const a = turn(g.transform, upright, from.x + r.x * kx, from.y + r.y * ky)
    const b = turn(g.transform, upright, from.x + (r.x + r.width) * kx, from.y + (r.y + r.height) * ky)
    const x = Math.floor(Math.min(a.x, b.x) * g.scale), y = Math.floor(Math.min(a.y, b.y) * g.scale)
    return { x, y, width: Math.ceil(Math.max(a.x, b.x) * g.scale) - x, height: Math.ceil(Math.max(a.y, b.y) * g.scale) - y }
  })
  const out: Rect[] = []
  for (const r of [...pixels, ...mapped]) {
    const x = Math.max(0, r.x), y = Math.max(0, r.y)
    const width = Math.min(whole.width, r.x + r.width) - x, height = Math.min(whole.height, r.y + r.height) - y
    if (width > 0 && height > 0) out.push({ x, y, width, height })
  }
  return out
}
