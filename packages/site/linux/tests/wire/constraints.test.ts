// zwp_pointer_constraints_v1: when a lock or a confinement is active, and when it ends.
import { describe, expect, it } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import * as input from '../../src/display/wire/gen/input.js'
import { Program, start } from './program.js'
import { window } from './scene.js'

/** The window of 64x64 sits in the middle of the canvas of 800x600. */
const corner = { x: 368, y: 268 }

async function scene (): Promise<{ server: ReturnType<typeof start>['server'], program: Program, constraints: number, surface: number, toplevel: number, xdg: number, pointer: number, compositor: number, held: boolean[], move: (x: number, y: number, kind?: 'move' | 'down' | 'up') => void }> {
  const held: boolean[] = []
  const { server } = start({ shell: { pointerLock: (on) => { held.push(on) } } })
  const program = new Program(server)
  const made = await window(program, ['zwp_pointer_constraints_v1'])
  const pointer = program.request(made.seat, 'get_pointer', { new: core.wlPointer })
  await program.settle()
  const move = (x: number, y: number, kind: 'move' | 'down' | 'up' = 'move'): void => { server.input({ type: 'pointer', kind, x: corner.x + x, y: corner.y + y, button: kind === 'move' ? 0 : 0x110, time: 1 }) }
  return { server, program, constraints: made.globals.zwp_pointer_constraints_v1 as number, surface: made.surface, toplevel: made.toplevel, xdg: made.xdg, compositor: made.compositor, pointer, held, move }
}

function region (s: Awaited<ReturnType<typeof scene>>, x: number, y: number, w: number, h: number): number {
  const id = s.program.request(s.compositor, 'create_region', { new: core.wlRegion })
  s.program.request(id, 'add', x, y, w, h)
  return id
}

describe('a constraint with a region', () => {
  for (const [name, request, iface, event] of [['lock', 'lock_pointer', input.zwpLockedPointerV1, 'locked'], ['confinement', 'confine_pointer', input.zwpConfinedPointerV1, 'confined']] as const) {
    it(`starts a ${name} only once the pointer is inside it`, async () => {
      const s = await scene()
      s.move(5, 5)
      s.program.request(s.constraints, request, { new: iface }, s.surface, s.pointer, region(s, 20, 20, 30, 30), 2)
      await s.program.settle()
      expect(s.program.of(event)).toHaveLength(0)
      s.move(10, 10)
      await s.program.settle()
      expect(s.program.of(event)).toHaveLength(0)
      s.move(25, 25)
      await s.program.settle()
      expect(s.program.of(event)).toHaveLength(1)
    })
  }

  it('starts a lock at once where the pointer already is inside', async () => {
    const s = await scene()
    s.move(25, 25)
    s.program.request(s.constraints, 'lock_pointer', { new: input.zwpLockedPointerV1 }, s.surface, s.pointer, region(s, 20, 20, 30, 30), 2)
    await s.program.settle()
    expect(s.program.of('locked')).toHaveLength(1)
  })
})

describe('a constraint ends', () => {
  it('with its surface, and the browser lets the pointer go', async () => {
    const s = await scene()
    s.move(5, 5)
    s.program.request(s.constraints, 'lock_pointer', { new: input.zwpLockedPointerV1 }, s.surface, s.pointer, null, 2)
    await s.program.settle()
    expect(s.held).toEqual([true])
    s.program.request(s.toplevel, 'destroy')
    s.program.request(s.xdg, 'destroy')
    s.program.request(s.surface, 'destroy')
    await s.program.settle()
    expect(s.held).toEqual([true, false])
  })

  it('with a subsurface that had it', async () => {
    const held: boolean[] = []
    const { server, renderer } = start({ shell: { pointerLock: (on) => { held.push(on) } } })
    const program = new Program(server)
    const made = await window(program, ['zwp_pointer_constraints_v1', 'wl_subcompositor'])
    const pointer = program.request(made.seat, 'get_pointer', { new: core.wlPointer })
    const child = program.request(made.compositor, 'create_surface', { new: core.wlSurface })
    const sub = program.request(made.globals.wl_subcompositor as number, 'get_subsurface', { new: core.wlSubsurface }, child, made.surface)
    program.request(sub, 'set_desync')
    const pool = program.request(made.pool, 'create_buffer', { new: core.wlBuffer }, 0, 16, 16, 64, 0)
    program.request(child, 'attach', pool, 0, 0)
    program.request(child, 'commit')
    program.request(made.surface, 'commit')
    await program.settle()
    // The stand-in renderer knows windows only: the hit is the subsurface, the newest surface.
    const hit = renderer.hit.bind(renderer)
    renderer.hit = (x, y) => { const found = hit(x, y); return found === undefined ? undefined : { ...found, surface: Math.max(...(server.surfaces as unknown as Map<number, unknown>).keys()) } }
    server.input({ type: 'pointer', kind: 'move', x: corner.x + 4, y: corner.y + 4, button: 0, time: 1 })
    await program.settle()
    expect(program.of('enter').at(-1)?.args[1]).toBe(child)
    program.request(made.globals.zwp_pointer_constraints_v1 as number, 'lock_pointer', { new: input.zwpLockedPointerV1 }, child, pointer, null, 2)
    await program.settle()
    program.request(sub, 'destroy')
    program.request(child, 'destroy')
    await program.settle()
    expect(held).toEqual([true, false])
  })

  it('when the page loses the focus', async () => {
    const s = await scene()
    s.move(5, 5)
    s.program.request(s.constraints, 'confine_pointer', { new: input.zwpConfinedPointerV1 }, s.surface, s.pointer, null, 2)
    await s.program.settle()
    s.server.input({ type: 'focus', on: false })
    await s.program.settle()
    expect(s.program.of('unconfined')).toHaveLength(1)
    s.server.input({ type: 'focus', on: true })
    s.move(6, 6)
    await s.program.settle()
    expect(s.program.of('confined')).toHaveLength(2)
  })

  it('and a second one on the surface is the error already_constrained', async () => {
    const s = await scene()
    s.program.request(s.constraints, 'lock_pointer', { new: input.zwpLockedPointerV1 }, s.surface, s.pointer, null, 2)
    s.program.request(s.constraints, 'confine_pointer', { new: input.zwpConfinedPointerV1 }, s.surface, s.pointer, null, 2)
    await s.program.settle()
    expect(s.program.of('error').at(-1)?.args.slice(1, 2)).toEqual([1])
  })
})

describe('the events the browser still sends of a lock the program has ended', () => {
  it('say no movement of the hand, and neither does the step to the true place', async () => {
    const s = await scene()
    const manager = (await s.program.bind(['zwp_relative_pointer_manager_v1'])).zwp_relative_pointer_manager_v1 as number
    s.program.request(manager, 'get_relative_pointer', { new: input.zwpRelativePointerV1 }, s.pointer)
    s.move(25, 25)
    const lock = s.program.request(s.constraints, 'lock_pointer', { new: input.zwpLockedPointerV1 }, s.surface, s.pointer, null, 2)
    await s.program.settle()
    const added = (x: number): void => { s.server.input({ type: 'pointer', kind: 'move', x: corner.x + x, y: corner.y + 25, button: 0, time: 1, locked: true }) }
    added(35)
    s.program.request(lock, 'destroy')
    await s.program.settle()
    const from = s.program.of('relative_motion').length
    s.server.constraints.lost()
    added(45)
    added(60)
    s.move(30, 30)
    await s.program.settle()
    expect(s.program.of('relative_motion')).toHaveLength(from)
  })
})
