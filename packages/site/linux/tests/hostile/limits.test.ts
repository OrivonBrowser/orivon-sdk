// The limits of docs/safety.md: each reached exactly, passed by one, and reached again after giving back.
import { describe, expect, it } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import { Budget, MAX_COPIED, MAX_CONNECTIONS, MAX_PIXELS } from '../../src/display/wire/limits.js'
import { Bus } from '../../src/session/bus/bus.js'
import { MAX_NAMES, MAX_RULES } from '../../src/session/bus/driver.js'
import { Client } from '../session/client.js'
import { Program, start } from '../wire/program.js'
import { window } from '../wire/scene.js'

const DBUS = 'org.freedesktop.DBus', PATH = '/org/freedesktop/DBus'

describe('a display limit is reached, not passed, and given back', () => {
  it('65536 objects, of kinds that each have 4096', () => {
    const budget = new Budget()
    for (let i = 0; i < 1 << 16; i++) expect(budget.take(`k${i >> 12}`)).toBe(true)
    expect(budget.take('other')).toBe(false)
    budget.give('k0')
    expect(budget.take('other')).toBe(true)
    expect(budget.take('k0')).toBe(false)
  })

  it('128 million pixels shown and 256 MiB copied', () => {
    const budget = new Budget()
    expect(budget.show(0, MAX_PIXELS)).toBe(true)
    expect(budget.show(0, 1)).toBe(false)
    expect(budget.show(MAX_PIXELS, 0)).toBe(true)
    expect(budget.show(0, MAX_PIXELS)).toBe(true)
    expect(budget.copy(MAX_COPIED)).toBe(true)
    expect(budget.copy(1)).toBe(false)
    expect(budget.copy(-1)).toBe(true)
    expect(budget.copy(1)).toBe(true)
  })

  it(`${MAX_CONNECTIONS} connections, and one more once one is closed`, () => {
    const { server } = start()
    const program = new Program(server)
    const closedNow = (): number => program.sent.filter(m => m.type === 'close').length
    for (let c = 2; c <= MAX_CONNECTIONS; c++) program.host({ type: 'open', connection: c, pid: 1 })
    expect(closedNow()).toBe(0)
    program.host({ type: 'open', connection: 999, pid: 1 })
    expect(closedNow()).toBe(1)
    program.host({ type: 'close', connection: 2 })
    program.host({ type: 'open', connection: 1000, pid: 1 })
    expect(closedNow()).toBe(1)
  })

  it('512 surfaces, of which a destroyed one makes room', async () => {
    const { server } = start()
    const program = new Program(server)
    const ids = await program.bind(['wl_compositor'])
    const made = Array.from({ length: 512 }, () => program.request(ids.wl_compositor!, 'create_surface', { new: core.wlSurface }))
    await program.settle()
    expect(program.of('error')).toEqual([])
    program.request(made[0]!, 'destroy')
    program.request(ids.wl_compositor!, 'create_surface', { new: core.wlSurface })
    await program.settle()
    expect(program.of('error')).toEqual([])
    program.request(ids.wl_compositor!, 'create_surface', { new: core.wlSurface })
    await program.settle()
    expect(program.of('error')[0]?.args[2]).toContain('too many objects of wl_surface')
  })
})

describe('a buffer wider than any texture', () => {
  it('is taken where it lies in its pool, as libwayland takes it', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program)
    program.request(scene.pool, 'resize', 16385 * 4 * 2)
    program.request(scene.pool, 'create_buffer', { new: core.wlBuffer }, 0, 16385, 1, 16385 * 4, 0)
    await program.settle()
    expect(program.of('error')).toEqual([])
    program.request(scene.pool, 'create_buffer', { new: core.wlBuffer }, 0, 16385, 3, 16385 * 4, 0)
    await program.settle()
    expect(program.of('error')).not.toEqual([])
  })
})

describe('a tree of subsurfaces', () => {
  const tree = async (): Promise<{ program: Program, add: (parent: number) => { surface: number, sub: number } }> => {
    const { server } = start()
    const program = new Program(server)
    const ids = await program.bind(['wl_compositor', 'wl_subcompositor'])
    return {
      program,
      add: parent => {
        const surface = program.request(ids.wl_compositor!, 'create_surface', { new: core.wlSurface })
        const sub = program.request(ids.wl_subcompositor!, 'get_subsurface', { new: core.wlSubsurface }, surface, parent || program.request(ids.wl_compositor!, 'create_surface', { new: core.wlSurface }))
        return { surface, sub }
      }
    }
  }

  it('is 32 surfaces deep, and no deeper', async () => {
    const { program, add } = await tree()
    let at = add(0).surface
    for (let deep = 2; deep < 32; deep++) at = add(at).surface
    await program.settle()
    expect(program.of('error')).toEqual([])
    add(at)
    await program.settle()
    expect(program.of('error')[0]?.args[2]).toContain('deeper than 32')
  })

  it('has 256 on one surface, of which a destroyed one makes room', async () => {
    const { program, add } = await tree()
    const first = add(0)
    const over = first.surface
    const made = Array.from({ length: 256 }, () => add(over))
    await program.settle()
    expect(program.of('error')).toEqual([])
    program.request(made[0]!.sub, 'destroy')
    add(over)
    await program.settle()
    expect(program.of('error')).toEqual([])
    add(over)
    await program.settle()
    expect(program.of('error')[0]?.args[2]).toContain('too many subsurfaces')
  })
})

describe('a bus limit is reached, not passed, and given back', () => {
  const call = async (c: Client, member: string, signature: string, values: (string | number)[]): Promise<unknown> => await c.call(DBUS, PATH, DBUS, member, signature, values)

  it(`${MAX_NAMES} names`, async () => {
    const c = await new Client(new Bus({ report: () => {} })).hello()
    for (let i = 0; i < MAX_NAMES; i++) await call(c, 'RequestName', 'su', [`a.n${i}`, 0])
    await expect(call(c, 'RequestName', 'su', ['a.more', 0])).rejects.toThrow('LimitsExceeded')
    // A name the connection already has is not one more: the answer is that it owns it, as dbus-daemon's.
    expect(await call(c, 'RequestName', 'su', ['a.n1', 0])).toEqual([4])
    await call(c, 'ReleaseName', 's', ['a.n0'])
    expect(await call(c, 'RequestName', 'su', ['a.more', 0])).toEqual([1])
  })

  it('hands 8 MiB of a message to another program, and not more', { timeout: 60000 }, async () => {
    const bus = new Bus({ report: () => {} })
    const from = await new Client(bus).hello(), to = await new Client(bus).hello()
    const send = async (bytes: number): Promise<unknown> => await from.call(to.unique, '/a', 'a.b', 'Take', 's', ['x'.repeat(bytes)])
    await expect(send(8 << 20)).rejects.toThrow('LimitsExceeded')
    const within = send((8 << 20) - (128 << 10))
    const refused = await Promise.race([within.then(() => false, () => true), new Promise<false>(resolve => setTimeout(() => { resolve(false) }, 500))])
    expect(refused).toBe(false)
  })

  it(`${MAX_RULES} match rules on a connection`, { timeout: 60000 }, async () => {
    const c = await new Client(new Bus({ report: () => {} })).hello()
    for (let i = 0; i < MAX_RULES; i++) await call(c, 'AddMatch', 's', [`type='signal',member='m${i}'`])
    await expect(call(c, 'AddMatch', 's', ["type='signal'"])).rejects.toThrow('LimitsExceeded')
    await call(c, 'RemoveMatch', 's', ["type='signal',member='m0'"])
    await call(c, 'AddMatch', 's', ["type='signal'"])
  })
})
