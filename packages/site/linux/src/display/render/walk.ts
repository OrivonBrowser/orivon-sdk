// The surfaces of a window from bottom to top, each with the place of its origin in window units.
import type { Rect, SurfaceState, WindowState } from '../../seams.js'

export type Lookup = (id: number) => SurfaceState | undefined

export interface Node { state: SurfaceState, x: number, y: number }

const DEPTH = 32

export function tree (window: WindowState, lookup: Lookup, seen: Set<number> = new Set()): Node[] {
  const nodes: Node[] = []
  const root = lookup(window.surface)
  if (!root) return nodes
  const visit = (state: SurfaceState, x: number, y: number, depth: number): void => {
    // A surface with no content hides its subsurfaces with it; a surface is shown once, whatever a program says.
    if (!state.content || depth > DEPTH || seen.has(state.id)) return
    seen.add(state.id)
    const children = (list: SurfaceState['below']): void => {
      for (const child of list) {
        const next = lookup(child.surface)
        if (next) visit(next, x + child.x, y + child.y, depth + 1)
      }
    }
    children(state.below)
    nodes.push({ state, x, y })
    children(state.above)
  }
  visit(root, window.x - window.geometry.x, window.y - window.geometry.y, 0)
  return nodes
}

/** The window's geometry, or the size of its surface where a program named none. */
export function geometryOf (window: WindowState, lookup: Lookup): Rect {
  const { width, height } = window.geometry
  const size = width > 0 && height > 0 ? { width, height } : lookup(window.surface)?.size ?? { width: 0, height: 0 }
  return { x: window.x, y: window.y, width: size.width, height: size.height }
}
