// Which parts of the canvas differ from the frame before.
import type { Rect } from '../../seams.js'
import { damaged } from './geometry.js'
import { add, contains } from './rect.js'
import type { Item } from './scene.js'
import type { Surfaces } from './surfaces.js'

export interface Drawn { index: number, dest: Rect, look: string }

export function changes (before: ReadonlyMap<string, Drawn>, items: readonly Item[], surfaces: Surfaces): { rects: Rect[], drawn: Map<string, Drawn> } {
  const rects: Rect[] = []
  const drawn = new Map<string, Drawn>()
  let highest = -1
  items.forEach((item, index) => {
    drawn.set(item.key, { index, dest: item.dest, look: item.look })
    const old = before.get(item.key)
    // An item that now comes after one it was under changes what shows where they overlap.
    const moved = old !== undefined && old.index < highest
    if (old) highest = Math.max(highest, old.index)
    if (!old || old.look !== item.look || moved) {
      add(rects, item.dest)
      if (old) add(rects, old.dest)
      return
    }
    if (item.surface === undefined || item.paint.kind !== 'texture') return
    const changed = surfaces.get(item.surface)?.changed
    if (!changed) return
    const { placement } = item.paint
    for (const rect of changed === 'all' ? [item.dest] : changed.map((r) => damaged(placement, r))) {
      // New pixels under an opaque part of what lies above cannot be seen: nothing is drawn for them.
      if (!items.some((above, j) => j > index && above.opaque.some((solid) => contains(solid, rect)))) add(rects, rect)
    }
  })
  for (const [key, old] of before) if (!drawn.has(key)) add(rects, old.dest)
  return { rects, drawn }
}
