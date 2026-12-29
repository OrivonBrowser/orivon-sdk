// What the canvas must show, worked out one pixel at a time and as plainly as possible. Frames are not drawn here.
import type { SurfaceState } from '../../src/seams.ts'
import { XBGR, XRGB, RGB565, type Colour, type World } from './world.ts'

/** wl_output.transform undone step by step: where in the buffer a point of the upright surface was put. */
function buffered (transform: number, u: number, v: number, width: number, height: number): [number, number] {
  let x = u, y = v, w = width, h = height
  if (transform >= 4) x = w - x
  for (let turn = 0; turn < (transform & 3); turn++) {
    [x, y] = [y, w - x]
    ;[w, h] = [h, w]
  }
  return [x, y]
}

export function reference (world: World, width: number, height: number, scale: number, background: readonly [number, number, number]): Uint8Array {
  const out = new Uint8Array(width * height * 4)
  for (let i = 0; i < width * height; i++) out.set([...background.map((c) => Math.round(c * 255)), 255], i * 4)
  for (const window of world.windows) {
    const walk = (id: number, x: number, y: number): void => {
      const state = world.surfaces.get(id)
      if (!state?.content) return
      for (const child of state.below) walk(child.surface, x + child.x, y + child.y)
      draw(out, width, height, scale, world, state, x, y)
      for (const child of state.above) walk(child.surface, x + child.x, y + child.y)
    }
    walk(window.surface, window.x - window.geometry.x, window.y - window.geometry.y)
  }
  return out
}

function draw (out: Uint8Array, width: number, height: number, scale: number, world: World, state: SurfaceState, x: number, y: number): void {
  const content = state.content
  if (content?.kind !== 'pixels') return
  const left = Math.round(x * scale), top = Math.round(y * scale)
  const wide = Math.round(state.size.width * scale), tall = Math.round(state.size.height * scale)
  const odd = (state.transform & 1) === 1
  const upright = { width: (odd ? content.height : content.width) / state.scale, height: (odd ? content.width : content.height) / state.scale }
  const source = state.source ?? { x: 0, y: 0, ...upright }
  const at = (px: number, py: number): [number, number] => {
    const [bx, by] = buffered(state.transform, source.x + px / wide * source.width, source.y + py / tall * source.height, upright.width, upright.height)
    return [bx * state.scale, by * state.scale]
  }
  const [ax, ay] = at(0, 0), [cx, cy] = at(wide, tall)
  const box = { x0: Math.min(ax, cx), y0: Math.min(ay, cy), x1: Math.max(ax, cx), y1: Math.max(ay, cy) }
  const [sx, sy] = at(1, 1)
  const step = [Math.abs(sx - ax), Math.abs(sy - ay)]
  const exact = step.every((s) => Math.abs(1 / s - Math.round(1 / s)) < 1e-6) && [ax, ay].every((c) => Math.abs(c - Math.round(c)) < 1e-6)
  const clear = content.format !== XRGB && content.format !== XBGR && content.format !== RGB565
  for (let py = Math.max(0, -top); py < tall && top + py < height; py++) {
    for (let px = Math.max(0, -left); px < wide && left + px < width; px++) {
      const [bx, by] = at(px + 0.5, py + 0.5)
      const colour = exact ? world.read(state.id, Math.floor(bx), Math.floor(by)) : smooth(world, state.id, bx, by, box)
      const solid = !clear || state.opaque.some((r) => left + px >= Math.ceil((x + r.x) * scale - 1e-6) && left + px < Math.floor((x + r.x + r.width) * scale + 1e-6) &&
        top + py >= Math.ceil((y + r.y) * scale - 1e-6) && top + py < Math.floor((y + r.y + r.height) * scale + 1e-6))
      const i = ((top + py) * width + left + px) * 4
      const keep = solid ? 0 : 1 - colour[3] / 255
      for (let c = 0; c < 3; c++) out[i + c] = Math.min(255, Math.round((colour[c] as number) + (out[i + c] as number) * keep))
    }
  }
}

function smooth (world: World, id: number, bx: number, by: number, box: { x0: number, y0: number, x1: number, y1: number }): Colour {
  const x = Math.min(Math.max(bx, box.x0 + 0.5), Math.max(box.x0 + 0.5, box.x1 - 0.5)) - 0.5
  const y = Math.min(Math.max(by, box.y0 + 0.5), Math.max(box.y0 + 0.5, box.y1 - 0.5)) - 0.5
  const picture = world.pictures.get(id)
  const column = (c: number): number => Math.min(Math.max(c, 0), (picture?.width ?? 1) - 1)
  const row = (r: number): number => Math.min(Math.max(r, 0), (picture?.height ?? 1) - 1)
  const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0
  const corners = [world.read(id, column(x0), row(y0)), world.read(id, column(x0 + 1), row(y0)), world.read(id, column(x0), row(y0 + 1)), world.read(id, column(x0 + 1), row(y0 + 1))] as const
  return [0, 1, 2, 3].map((c) => (corners[0][c] as number) * (1 - tx) * (1 - ty) + (corners[1][c] as number) * tx * (1 - ty) +
    (corners[2][c] as number) * (1 - tx) * ty + (corners[3][c] as number) * tx * ty) as Colour
}
