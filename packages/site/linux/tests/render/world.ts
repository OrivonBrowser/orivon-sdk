// Synthetic programs: surfaces whose pixels lie in a shared memory, and windows that show them.
import type { Rect, SurfaceState, WindowState } from '../../src/seams.ts'

export const ARGB = 0
export const XRGB = 1
export const ABGR = 0x34324241
export const XBGR = 0x34324258
export const RGB565 = 0x36314752

export type Colour = [number, number, number, number]   // premultiplied, 0 to 255

export interface Picture { address: number, stride: number, width: number, height: number, format: number }

export class World {
  readonly memory = new WebAssembly.Memory({ initial: 64, maximum: 4096, shared: true })
  readonly surfaces = new Map<number, SurfaceState>()
  readonly pictures = new Map<number, Picture>()
  windows: WindowState[] = []
  private next = 1024

  /** A new buffer for `id`, filled by `paint`, with a surface state that shows it at its own size. */
  picture (id: number, width: number, height: number, paint: (x: number, y: number) => Colour, format = ARGB, extra: Partial<SurfaceState> = {}, pad = 0): SurfaceState {
    const bytes = format === RGB565 ? 2 : 4
    const stride = width * bytes + pad
    const picture = { address: this.next, stride, width, height, format }
    this.next += stride * height + 64
    while (this.next > this.memory.buffer.byteLength) this.memory.grow(16)
    this.pictures.set(id, picture)
    this.paint(id, { x: 0, y: 0, width, height }, paint)
    const file = 4096
    const memory = this.memory
    const length = stride * height
    const address = picture.address
    const state: SurfaceState = {
      id, scale: 1, transform: 0, size: { width, height }, input: undefined, opaque: [], below: [], above: [], damage: [{ x: 0, y: 0, width, height }],
      content: { kind: 'pixels', views: () => [{ memory, address, offset: file, length }], offset: file, stride, width, height, format },
      ...extra
    }
    this.surfaces.set(id, state)
    return state
  }

  paint (id: number, area: Rect, paint: (x: number, y: number) => Colour): void {
    const picture = this.pictures.get(id)
    if (!picture) return
    const data = new DataView(this.memory.buffer)
    for (let y = area.y; y < area.y + area.height; y++) {
      for (let x = area.x; x < area.x + area.width; x++) {
        const [r, g, b, a] = paint(x, y)
        const at = picture.address + y * picture.stride + x * (picture.format === RGB565 ? 2 : 4)
        if (picture.format === RGB565) data.setUint16(at, ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3), true)
        else if (picture.format === ARGB || picture.format === XRGB) data.setUint32(at, ((a << 24) | (r << 16) | (g << 8) | b) >>> 0, true)
        else data.setUint32(at, ((a << 24) | (b << 16) | (g << 8) | r) >>> 0, true)
      }
    }
  }

  /** The premultiplied colour a picture holds at a pixel, as a display must read it. */
  read (id: number, x: number, y: number): Colour {
    const picture = this.pictures.get(id)
    if (!picture) return [0, 0, 0, 0]
    const data = new DataView(this.memory.buffer)
    const at = picture.address + y * picture.stride + x * (picture.format === RGB565 ? 2 : 4)
    if (picture.format === RGB565) {
      const v = data.getUint16(at, true)
      const wide = (c: number, bits: number): number => Math.round(c * 255 / ((1 << bits) - 1))
      return [wide(v >> 11, 5), wide((v >> 5) & 63, 6), wide(v & 31, 5), 255]
    }
    const v = data.getUint32(at, true)
    const [low, mid, high, a] = [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24]
    const alpha = picture.format === XRGB || picture.format === XBGR ? 255 : a
    return picture.format === ARGB || picture.format === XRGB ? [high, mid, low, alpha] : [low, mid, high, alpha]
  }

  window (id: number, surface: number, x: number, y: number, extra: Partial<WindowState> = {}): WindowState {
    const size = this.surfaces.get(surface)?.size ?? { width: 0, height: 0 }
    const window: WindowState = {
      id, surface, role: 'toplevel', x, y, geometry: { x: 0, y: 0, ...size }, title: `window ${id}`, appId: 'test',
      decorated: false, active: false, maximized: false, fullscreen: false, ...extra
    }
    this.windows.push(window)
    return window
  }
}

/** A generator of the same numbers for the same seed. */
export function random (seed: number): (below: number) => number {
  let state = seed >>> 0 || 1
  return (below) => {
    state ^= state << 13; state >>>= 0
    state ^= state >>> 17
    state ^= state << 5; state >>>= 0
    return state % below
  }
}

/** Blocks and single pixels, so that a shift or a blur shows. `alpha` above 0 gives see-through parts. */
export function pattern (seed: number, alpha = false): (x: number, y: number) => Colour {
  return (x, y) => {
    const h = Math.imul(seed * 7919 + (x >> 1) * 31 + (y >> 1) * 977 + (x & 1) * 13 + (y & 1) * 5, 2654435761) >>> 0
    const a = alpha ? [255, 128, 0, 200][((x >> 2) + (y >> 3)) & 3] as number : 255
    const c = (v: number): number => Math.round((v & 255) * a / 255)
    return [c(h), c(h >>> 8), c(h >>> 16), a]
  }
}
