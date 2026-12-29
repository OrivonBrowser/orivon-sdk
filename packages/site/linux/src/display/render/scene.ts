// The frame to draw as a flat list of textured or plain rectangles, bottom to top.
import type { Rect, WindowState } from '../../seams.js'
import { format, Order } from './formats.js'
import { framed, frameRects } from './frame.js'
import { inner, place, type Placement } from './geometry.js'
import { intersect, empty } from './rect.js'
import type { Surfaces } from './surfaces.js'
import { SIDE_COLOUR, type TitleBars } from './titlebar.js'
import { geometryOf, tree, type Lookup } from './walk.js'

export type Paint =
  | { kind: 'texture', handle: WebGLTexture, order: Order, placement: Placement }
  | { kind: 'colour', colour: readonly [number, number, number] }

export interface Item {
  key: string
  dest: Rect
  opaque: Rect[]        // parts that hide what is under them
  paint: Paint
  look: string          // changes when the item must be drawn again
  surface?: number
}

export interface Screen { width: number, height: number, scale: number }   // window units, and device pixels for one

const flat = (dest: Rect, map: { a: number, b: number, c: number, d: number, e: number, f: number }): string =>
  `${dest.x},${dest.y},${dest.width},${dest.height},${map.a},${map.b},${map.c},${map.d},${map.e},${map.f}`

export function scene (windows: readonly WindowState[], surfaces: Surfaces, bars: TitleBars, screen: Screen): Item[] {
  const items: Item[] = []
  const lookup: Lookup = (id) => surfaces.get(id)?.state
  const seen = new Set<number>()
  const titled = new Set<number>()
  const { scale } = screen
  for (const window of windows) {
    const nodes = tree(window, lookup, seen)
    if (nodes.length === 0) continue
    const geometry = geometryOf(window, lookup)
    if (framed(window, geometry.width, geometry.height, screen)) {
      const device = { x: Math.round(window.x * scale), y: Math.round(window.y * scale), width: Math.round(geometry.width * scale), height: Math.round(geometry.height * scale) }
      const { bar, sides } = frameRects(device, scale)
      const { handle, key } = bars.get(window.id, window.title, window.active, bar.width, bar.height)
      titled.add(window.id)
      const placement = { dest: bar, map: { a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 }, clamp: { x: 0, y: 0, width: bar.width, height: bar.height }, nearest: true }
      items.push({ key: `t${window.id}`, dest: bar, opaque: [bar], paint: { kind: 'texture', handle, order: Order.Rgb1, placement }, look: `${bar.x},${bar.y}:${key}` })
      sides.forEach((dest, side) => {
        items.push({ key: `e${window.id}.${side}`, dest, opaque: [dest], paint: { kind: 'colour', colour: SIDE_COLOUR }, look: `${dest.x},${dest.y},${dest.width},${dest.height}` })
      })
    }
    for (const node of nodes) {
      const surface = surfaces.get(node.state.id)
      const content = node.state.content
      if (!surface?.texture || !content) continue
      const placement = place(node.state, node.x, node.y, scale)
      if (!placement) continue
      const { dest } = placement
      const known = content.kind === 'pixels' ? format(content.format) : undefined
      const order = known?.order ?? Order.Rgba
      const opaque = known?.opaque ? [dest] : node.state.opaque.map((r) => intersect(inner(r, node.x, node.y, scale), dest)).filter((r) => !empty(r))
      const look = `${flat(dest, placement.map)}:${order}:${opaque.map((r) => `${r.x},${r.y},${r.width},${r.height}`).join(';')}`
      items.push({ key: `s${node.state.id}`, dest, opaque, paint: { kind: 'texture', handle: surface.texture.handle, order, placement }, look, surface: node.state.id })
    }
  }
  bars.keep(titled)
  return items
}
