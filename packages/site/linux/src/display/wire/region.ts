// wl_region: rectangles added and taken away, kept as rectangles that do not overlap.
import type { Rect } from '../../seams.js'
import type { WlRegionRequests } from './gen/core.js'
import type { Resource } from './object.js'

const MAX_RECTS = 256

/** `from` without `cut`. */
export function subtract (from: Rect, cut: Rect): Rect[] {
  const x1 = Math.max(from.x, cut.x), y1 = Math.max(from.y, cut.y)
  const x2 = Math.min(from.x + from.width, cut.x + cut.width), y2 = Math.min(from.y + from.height, cut.y + cut.height)
  if (x1 >= x2 || y1 >= y2) return [from]
  return [
    { x: from.x, y: from.y, width: from.width, height: y1 - from.y },
    { x: from.x, y: y2, width: from.width, height: from.y + from.height - y2 },
    { x: from.x, y: y1, width: x1 - from.x, height: y2 - y1 },
    { x: x2, y: y1, width: from.x + from.width - x2, height: y2 - y1 },
  ].filter(r => r.width > 0 && r.height > 0)
}

export class Region {
  private list: Rect[] = []

  constructor (resource: Resource) {
    resource.implement<WlRegionRequests>({
      destroy: () => {},
      add: (x, y, width, height) => {
        if (width <= 0 || height <= 0) return
        const rect = { x, y, width, height }
        this.list = [...this.list.flatMap(r => subtract(r, rect)), rect]
        if (this.list.length > MAX_RECTS) throw resource.error(0, 'the region has too many rectangles')
      },
      subtract: (x, y, width, height) => {
        this.list = this.list.flatMap(r => subtract(r, { x, y, width, height }))
        if (this.list.length > MAX_RECTS) throw resource.error(0, 'the region has too many rectangles')
      },
    }, this)
  }

  rects (): Rect[] { return this.list.map(r => ({ ...r })) }
}
