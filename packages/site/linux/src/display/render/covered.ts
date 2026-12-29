// Which surfaces nothing of is seen: outside the canvas, or wholly under the opaque parts of what lies above.
import type { Rect, WindowState } from '../../seams.js'
import { format } from './formats.js'
import { framed, frameRects } from './frame.js'
import { inner, place } from './geometry.js'
import { empty, intersect, subtract } from './rect.js'
import type { Screen } from './scene.js'
import { geometryOf, tree, type Lookup } from './walk.js'

/** Holes are cut one by one; a window under more than these is taken as seen. */
const HOLES = 64

export function covered (windows: readonly WindowState[], lookup: Lookup, screen: Screen): Set<number> {
  const hidden = new Set<number>()
  const above: Rect[] = []
  const seen = new Set<number>()
  const canvas = { x: 0, y: 0, width: Math.round(screen.width * screen.scale), height: Math.round(screen.height * screen.scale) }
  // Bottom to top is how the trees are made; what covers is then known from the top down.
  const trees = windows.map((window) => ({ window, nodes: tree(window, lookup, seen) }))
  for (const { window, nodes } of trees.reverse()) {
    // The pointer's picture and a dragged icon are small and move: they cover nothing and are always read.
    if (window.role === 'cursor' || window.role === 'drag' || nodes.length === 0) continue
    for (const node of nodes.reverse()) {
      const placement = place(node.state, node.x, node.y, screen.scale)
      const content = node.state.content
      if (!placement || !content) continue
      const dest = intersect(placement.dest, canvas)
      if (empty(dest) || (above.length <= HOLES && subtract(dest, above).length === 0)) { hidden.add(node.state.id); continue }
      if (content.kind === 'pixels' && format(content.format)?.opaque === true) above.push(dest)
      else for (const rect of node.state.opaque) {
        const solid = intersect(inner(rect, node.x, node.y, screen.scale), dest)
        if (!empty(solid)) above.push(solid)
      }
    }
    const geometry = geometryOf(window, lookup)
    if (framed(window, geometry.width, geometry.height, screen)) {
      const device = { x: Math.round(window.x * screen.scale), y: Math.round(window.y * screen.scale), width: Math.round(geometry.width * screen.scale), height: Math.round(geometry.height * screen.scale) }
      const { bar, sides } = frameRects(device, screen.scale)
      above.push(bar, ...sides)
    }
  }
  return hidden
}
