// The display server against a program that is broken or means harm: nothing it sends may stop the
// server, hold memory without end, or reach another program's windows, clipboard or connection.
import { describe, expect, it, vi } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import * as input from '../../src/display/wire/gen/input.js'
import * as shell from '../../src/display/wire/gen/shell.js'
import * as surface from '../../src/display/wire/gen/surface.js'
import { MAX_CONNECTIONS } from '../../src/display/wire/limits.js'
import { Reader } from '../../src/display/wire/marshal.js'
import { Frames } from '../../src/display/wire/types.js'
import { Program, memoryFile, start } from '../wire/program.js'
import { window } from '../wire/scene.js'
import { Random, seeds } from './random.js'
import { Fuzzer } from './wire-fuzz.js'

const fault = (program: Program): unknown[] | undefined => program.of('error')[0]?.args
const alive = async (program: Program): Promise<boolean> => {
  const callback = program.request(1, 'sync', { new: core.wlCallback })
  await program.settle()
  return program.of('done').some(e => e.id === callback)
}

const SEEDS = seeds(12)

describe('random requests', () => {
  it('end connections, and never the display', { timeout: 600000 }, async () => {
    for (const seed of SEEDS) {
      const random = new Random(seed)
      const { server, renderer } = start()
      const bystander = new Program(server, 2)
      await window(bystander)
      const fuzzer = new Fuzzer(server, random, 1)
      for (let round = 0; round < 1500; round++) {
        if (fuzzer.closed) fuzzer.open()
        for (let i = random.below(12); i >= 0; i--) fuzzer.one()
        fuzzer.send()
        if (random.chance(30)) server.input({ type: 'pointer', kind: random.pick(['move', 'down', 'up', 'leave']), x: random.below(800), y: random.below(600), button: random.below(3), time: round })
        if (random.chance(10)) server.input({ type: 'key', down: random.chance(50), code: random.below(100), time: round })
        if (random.chance(5)) server.input({ type: 'touch', kind: random.pick(['down', 'move', 'up', 'cancel']), id: random.below(3), x: random.below(800), y: random.below(600), time: round })
        if (random.chance(3)) server.resize(1 + random.below(2000), 1 + random.below(2000), random.pick([1, 1.5, 2]))
        if (random.chance(10)) renderer.frame(round)
        if (round % 50 === 0) await new Promise(resolve => setTimeout(resolve, 0))
      }
      server.ended(1)
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(fault(bystander), `seed ${seed}`).toBeUndefined()
      expect(await alive(bystander), `seed ${seed}`).toBe(true)
    }
  })
})

describe('a program that asks for too much', () => {
  it('cannot make surfaces without end, on one connection or on many', async () => {
    const { server } = start()
    const program = new Program(server)
    const ids = await program.bind(['wl_compositor'])
    for (let i = 0; i < 600; i++) program.request(ids.wl_compositor!, 'create_surface', { new: core.wlSurface })
    await program.settle()
    expect(fault(program)?.[2]).toContain('too many objects of wl_surface')
  })

  it(`has ${MAX_CONNECTIONS} connections at most`, () => {
    const { server, faults } = start()
    const program = new Program(server)
    for (let connection = 2; connection <= MAX_CONNECTIONS + 1; connection++) program.host({ type: 'open', connection, pid: 100 })
    expect(program.sent).toContainEqual({ type: 'close', connection: MAX_CONNECTIONS + 1 })
    expect(faults).toHaveLength(1)
  })

  it('cannot take a keymap for every one of a million keyboards', async () => {
    const { server } = start()
    server.input({ type: 'keymap', text: 'k'.repeat(1000) })
    const program = new Program(server)
    const ids = await program.bind(['wl_seat'])
    for (let i = 0; i < 100; i++) program.request(ids.wl_seat!, 'get_keyboard', { new: core.wlKeyboard })
    await program.settle()
    expect(program.of('keymap')).toHaveLength(64)
    expect(fault(program)).toBeDefined()
  })

  it('cannot make the display copy what it claims for buffers it does not have', async () => {
    const { server } = start()
    const program = new Program(server)
    const ids = await program.bind(['wl_compositor', 'wl_shm'])
    const pool = program.request(ids.wl_shm!, 'create_pool', { new: core.wlShmPool }, memoryFile(7, 4096), 0x7fffffff)
    for (let i = 0; i < 3; i++) {
      const made = program.request(ids.wl_compositor!, 'create_surface', { new: core.wlSurface })
      const buffer = program.request(pool, 'create_buffer', { new: core.wlBuffer }, 0, 8192, 8192, 32768, 0)
      program.request(made, 'attach', buffer, 0, 0)
      program.request(made, 'commit')
    }
    await program.settle()
    expect(fault(program)?.[2]).toContain('more pixels')
  })

  it('cannot grow the damage of a synchronized child without end', async () => {
    const { server } = start()
    const program = new Program(server)
    const ids = await program.bind(['wl_compositor', 'wl_subcompositor'])
    const parent = program.request(ids.wl_compositor!, 'create_surface', { new: core.wlSurface })
    const child = program.request(ids.wl_compositor!, 'create_surface', { new: core.wlSurface })
    program.request(ids.wl_subcompositor!, 'get_subsurface', { new: core.wlSubsurface }, child, parent)
    await program.settle()
    const started = performance.now()
    for (let i = 0; i < 3000; i++) {
      for (let j = 0; j < 10; j++) program.request(child, 'damage', j, i, 1, 1)
      program.request(child, 'commit')
      if (i % 200 === 199) program.send()
    }
    program.send()
    expect(performance.now() - started).toBeLessThan(5000)
    const held = server.surfaces.get(2)?.sub?.cached
    expect(held?.damage.length).toBeLessThanOrEqual(64)
  })

  it('cannot nest subsurfaces until the display runs out of stack', async () => {
    const { server } = start()
    const program = new Program(server)
    const ids = await program.bind(['wl_compositor', 'wl_subcompositor'])
    let parent = program.request(ids.wl_compositor!, 'create_surface', { new: core.wlSurface })
    for (let i = 0; i < 40; i++) {
      const child = program.request(ids.wl_compositor!, 'create_surface', { new: core.wlSurface })
      program.request(ids.wl_subcompositor!, 'get_subsurface', { new: core.wlSubsurface }, child, parent)
      parent = child
    }
    await program.settle()
    expect(fault(program)?.[2]).toContain('nest deeper')
  })

  it('cannot hang two windows under each other', async () => {
    const { server } = start()
    const program = new Program(server)
    const first = await window(program)
    const second = await window(program)
    const ids = await program.bind(['zxdg_exporter_v2', 'zxdg_importer_v2'])
    const link = async (parent: number, child: number): Promise<void> => {
      program.request(ids.zxdg_exporter_v2!, 'export_toplevel', { new: shell.zxdgExportedV2 }, parent)
      await program.settle()
      const handle = program.of('handle').at(-1)?.args[0] as string
      const imported = program.request(ids.zxdg_importer_v2!, 'import_toplevel', { new: shell.zxdgImportedV2 }, handle)
      program.request(imported, 'set_parent_of', child)
      await program.settle()
    }
    await link(first.surface, second.surface)
    await link(second.surface, first.surface)
    server.input({ type: 'pointer', kind: 'down', x: 5, y: 5, button: 0, time: 1 })
    expect(fault(program)).toBeUndefined()
    for (const one of server.windows.all) {
      const seen = new Set([one])
      for (let p = one.parent; p !== undefined; p = p.parent) { expect(seen.has(p)).toBe(false); seen.add(p) }
    }
  })

  it('is read in one pass while it waits for a frame', () => {
    const { server } = start()
    const program = new Program(server)
    const ids = program.bind(['orivon_frames_v1'])
    return ids.then(({ orivon_frames_v1: frames }) => {
      program.request(frames!, 'create_buffer', { new: core.wlBuffer }, 9, 9, 4, 4)
      program.send()
      const sync = new Uint8Array(new Uint32Array([1, 12 * 65536, 0]).buffer)
      const started = performance.now()
      for (let i = 0; i < 20000; i++) program.host({ type: 'data', connection: 1, bytes: sync, files: [] })
      expect(performance.now() - started).toBeLessThan(2000)
    })
  })

  it('cannot move back in a message with a length near 2^32', () => {
    for (const length of [0x80000000, 0xfffffffd]) {
      const words = new Uint8Array(new Uint32Array([length, 0]).buffer)
      expect(() => new Reader(words).array()).toThrow('bytes')
      expect(() => new Reader(words).string()).toThrow('bytes')
    }
  })

  it('gives back a descriptor that nothing takes', async () => {
    const { server } = start()
    const program = new Program(server)
    const ids = await program.bind(['wl_shm'])
    program.request(ids.wl_shm!, 'create_pool', { new: core.wlShmPool }, memoryFile(31, 4096), -1)
    await program.settle()
    expect(program.sent).toContainEqual({ type: 'release', file: 31 })
  })

  it('shares one memory for its one pixel buffers', async () => {
    const { server } = start()
    const program = new Program(server)
    const ids = await program.bind(['wp_single_pixel_buffer_manager_v1'])
    for (let i = 0; i < 3000; i++) program.request(ids.wp_single_pixel_buffer_manager_v1!, 'create_u32_rgba_buffer', { new: core.wlBuffer }, 0, 0, 0, 0)
    await program.settle()
    expect(fault(program)).toBeUndefined()
  })
})

describe('one program and another', () => {
  it('does not let a serial that was given to one set the clipboard for the other', async () => {
    const offered: string[][] = []
    const { server } = start({ clipboard: { offered: types => { offered.push(types) }, outside: undefined } })
    const victim = new Program(server, 1)
    await window(victim)
    server.input({ type: 'key', down: true, code: 30, time: 1 })
    const serial = server.serial() - 1
    const thief = new Program(server, 2)
    const ids = await thief.bind(['wl_seat', 'wl_data_device_manager', 'zwp_primary_selection_device_manager_v1'])
    const device = thief.request(ids.wl_data_device_manager!, 'get_data_device', { new: core.wlDataDevice }, ids.wl_seat!)
    const source = thief.request(ids.wl_data_device_manager!, 'create_data_source', { new: core.wlDataSource })
    thief.request(source, 'offer', 'text/plain')
    thief.request(device, 'set_selection', source, serial)
    const primary = thief.request(ids.zwp_primary_selection_device_manager_v1!, 'get_device', { new: input.zwpPrimarySelectionDeviceV1 }, ids.wl_seat!)
    const other = thief.request(ids.zwp_primary_selection_device_manager_v1!, 'create_source', { new: input.zwpPrimarySelectionSourceV1 })
    thief.request(primary, 'set_selection', other, serial)
    await thief.settle()
    expect(server.data.clipboard.current).toBeUndefined()
    expect(server.data.primary.current).toBeUndefined()
    expect(offered).toEqual([])
  })
})

describe('a page the person has left', () => {
  /** A program with a press of its own, and what is on the clipboard once it claims it `ms` after the page lost the focus. */
  const claims = async (ms: number): Promise<string[][]> => {
    const offered: string[][] = []
    const { server } = start({ clipboard: { offered: types => { offered.push(types) }, outside: undefined } })
    const program = new Program(server, 1)
    await window(program)
    const ids = await program.bind(['wl_seat', 'wl_data_device_manager'])
    const device = program.request(ids.wl_data_device_manager!, 'get_data_device', { new: core.wlDataDevice }, ids.wl_seat!)
    server.input({ type: 'key', down: true, code: 30, time: 1 })
    const serial = server.serial() - 1
    server.input({ type: 'focus', on: false })
    const now = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + ms)
    const source = program.request(ids.wl_data_device_manager!, 'create_data_source', { new: core.wlDataSource })
    program.request(source, 'offer', 'text/plain')
    program.request(device, 'set_selection', source, serial)
    await program.settle()
    now.mockRestore()
    return offered
  }

  it('finishes a copy asked for just before', async () => { expect(await claims(1000)).toEqual([['text/plain']]) })
  it('has no program that writes over what the person copies elsewhere', async () => { expect(await claims(6000)).toEqual([]) })
})

describe('frames of the graphics decoders', () => {
  it('that one connection never shows cost the others nothing', () => {
    const frames = new Frames()
    let closed = 0
    const bitmap = (): ImageBitmap => ({ close: () => { closed++ } }) as ImageBitmap
    frames.set(1 * 2 ** 32 + 1, bitmap())
    for (let i = 0; i < 1000; i++) frames.set(2 * 2 ** 32 + i, bitmap())
    expect(frames.has(1 * 2 ** 32 + 1)).toBe(true)
    expect(closed).toBe(1000 - 8)
  })
})
