// What is under a point: the topmost surface that takes input there, or a part of a window's frame.
import type { Renderer, SurfaceState, WindowState } from '../../seams.js'
import { frameAt, framed, type FramePart } from './frame.js'
import { geometryOf, tree, type Lookup } from './walk.js'

/** `edges` says which sides a resize moves; `button` marks the maximize button, which is part of the title. */
export type Hit = NonNullable<ReturnType<Renderer['hit']>> & Pick<FramePart, 'edges' | 'button'>

function takes (state: SurfaceState, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= state.size.width || y >= state.size.height) return false
  return state.input?.some((r) => x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height) ?? true
}

export function hit (windows: readonly WindowState[], lookup: Lookup, canvas: { width: number, height: number }, x: number, y: number): Hit | undefined {
  for (let i = windows.length - 1; i >= 0; i--) {
    const window = windows[i] as WindowState
    if (window.role === 'cursor' || window.role === 'drag') continue
    const nodes = tree(window, lookup)
    if (nodes.length === 0) continue
    const geometry = geometryOf(window, lookup)
    if (framed(window, geometry.width, geometry.height, canvas)) {
      const found = frameAt(x - geometry.x, y - geometry.y, geometry.width, geometry.height)
      // Coordinates of a frame are those of the window's surface, so the title bar has a negative y.
      if (found) return { window: window.id, surface: window.surface, x: x - window.x + window.geometry.x, y: y - window.y + window.geometry.y, ...found }
    }
    for (let j = nodes.length - 1; j >= 0; j--) {
      const node = nodes[j] as (typeof nodes)[number]
      const local = { x: x - node.x, y: y - node.y }
      if (takes(node.state, local.x, local.y)) return { window: window.id, surface: node.state.id, ...local, part: 'client' }
    }
  }
  return undefined
}
