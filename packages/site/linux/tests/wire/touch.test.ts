// Fingers: as a pointer where a program takes no touch, in a drag, and a pointer kept inside its window.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import * as input from '../../src/display/wire/gen/input.js'
import { LONG_PRESS } from '../../src/display/wire/touch-pointer.js'
import { Program, start } from './program.js'
import { window } from './scene.js'

/** The window of 64x64 sits in the middle of the canvas of 800x600. */
const corner = { x: 368, y: 268 }
type Fed = Parameters<ReturnType<typeof start>['server']['input']>[0]
const finger = (kind: 'down' | 'move' | 'up' | 'cancel', x: number, y: number, id = 1, time = 1): Fed => ({ type: 'touch', kind, id, x: corner.x + x, y: corner.y + y, time })
const mouse = (kind: 'move' | 'down' | 'up' | 'leave', x: number, y: number): Fed => ({ type: 'pointer', kind, x, y, button: kind === 'move' || kind === 'leave' ? 0 : 0x110, time: 1 })

async function scene (more: readonly string[] = []): Promise<{ server: ReturnType<typeof start>['server'], program: Program, made: Awaited<ReturnType<typeof window>>, pointer: number }> {
  const { server } = start()
  const program = new Program(server)
  const made = await window(program, more, 64)
  const pointer = program.request(made.seat, 'get_pointer', { new: core.wlPointer })
  await program.settle()
  return { server, program, made, pointer }
}

const buttons = (program: Program): unknown[] => program.of('button').map((e) => e.args.slice(2))

afterEach(() => { vi.useRealTimers() })

describe('fingers on a program that takes no touch', () => {
  it('click where they tap', async () => {
    const { server, program } = await scene()
    server.input(finger('down', 10, 20))
    server.input(finger('up', 10, 20))
    await program.settle()
    expect(program.of('enter').at(-1)?.args.slice(2)).toEqual([10, 20])
    expect(buttons(program)).toEqual([[0x110, 1], [0x110, 0]])
  })

  it('drag with the left button once they move', async () => {
    const { server, program } = await scene()
    server.input(finger('down', 10, 20))
    server.input(finger('move', 12, 21))
    await program.settle()
    expect(buttons(program)).toEqual([])
    server.input(finger('move', 40, 30))
    server.input(finger('up', 40, 30))
    await program.settle()
    expect(program.of('motion').at(-1)?.args.slice(1)).toEqual([40, 30])
    expect(buttons(program)).toEqual([[0x110, 1], [0x110, 0]])
  })

  it('are the right button when they rest', async () => {
    const { server, program } = await scene()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    server.input(finger('down', 10, 20))
    vi.advanceTimersByTime(LONG_PRESS)
    server.input(finger('up', 10, 20))
    vi.useRealTimers()
    await program.settle()
    expect(buttons(program)).toEqual([[0x111, 1], [0x111, 0]])
  })

  it('scroll with two, and click nothing', async () => {
    const { server, program } = await scene()
    server.input(finger('down', 10, 40, 1))
    server.input(finger('down', 30, 40, 2))
    server.input(finger('move', 10, 20, 1))
    server.input(finger('move', 30, 20, 2))
    server.input(finger('up', 10, 20, 1))
    server.input(finger('up', 30, 20, 2))
    await program.settle()
    expect(program.of('axis').map((e) => e.args.slice(1))).toEqual([[0, 10], [0, 10]])
    expect(buttons(program)).toEqual([])
  })
})

describe('a drag a finger started', () => {
  it('ends the program\'s touch and follows the finger to a drop', async () => {
    const { server, program, made } = await scene(['wl_data_device_manager'])
    program.request(made.seat, 'get_touch', { new: core.wlTouch })
    const manager = made.globals.wl_data_device_manager as number
    const device = program.request(manager, 'get_data_device', { new: core.wlDataDevice }, made.seat)
    const source = program.request(manager, 'create_data_source', { new: core.wlDataSource })
    program.request(source, 'offer', 'text/plain')
    program.request(source, 'set_actions', 1)
    await program.settle()
    server.input(finger('down', 10, 20))
    await program.settle()
    const serial = program.of('down').at(-1)?.args[0] as number
    program.request(device, 'start_drag', source, made.surface, null, serial)
    await program.settle()
    expect(program.of('cancel')).toHaveLength(1)
    server.input(finger('move', 30, 30))
    await program.settle()
    const offer = program.of('data_offer').at(-1)?.args[0] as number
    expect(program.of('enter').at(-1)?.args.slice(2, 4)).toEqual([30, 30])
    program.request(offer, 'accept', program.of('enter').at(-1)?.args[0] as number, 'text/plain')
    program.request(offer, 'set_actions', 1, 1)
    await program.settle()
    server.input(finger('up', 30, 30))
    await program.settle()
    expect(program.of('drop')).toHaveLength(1)
    expect(program.of('motion')).toHaveLength(0)
  })
})

describe('a confined pointer', () => {
  it('stays at the edge it left by, and its movement goes on', async () => {
    const { server, program, made, pointer } = await scene(['zwp_pointer_constraints_v1', 'zwp_relative_pointer_manager_v1'])
    const relative = program.request(made.globals.zwp_relative_pointer_manager_v1 as number, 'get_relative_pointer', { new: input.zwpRelativePointerV1 }, pointer)
    server.input(mouse('move', corner.x + 10, corner.y + 10))
    program.request(made.globals.zwp_pointer_constraints_v1 as number, 'confine_pointer', { new: input.zwpConfinedPointerV1 }, made.surface, pointer, null, 2)
    await program.settle()
    server.input(mouse('move', corner.x + 500, corner.y + 10))
    server.input(mouse('leave', corner.x + 500, corner.y + 10))
    await program.settle()
    expect(program.of('motion').at(-1)?.args.slice(1)).toEqual([63, 10])
    expect(program.of('leave')).toHaveLength(0)
    expect(program.of('relative_motion').filter((e) => e.id === relative).at(-1)?.args.slice(2, 4)).toEqual([490, 0])
  })
})

describe('a minimized window', () => {
  it('leaves the screen for the row of titles, and comes back with the keyboard', async () => {
    const { server, renderer } = start()
    const rows: unknown[] = []
    server.shell.minimized = (windows) => { rows.push(windows) }
    const program = new Program(server)
    const made = await window(program, [], 64)
    program.request(made.seat, 'get_keyboard', { new: core.wlKeyboard })
    program.request(made.toplevel, 'set_title', 'Notes')
    program.request(made.toplevel, 'set_minimized')
    await program.settle()
    expect(renderer.list).toEqual([])
    expect(program.of('leave')).toHaveLength(1)
    expect(rows).toEqual([[{ id: 1, title: 'Notes' }]])
    server.restore(1)
    await program.settle()
    expect(renderer.list).toHaveLength(1)
    expect(program.of('enter')).toHaveLength(2)
    expect(rows.at(-1)).toEqual([])
  })
})

describe('the seat of a computer with no touch screen', () => {
  it('says it has touch only once the page has one, or a finger comes', async () => {
    for (const event of [{ type: 'touchscreen' }, { type: 'touch', kind: 'down', id: 1, x: 5, y: 5, time: 1 }] as const) {
      const { server } = start()
      const program = new Program(server)
      await window(program)
      expect(program.of('capabilities').map((e) => e.args[0])).toEqual([3])
      server.input(event)
      await program.settle()
      expect(program.of('capabilities').map((e) => e.args[0])).toEqual([3, 7])
    }
  })
})

describe('fingers on a program that takes touch', () => {
  async function touching (): Promise<Awaited<ReturnType<typeof scene>>> {
    const s = await scene()
    s.program.request(s.made.seat, 'get_touch', { new: core.wlTouch })
    await s.program.settle()
    return s
  }

  it('are numbered from nothing, and a number comes back once its finger left', async () => {
    const { server, program } = await touching()
    for (const id of [57, 58]) server.input(finger('down', 5, 5, id))
    server.input(finger('up', 5, 5, 57))
    server.input(finger('down', 6, 6, 59))
    server.input(finger('down', 7, 7, 60))
    await program.settle()
    expect(program.of('down').map((e) => e.args[3])).toEqual([0, 1, 0, 2])
  })

  it('are all over once one is cancelled, as wl_touch.cancel says', async () => {
    const { server, program } = await touching()
    for (const id of [3, 4]) server.input(finger('down', 5, 5, id))
    server.input(finger('cancel', 5, 5, 3))
    server.input(finger('move', 9, 9, 4))
    server.input(finger('up', 9, 9, 4))
    await program.settle()
    expect(program.of('cancel')).toHaveLength(1)
    expect(program.of('motion').filter((e) => e.args.length === 4)).toEqual([])
    expect(program.of('up')).toEqual([])
  })
})

describe('a finger drag the page loses', () => {
  it('is cancelled, not dropped where it was', async () => {
    const { server, program } = await scene()
    server.input(finger('down', 10, 20))
    server.input(finger('move', 40, 30))
    const dropped = vi.spyOn(server.data, 'cancelDrag')
    server.input(finger('cancel', 40, 30))
    await program.settle()
    expect(dropped).toHaveBeenCalled()
  })
})
