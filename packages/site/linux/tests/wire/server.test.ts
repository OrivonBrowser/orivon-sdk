import { describe, expect, it, vi } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import * as shell from '../../src/display/wire/gen/shell.js'
import * as surfaceTables from '../../src/display/wire/gen/surface.js'
import { Program, start } from './program.js'
import { window } from './scene.js'

const fault = (program: Program): unknown[] | undefined => program.of('error')[0]?.args

describe('messages', () => {
  const bad: [string, number[]][] = [
    ['an unknown object', [99, 8 * 65536]],
    ['an unknown request', [1, 8 * 65536 + 9]],
    ['a size below the header', [1, 4 * 65536]],
    ['a size over the limit', [1, 8192 * 65536]],
    ['a request longer than its arguments', [1, 16 * 65536, 5, 6]],
    ['a request shorter than its arguments', [1, 8 * 65536]],
  ]
  it.each(bad)('end the connection on %s', (_name, words) => {
    const { server, faults } = start()
    const program = new Program(server)
    program.host({ type: 'data', connection: 1, bytes: new Uint8Array(new Uint32Array(words).buffer), files: [] })
    expect(fault(program)).toBeDefined()
    expect(program.sent.at(-1)).toEqual({ type: 'close', connection: 1 })
    expect(faults).toHaveLength(1)
  })

  it('are read across any split, and acknowledged', () => {
    const { server } = start()
    const program = new Program(server)
    program.request(1, 'sync', { new: core.wlCallback })
    const bytes = program.take()
    program.host({ type: 'data', connection: 1, bytes: bytes.slice(0, 5), files: [] })
    program.host({ type: 'data', connection: 1, bytes: bytes.slice(5), files: [] })
    expect(program.sent.filter(m => m.type === 'taken').map(m => m.type === 'taken' ? m.bytes : 0)).toEqual([12])
  })
})

describe('a program that ends', () => {
  it('leaves no port open and no view of its memory held', async () => {
    const { server, renderer } = start()
    const program = new Program(server, 7)
    await window(program)
    server.ended(7)
    await program.settle()
    expect(renderer.list).toEqual([])
    expect(program.closed).toBe(true)
    expect(program.heard()).toBe(false)
  })
})

describe('surfaces', () => {
  it('shows the first window on the whole canvas and releases its buffer', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const scene = await window(program)
    expect(program.of('configure').some(e => e.id === scene.toplevel && e.args[0] === 800 && e.args[1] === 600)).toBe(true)
    expect(renderer.list).toMatchObject([{ role: 'toplevel', maximized: true, decorated: false }])
    expect(program.of('release').map(e => e.id)).toContain(scene.buffer)
    expect(program.of('error')).toEqual([])
  })

  it('refuses a buffer before the configure is acknowledged', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program, [], 64, false)
    program.request(scene.surface, 'attach', scene.buffer, 0, 0)
    program.request(scene.surface, 'commit')
    await program.settle()
    expect(fault(program)?.slice(0, 2)).toEqual([scene.xdg, shell.xdgSurfaceError.unconfiguredBuffer])
  })

  it('refuses a buffer outside its pool', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program)
    program.request(scene.pool, 'create_buffer', { new: core.wlBuffer }, 65000, 64, 64, 256, 0)
    await program.settle()
    expect(fault(program)?.slice(0, 2)).toEqual([scene.pool, core.wlShmError.invalidStride])
  })

  it('keeps a window that fills the canvas on it when the canvas shrinks', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    server.resize(3840, 2400, 1)
    await window(program)
    await program.settle()
    expect(renderer.list[0]).toMatchObject({ x: 1888, y: 1168 })
    server.resize(800, 600, 1)
    await program.settle()
    expect(renderer.list[0]).toMatchObject({ x: 368, y: 268 })
  })

  it('puts a window as large as the canvas in its corner, though its program draws nothing new', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    server.resize(128, 96, 1)
    await window(program)
    await program.settle()
    expect(renderer.list[0]).toMatchObject({ x: 32, y: 16 })
    server.resize(64, 64, 1)
    await program.settle()
    expect(renderer.list[0]).toMatchObject({ x: 0, y: 0 })
  })

  it('restacks subsurfaces only when the parent commits', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const scene = await window(program, ['wl_subcompositor'])
    const child = (): { surface: number, sub: number } => {
      const surface = program.request(scene.compositor, 'create_surface', { new: core.wlSurface })
      const sub = program.request(scene.globals.wl_subcompositor as number, 'get_subsurface', { new: core.wlSubsurface }, surface, scene.surface)
      program.request(sub, 'set_desync')
      program.request(surface, 'attach', scene.buffer, 0, 0)
      program.request(surface, 'commit')
      return { surface, sub }
    }
    const first = child(), second = child()
    program.request(scene.surface, 'commit')
    await program.settle()
    const order = (): number[] => renderer.surfaces.get(1)!.above.map(c => c.surface)
    expect(order()).toEqual([2, 3])
    program.request(second.sub, 'place_below', first.surface)
    // A third child that appears makes the parent told anew, with the order as it still is.
    child()
    await program.settle()
    expect(order()).toEqual([2, 3, 4])
    program.request(scene.surface, 'commit')
    await program.settle()
    expect(order()).toEqual([3, 2, 4])
    expect(program.of('error')).toEqual([])
  })

  it('sends frame callbacks only with a drawn frame, and none while hidden', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const scene = await window(program)
    const callback = program.request(scene.surface, 'frame', { new: core.wlCallback })
    program.request(scene.surface, 'commit')
    await program.settle()
    const done = (): number => program.of('done').filter(e => e.id === callback).length
    expect(done()).toBe(0)
    server.visible(false)
    renderer.frame(16)
    await program.settle()
    expect(done()).toBe(0)
    server.visible(true)
    renderer.frame(32)
    await program.settle()
    expect(done()).toBe(1)
    // The time is on the clock a program reads as CLOCK_MONOTONIC.
    expect(program.of('done').find(e => e.id === callback)?.args[0]).toBe((performance.timeOrigin + 32) >>> 0)
  })

  it('keeps a synchronized subsurface until the parent commits', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const scene = await window(program, ['wl_subcompositor'])
    const child = program.request(scene.compositor, 'create_surface', { new: core.wlSurface })
    program.request(scene.globals.wl_subcompositor as number, 'get_subsurface', { new: core.wlSubsurface }, child, scene.surface)
    program.request(child, 'attach', scene.buffer, 0, 0)
    program.request(child, 'commit')
    await program.settle()
    const withPixels = (): number => [...renderer.surfaces.values()].filter(s => s.content !== undefined).length
    expect(withPixels()).toBe(1)
    program.request(scene.surface, 'commit')
    await program.settle()
    expect(withPixels()).toBe(2)
    expect([...renderer.surfaces.values()].some(s => s.above.length === 1)).toBe(true)
  })

  it('releases the pool file once the pool and its buffers are gone', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program)
    program.request(scene.pool, 'destroy')
    program.request(scene.buffer, 'destroy')
    await program.settle()
    expect(program.sent.some(m => m.type === 'release')).toBe(false)
    program.request(scene.surface, 'attach', null, 0, 0)
    program.request(scene.surface, 'commit')
    await program.settle()
    expect(program.sent.filter(m => m.type === 'release')).toEqual([{ type: 'release', file: 7 }])
  })

  it('waits for a decoder frame before it applies the commit that shows it', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const scene = await window(program, ['orivon_frames_v1'])
    const buffer = program.request(scene.globals.orivon_frames_v1 as number, 'create_buffer', { new: core.wlBuffer }, 3, 4, 64, 64)
    program.request(scene.surface, 'attach', buffer, 0, 0)
    program.request(scene.surface, 'commit')
    await program.settle()
    const shown = (): string[] => [...renderer.surfaces.values()].flatMap(s => s.content === undefined ? [] : [s.content.kind])
    expect(shown()).toEqual(['pixels'])
    server.frames.set(3 * 2 ** 32 + 4, { close: () => {}, width: 64, height: 64 } as ImageBitmap)
    await program.settle()
    expect(shown()).toEqual(['bitmap'])
    expect(surfaceTables.orivonFramesV1.name).toBe('orivon_frames_v1')
  })
})

describe('a program that ends', () => {
  it('leaves no window', async () => {
    const { server, renderer } = start()
    const program = new Program(server, 5)
    await window(program)
    server.ended(5)
    await program.settle()
    expect(renderer.list).toEqual([])
    expect(renderer.surfaces.size).toBe(0)
  })
})

describe('a destroyed buffer', () => {
  it('keeps what was shown: damage reads nothing of it again', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const scene = await window(program)
    const states = vi.spyOn(renderer, 'surface')
    program.request(scene.buffer, 'destroy')
    program.request(scene.surface, 'damage_buffer', 0, 0, 64, 64)
    program.request(scene.surface, 'commit')
    await program.settle()
    expect(states.mock.calls.map(call => call[0].damage)).toEqual([[]])
  })

  it('attached and destroyed before the commit leaves no content, as in Weston', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const scene = await window(program)
    const next = program.request(scene.pool, 'create_buffer', { new: core.wlBuffer }, 0, 64, 64, 256, 0)
    const states = vi.spyOn(renderer, 'surface')
    program.request(scene.surface, 'attach', next, 0, 0)
    program.request(next, 'destroy')
    program.request(scene.surface, 'commit')
    await program.settle()
    expect(states.mock.calls.at(-1)?.[0].content).toBeUndefined()
    expect(fault(program)).toBeUndefined()
  })

  it('by a synchronized child after its commit is still shown at the parent\'s', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const scene = await window(program, ['wl_subcompositor'])
    const child = program.request(scene.compositor, 'create_surface', { new: core.wlSurface })
    program.request(scene.globals.wl_subcompositor as number, 'get_subsurface', { new: core.wlSubsurface }, child, scene.surface)
    const next = program.request(scene.pool, 'create_buffer', { new: core.wlBuffer }, 0, 64, 64, 256, 0)
    program.request(child, 'attach', next, 0, 0)
    program.request(child, 'commit')
    program.request(next, 'destroy')
    program.request(scene.surface, 'commit')
    await program.settle()
    expect([...renderer.surfaces.values()].filter(s => s.content !== undefined)).toHaveLength(2)
    expect(fault(program)).toBeUndefined()
  })
})

describe('frame callbacks that nothing answers', () => {
  it('do not end a program that commits on a timer while nothing is drawn', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program)
    for (let i = 0; i < 5000; i++) {
      program.request(scene.surface, 'frame', { new: core.wlCallback })
      program.request(scene.surface, 'commit')
      if (i % 100 === 99) await program.settle()
    }
    await program.settle()
    expect(fault(program)).toBeUndefined()
  })
})

describe('a broken argument', () => {
  // The codes libwayland's server gives: an argument or a new id that cannot be read is invalid_method (1).
  it('is told as libwayland tells it', async () => {
    const cases: ((p: Program, s: Awaited<ReturnType<typeof window>>) => void)[] = [
      (p, s) => { p.request(s.surface, 'attach', 66, 0, 0) },
      (p, s) => { p.request(s.surface, 'attach', s.compositor, 0, 0) },
      (p) => { p.request(1, 'sync', 1) }
    ]
    for (const broken of cases) {
      const program = new Program(start().server)
      broken(program, await window(program))
      await program.settle()
      expect(fault(program)?.slice(0, 2)).toEqual([1, 1])
    }
  })
})

describe('a buffer that is no whole multiple of its scale', () => {
  it('is let through for a surface that has no role yet, which may become the cursor', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program)
    const surface = program.request(scene.compositor, 'create_surface', { new: core.wlSurface })
    const odd = program.request(scene.pool, 'create_buffer', { new: core.wlBuffer }, 0, 63, 63, 252, 0)
    program.request(surface, 'set_buffer_scale', 2)
    program.request(surface, 'attach', odd, 0, 0)
    program.request(surface, 'commit')
    await program.settle()
    expect(fault(program)).toBeUndefined()
    program.request(scene.surface, 'set_buffer_scale', 2)
    program.request(scene.surface, 'attach', odd, 0, 0)
    program.request(scene.surface, 'commit')
    await program.settle()
    expect(fault(program)).toBeDefined()
  })
})

