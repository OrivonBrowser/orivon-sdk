// The plain frame of a window that has none of its own: where its parts are, and what a point on it is.
import type { Rect, WindowState } from '../../seams.js'

export const TITLE_HEIGHT = 30
export const BUTTON_WIDTH = 30
const GRIP = 6     // how far outside the frame a resize can be started
const TOP_GRIP = 4 // and how far inside the title bar

/** The bits of xdg_toplevel.resize_edge. */
export const Edge = { Top: 1, Bottom: 2, Left: 4, Right: 8 } as const
export type Edge = typeof Edge[keyof typeof Edge]

export interface FramePart { part: 'title' | 'edge' | 'close', edges?: number, button?: 'maximize' }

/** Whether the window gets a frame: none when it has its own, or fills the canvas. */
export function framed (window: WindowState, width: number, height: number, canvas: { width: number, height: number }): boolean {
  if (window.role !== 'toplevel' || !window.decorated || window.maximized || window.fullscreen) return false
  return !(window.x <= 0 && window.y <= 0 && window.x + width >= canvas.width && window.y + height >= canvas.height)
}

/** What of the frame is at (x, y), counted from the top left corner of the window's geometry. */
export function frameAt (x: number, y: number, width: number, height: number): FramePart | undefined {
  const inside = x >= 0 && x < width && y >= -TITLE_HEIGHT && y < height
  if (inside && y >= 0) return undefined
  if (inside && y >= -TITLE_HEIGHT + TOP_GRIP) {
    if (x >= width - BUTTON_WIDTH) return { part: 'close' }
    return x >= width - 2 * BUTTON_WIDTH ? { part: 'title', button: 'maximize' } : { part: 'title' }
  }
  if (x < -GRIP || x >= width + GRIP || y < -TITLE_HEIGHT - GRIP || y >= height + GRIP) return undefined
  const corner = 2 * GRIP
  const edges = (y < -TITLE_HEIGHT + corner ? Edge.Top : y >= height - (inside ? 0 : corner) ? Edge.Bottom : 0) |
    (x < (inside ? 0 : corner) ? Edge.Left : x >= width - (inside ? 0 : corner) ? Edge.Right : 0)
  return edges ? { part: 'edge', edges } : undefined
}

/** The title bar and the three sides, in device pixels, around a geometry given in device pixels. */
export function frameRects (geometry: Rect, scale: number): { bar: Rect, sides: Rect[] } {
  const line = Math.max(1, Math.round(scale))
  const height = Math.round(TITLE_HEIGHT * scale)
  const x = geometry.x - line
  const width = geometry.width + 2 * line
  return {
    bar: { x, y: geometry.y - height, width, height },
    sides: [
      { x, y: geometry.y, width: line, height: geometry.height },
      { x: geometry.x + geometry.width, y: geometry.y, width: line, height: geometry.height },
      { x, y: geometry.y + geometry.height, width, height: line }
    ]
  }
}
