// Arithmetic on rectangles of whole device pixels.
import type { Rect } from '../../seams.js'

export const empty = (a: Rect): boolean => a.width <= 0 || a.height <= 0

export function intersect (a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  return { x, y, width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x), height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y) }
}

export function union (a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y }
}

export const contains = (a: Rect, b: Rect): boolean =>
  b.x >= a.x && b.y >= a.y && b.x + b.width <= a.x + a.width && b.y + b.height <= a.y + a.height

export const same = (a: Rect, b: Rect): boolean => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

/** What of `a` lies outside every rectangle of `holes`. */
export function subtract (a: Rect, holes: readonly Rect[]): Rect[] {
  let left = empty(a) ? [] : [a]
  for (const hole of holes) {
    const next: Rect[] = []
    for (const part of left) {
      const cut = intersect(part, hole)
      if (empty(cut)) { next.push(part); continue }
      const bottom = cut.y + cut.height
      const right = cut.x + cut.width
      if (cut.y > part.y) next.push({ x: part.x, y: part.y, width: part.width, height: cut.y - part.y })
      if (bottom < part.y + part.height) next.push({ x: part.x, y: bottom, width: part.width, height: part.y + part.height - bottom })
      if (cut.x > part.x) next.push({ x: part.x, y: cut.y, width: cut.x - part.x, height: cut.height })
      if (right < part.x + part.width) next.push({ x: right, y: cut.y, width: part.x + part.width - right, height: cut.height })
    }
    left = next
  }
  return left
}

/** Adds a rectangle to a list of changes, which becomes one bounding box once it is long. */
export function add (list: Rect[], rect: Rect, limit = 8): void {
  if (empty(rect)) return
  if (list.some((other) => contains(other, rect))) return
  list.push(rect)
  if (list.length <= limit) return
  const box = list.reduce(union)
  list.length = 0
  list.push(box)
}
