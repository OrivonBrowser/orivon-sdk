// What no program can describe through the display server, given to the renderer all the same: it must
// not throw, and must go on showing the others.
import type { SurfaceState, WindowState } from '../../src/seams.ts'
import { pixels, screen } from '../render/screen.ts'
import { Random } from './random.ts'

interface Result { threw: string[], seen: number[], ms: number }

function hostile (random: Random, memory: WebAssembly.Memory): SurfaceState {
  const number = (): number => random.chance(70) ? random.below(64) : random.pick([-1, 0, 0.5, 16384, 16385, 65536, 2 ** 31, 2 ** 32, -(2 ** 31)])
  const rect = (): { x: number, y: number, width: number, height: number } => ({ x: number(), y: number(), width: number(), height: number() })
  const views = Array.from({ length: random.below(3) }, () => ({ memory, address: number() * random.pick([1, 4096]), offset: number(), length: number() * random.pick([1, 4096]) }))
    .filter(v => v.address >= 0 && v.offset >= 0 && v.length >= 0)
  const children = (): { surface: number, x: number, y: number }[] => Array.from({ length: random.below(3) }, () => ({ surface: 1 + random.below(12), x: number(), y: number() }))
  return {
    id: 1 + random.below(12), scale: number(), transform: random.below(10), size: { width: number(), height: number() },
    damage: Array.from({ length: random.below(20) }, rect), input: random.chance(50) ? undefined : [rect()], opaque: Array.from({ length: random.below(30) }, rect),
    below: children(), above: children(), ...(random.chance(20) ? { source: rect() } : {}),
    content: random.chance(10) ? undefined : {
      kind: 'pixels', views: () => views, offset: number(), stride: number() * random.pick([1, 4]), width: random.pick([1, 7, 64, number()]), height: random.pick([1, 7, 64, number()]),
      format: random.pick([0, 1, 0x34324241, 0x36314752, 0x34324752, number()]),
    },
  }
}

function run ({ seeds }: { seeds: number }): Result {
  const memory = new WebAssembly.Memory({ initial: 2, maximum: 64, shared: true })
  const result: Result = { threw: [], seen: [], ms: 0 }
  const started = performance.now()
  for (let seed = 1; seed <= seeds; seed++) {
    const random = new Random(seed)
    const target = screen(64, 48)
    try {
      for (let step = 0; step < 300; step++) {
        if (random.chance(3)) memory.grow(memory.buffer.byteLength < 4 << 16 ? 1 : 0)
        target.renderer.surface(hostile(random, memory), () => {})
        if (random.chance(10)) target.renderer.drop(1 + random.below(12))
        if (random.chance(20)) {
          const windows: WindowState[] = Array.from({ length: random.below(6) }, (_, i) => ({
            id: 1 + i, surface: 1 + random.below(12), role: random.pick(['toplevel', 'popup', 'cursor', 'drag'] as const), x: random.below(100) - 20, y: random.below(100) - 20,
            geometry: { x: 0, y: 0, width: random.pick([0, 20, 2 ** 31]), height: random.pick([0, 20, 2 ** 31]) },
            title: 'x'.repeat(random.pick([0, 5, 100000])), appId: '', decorated: random.chance(50), active: random.chance(50), maximized: false, fullscreen: false,
          }))
          target.renderer.windows(windows)
        }
        if (random.chance(2)) target.renderer.resize(random.pick([1, 64, 100000]), random.pick([1, 48, 100000]), random.pick([0.5, 1, 2]))
        if (random.chance(15)) { target.renderer.flush(); target.renderer.hit(random.below(64), random.below(48)) }
      }
      // A surface of another program, after all that, is still drawn.
      target.renderer.resize(64, 48, 1)
      const green = new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true })
      new Uint32Array(green.buffer).fill(0xff00ff00, 0, 64 * 48)
      target.renderer.surface({
        id: 100, scale: 1, transform: 0, size: { width: 64, height: 48 }, damage: [], input: undefined, opaque: [], below: [], above: [],
        content: { kind: 'pixels', views: () => [{ memory: green, address: 0, offset: 0, length: 65536 }], offset: 0, stride: 256, width: 64, height: 48, format: 1 },
      }, () => {})
      target.renderer.windows([{ id: 100, surface: 100, role: 'toplevel', x: 0, y: 0, geometry: { x: 0, y: 0, width: 64, height: 48 }, title: '', appId: '', decorated: false, active: true, maximized: false, fullscreen: false }])
      target.renderer.flush()
      const at = (24 * 64 + 32) * 4
      result.seen.push(pixels(target)[at + 1] ?? 0)
    } catch (error) {
      result.threw.push(`seed ${seed}: ${String(error instanceof Error ? error.stack : error)}`)
    }
    target.renderer.close()
    ;(target.canvas.getContext('webgl2') as WebGL2RenderingContext).getExtension('WEBGL_lose_context')?.loseContext()
  }
  result.ms = performance.now() - started
  return result
}

onmessage = (event: MessageEvent<{ id: number, options: { seeds: number } }>) => {
  postMessage({ id: event.data.id, result: run(event.data.options) })
}
