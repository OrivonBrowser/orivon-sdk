// A renderer on a canvas of its own, and reading back what it shows.
import { createRenderer, type CanvasRenderer } from '../../src/display/render/index.ts'
import type { World } from './world.ts'

export const BACKGROUND = [0.2, 0.4, 0.6] as const

export interface Screen { renderer: CanvasRenderer, canvas: OffscreenCanvas, width: number, height: number, scale: number, warnings: string[] }

export function screen (width: number, height: number, scale = 1): Screen {
  const canvas = new OffscreenCanvas(8, 8)
  const warnings: string[] = []
  // Frames are drawn when the test says so.
  const renderer = createRenderer(canvas, { background: BACKGROUND, requestFrame: () => {}, warn: (text) => warnings.push(text) })
  renderer.resize(width, height, scale)
  return { renderer, canvas, width, height, scale, warnings }
}

/** Gives the renderer everything the world holds, and draws. */
export function show (target: Screen, world: World): void {
  for (const state of world.surfaces.values()) target.renderer.surface(state, () => {})
  target.renderer.windows(world.windows)
  target.renderer.flush()
}

export function pixels (target: Screen): Uint8Array {
  const gl = target.canvas.getContext('webgl2') as WebGL2RenderingContext
  const { width, height } = target.canvas
  const raw = new Uint8Array(width * height * 4)
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, raw)
  const out = new Uint8Array(raw.length)
  for (let y = 0; y < height; y++) out.set(raw.subarray((height - 1 - y) * width * 4, (height - y) * width * 4), y * width * 4)
  return out
}

export interface Difference { count: number, worst: number, first?: { x: number, y: number, got: number[], want: number[] } }

export function difference (got: Uint8Array, want: Uint8Array, width: number, tolerance: number): Difference {
  const result: Difference = { count: 0, worst: 0 }
  if (got.length !== want.length) return { count: -1, worst: 255 }
  for (let i = 0; i < got.length; i += 4) {
    const off = Math.max(Math.abs((got[i] as number) - (want[i] as number)), Math.abs((got[i + 1] as number) - (want[i + 1] as number)), Math.abs((got[i + 2] as number) - (want[i + 2] as number)))
    result.worst = Math.max(result.worst, off)
    if (off <= tolerance) continue
    result.count++
    result.first ??= { x: (i / 4) % width, y: Math.floor(i / 4 / width), got: [...got.subarray(i, i + 4)], want: [...want.subarray(i, i + 4)] }
  }
  return result
}
