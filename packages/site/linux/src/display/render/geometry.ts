// Where a surface lands on the canvas, and which pixel of its content each device pixel shows.
import type { Rect, SurfaceState } from '../../seams.js'

/** Device pixel (px, py), counted from the corner of the destination, shows content at (a px + b py + c, d px + e py + f). */
export interface Affine { a: number, b: number, c: number, d: number, e: number, f: number }

export interface Placement {
  dest: Rect          // device pixels on the canvas
  map: Affine
  clamp: Rect         // the part of the content that may be sampled
  nearest: boolean    // every device pixel falls in one texel: no filtering, no blur
}

const whole = (value: number): boolean => Math.abs(value - Math.round(value)) < 1e-6

/**
 * wl_output.transform as the linear map from the surface (of size w, h) to the buffer. A transform names what the program did
 * to the picture: mirrored it for the flipped four, then turned it counter-clockwise.
 */
function turned (transform: number, w: number, h: number): Affine {
  switch (transform) {
    case 1: return { a: 0, b: 1, c: 0, d: -1, e: 0, f: w }
    case 2: return { a: -1, b: 0, c: w, d: 0, e: -1, f: h }
    case 3: return { a: 0, b: -1, c: h, d: 1, e: 0, f: 0 }
    case 4: return { a: -1, b: 0, c: w, d: 0, e: 1, f: 0 }
    case 5: return { a: 0, b: 1, c: 0, d: 1, e: 0, f: 0 }
    case 6: return { a: 1, b: 0, c: 0, d: 0, e: -1, f: h }
    case 7: return { a: 0, b: -1, c: h, d: -1, e: 0, f: w }
    default: return { a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 }
  }
}

/** The placement of a surface whose origin is at (x, y) window units, or nothing if it has no area. */
export function place (state: SurfaceState, x: number, y: number, scale: number): Placement | undefined {
  const content = state.content
  if (!content) return undefined
  const dest = { x: Math.round(x * scale), y: Math.round(y * scale), width: Math.round(state.size.width * scale), height: Math.round(state.size.height * scale) }
  if (!(dest.width > 0 && dest.height > 0 && Number.isFinite(dest.x + dest.y + dest.width + dest.height))) return undefined
  const own = state.scale > 0 ? state.scale : 1
  const odd = (state.transform & 1) === 1
  const width = (odd ? content.height : content.width) / own
  const height = (odd ? content.width : content.height) / own
  const source = state.source ?? { x: 0, y: 0, width, height }
  if (!(source.width > 0 && source.height > 0)) return undefined
  const t = turned(state.transform, width, height)
  const sx = source.width / dest.width
  const sy = source.height / dest.height
  const map = {
    a: t.a * sx * own, b: t.b * sy * own, c: (t.a * source.x + t.b * source.y + t.c) * own,
    d: t.d * sx * own, e: t.e * sy * own, f: (t.d * source.x + t.e * source.y + t.f) * own
  }
  const clamp = covered(map, { x: 0, y: 0, width: dest.width, height: dest.height })
  const texels = (step: number): boolean => step > 0 && whole(1 / step)
  const nearest = texels(Math.abs(map.a) + Math.abs(map.b)) && texels(Math.abs(map.d) + Math.abs(map.e)) && whole(map.c) && whole(map.f)
  return { dest, map, clamp, nearest }
}

/** The content that the device pixels of `local` show. */
function covered (map: Affine, local: Rect): Rect {
  const x0 = map.a * local.x + map.b * local.y + map.c
  const y0 = map.d * local.x + map.e * local.y + map.f
  const x1 = map.a * (local.x + local.width) + map.b * (local.y + local.height) + map.c
  const y1 = map.d * (local.x + local.width) + map.e * (local.y + local.height) + map.f
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) }
}

/** The canvas pixels that a change of `damage`, in content pixels, can alter. */
export function damaged (placement: Placement, damage: Rect): Rect {
  const { map, dest, nearest } = placement
  const margin = nearest ? 0 : 1
  const x0 = damage.x - margin
  const y0 = damage.y - margin
  const x1 = damage.x + damage.width + margin
  const y1 = damage.y + damage.height + margin
  // The map only scales, mirrors and swaps the axes, so two corners are enough.
  const straight = map.b === 0 && map.d === 0
  const px = straight ? [(x0 - map.c) / map.a, (x1 - map.c) / map.a] : [(y0 - map.f) / map.d, (y1 - map.f) / map.d]
  const py = straight ? [(y0 - map.f) / map.e, (y1 - map.f) / map.e] : [(x0 - map.c) / map.b, (x1 - map.c) / map.b]
  const left = Math.max(0, Math.floor(Math.min(...px) + 1e-6))
  const top = Math.max(0, Math.floor(Math.min(...py) + 1e-6))
  const right = Math.min(dest.width, Math.ceil(Math.max(...px) - 1e-6))
  const bottom = Math.min(dest.height, Math.ceil(Math.max(...py) - 1e-6))
  return { x: dest.x + left, y: dest.y + top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) }
}

/** A region in window units, from the corner at (x, y), in the device pixels it covers entirely. */
export function inner (region: Rect, x: number, y: number, scale: number): Rect {
  const left = Math.ceil((x + region.x) * scale - 1e-6)
  const top = Math.ceil((y + region.y) * scale - 1e-6)
  return { x: left, y: top, width: Math.floor((x + region.x + region.width) * scale + 1e-6) - left, height: Math.floor((y + region.y + region.height) * scale + 1e-6) - top }
}
