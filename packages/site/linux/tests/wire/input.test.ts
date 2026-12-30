import { describe, expect, it } from 'vitest'
import type { ClipboardLink } from '../../src/seams.js'
import * as core from '../../src/display/wire/gen/core.js'
import * as input from '../../src/display/wire/gen/input.js'
import * as shell from '../../src/display/wire/gen/shell.js'
import { Program, start } from './program.js'
import { window } from './scene.js'

const at = (kind: 'move' | 'down' | 'up', x: number, y: number, time = 1): Parameters<ReturnType<typeof start>['server']['input']>[0] =>
  ({ type: 'pointer', kind, x, y, button: kind === 'move' ? 0 : 0x110, time })

/** The pointer and keyboard of a mapped window. */
async function seated (program: Program, more: readonly string[] = []): Promise<Awaited<ReturnType<typeof window>> & { pointer: number, keyboard: number }> {
  const scene = await window(program, more, 64)
  const pointer = program.request(scene.seat, 'get_pointer', { new: core.wlPointer })
  const keyboard = program.request(scene.seat, 'get_keyboard', { new: core.wlKeyboard })
  await program.settle()
  return { ...scene, pointer, keyboard }
}

/** The window of 64x64 sits in the middle of the canvas of 800x600. */
const corner = { x: 368, y: 268 }

describe('the seat', () => {
  it('gives the pointer in the surface\'s coordinates and keeps it while a button is held', async () => {
    const { server } = start()
    const program = new Program(server)
    await seated(program)
    server.input(at('move', corner.x + 10, corner.y + 20))
    server.input(at('down', corner.x + 10, corner.y + 20))
    server.input(at('move', corner.x - 5, corner.y + 20))
    await program.settle()
    expect(program.of('enter').at(-1)?.args.slice(2)).toEqual([10, 20])
    expect(program.of('motion').at(-1)?.args.slice(1)).toEqual([-5, 20])
    expect(program.of('button').at(-1)?.args.slice(2)).toEqual([0x110, 1])
    expect(program.of('leave')).toEqual([])
  })

  it('sends each key once, with the focus the page has', async () => {
    const { server } = start()
    const program = new Program(server)
    await seated(program)
    server.input({ type: 'key', down: true, code: 30, time: 1 })
    server.input({ type: 'key', down: true, code: 30, time: 2 })
    server.input({ type: 'focus', on: false })
    server.input({ type: 'key', down: true, code: 31, time: 3 })
    await program.settle()
    expect(program.of('key').map(e => e.args.slice(2))).toEqual([[30, 1]])
    expect(program.of('leave')).toHaveLength(1)
  })
})

describe('a new keymap', () => {
  it('is followed by what is held, as the program starts its state over', async () => {
    const { server } = start()
    const program = new Program(server)
    await seated(program)
    server.input({ type: 'modifiers', depressed: 128, latched: 0, locked: 0, group: 0 })
    server.input({ type: 'keymap', text: 'xkb_keymap {}' })
    await program.settle()
    const names = program.events.map((e) => e.name).filter((name) => name === 'keymap' || name === 'modifiers')
    expect(names.slice(-2)).toEqual(['keymap', 'modifiers'])
    expect(program.of('modifiers').at(-1)?.args.slice(1)).toEqual([128, 0, 0, 0])
  })
})

describe('popups', () => {
  it('are placed by the positioner and end with a press outside', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const scene = await seated(program)
    const positioner = program.request(scene.wm, 'create_positioner', { new: shell.xdgPositioner })
    program.request(positioner, 'set_size', 100, 50)
    program.request(positioner, 'set_anchor_rect', 0, 0, 10, 10)
    program.request(positioner, 'set_anchor', 8)
    program.request(positioner, 'set_gravity', 8)
    const surface = program.request(scene.compositor, 'create_surface', { new: core.wlSurface })
    const xdg = program.request(scene.wm, 'get_xdg_surface', { new: shell.xdgSurface }, surface)
    const popup = program.request(xdg, 'get_popup', { new: shell.xdgPopup }, scene.xdg, positioner)
    server.input(at('move', corner.x + 1, corner.y + 1))
    server.input(at('down', corner.x + 1, corner.y + 1))
    await program.settle()
    program.request(popup, 'grab', scene.seat, program.of('button').at(-1)?.args[0] as number)
    program.request(surface, 'commit')
    await program.settle()
    expect(program.of('configure').find(e => e.id === popup)?.args).toEqual([10, 10, 100, 50])
    program.request(xdg, 'ack_configure', program.of('configure').filter(e => e.id === xdg).at(-1)?.args[0] as number)
    program.request(surface, 'attach', scene.buffer, 0, 0)
    program.request(surface, 'commit')
    await program.settle()
    expect(renderer.list.map(w => w.role)).toEqual(['toplevel', 'popup'])
    expect(renderer.list[1]).toMatchObject({ x: corner.x + 10, y: corner.y + 10 })
    server.input(at('up', corner.x + 1, corner.y + 1))
    server.input(at('down', 5, 5))
    await program.settle()
    expect(program.of('popup_done')).toHaveLength(1)
    expect(renderer.list.map(w => w.role)).toEqual(['toplevel'])
  })
})

describe('the clipboard', () => {
  const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
  const collect = (port: MessagePort): Promise<string> => new Promise(resolve => {
    let text = ''
    port.onmessage = ({ data }: { data: Uint8Array | null }) => {
      if (data === null) { port.close(); resolve(text) } else text += new TextDecoder().decode(data)
    }
  })

  it('gives the page what a program copies', async () => {
    let read: Promise<Uint8Array> | undefined
    const clipboard: ClipboardLink = { offered: (types, get) => { read = get(types[0] as string) }, outside: undefined }
    const { server } = start({ clipboard })
    const program = new Program(server)
    const scene = await seated(program, ['wl_data_device_manager'])
    const manager = scene.globals.wl_data_device_manager as number
    const source = program.request(manager, 'create_data_source', { new: core.wlDataSource })
    program.request(source, 'offer', 'text/plain')
    const device = program.request(manager, 'get_data_device', { new: core.wlDataDevice }, scene.seat)
    program.request(device, 'set_selection', source, 0)
    await program.settle()
    const port = (program.of('send')[0]?.args[1] as { port: MessagePort }).port
    port.postMessage(bytes('copied'))
    port.postMessage(null)
    expect(new TextDecoder().decode(await read)).toBe('copied')
  })

  it('lets a program set its current source again, after adding a type', async () => {
    let offers = 0
    const { server } = start({ clipboard: { offered: () => { offers++ }, outside: undefined } })
    const program = new Program(server)
    const scene = await seated(program, ['wl_data_device_manager'])
    const manager = scene.globals.wl_data_device_manager as number
    const source = program.request(manager, 'create_data_source', { new: core.wlDataSource })
    program.request(source, 'offer', 'text/plain')
    const device = program.request(manager, 'get_data_device', { new: core.wlDataDevice }, scene.seat)
    program.request(device, 'set_selection', source, 0)
    program.request(source, 'offer', 'SAVE_TARGETS')
    program.request(device, 'set_selection', source, 0)
    await program.settle()
    expect(program.of('error')).toEqual([])
    expect(offers).toBe(1)
  })

  it('gives a program what lies outside', async () => {
    const clipboard: ClipboardLink = { offered: () => {}, outside: { types: ['text/plain'], read: async () => bytes('pasted') } }
    const { server } = start({ clipboard })
    const program = new Program(server)
    const scene = await seated(program, ['wl_data_device_manager'])
    program.request(scene.globals.wl_data_device_manager as number, 'get_data_device', { new: core.wlDataDevice }, scene.seat)
    await program.settle()
    const offer = program.of('selection')[0]?.args[0] as number
    const channel = new MessageChannel()
    const text = collect(channel.port2)
    program.request(offer, 'receive', 'UTF8_STRING', { file: { file: 9, kind: 'pipe', end: 'write', port: channel.port1 } })
    await program.settle()
    expect(await text).toBe('pasted')
  })
})

describe('a press without movement', () => {
  it('says no motion', async () => {
    const { server } = start()
    const program = new Program(server)
    await seated(program)
    server.input(at('move', corner.x + 10, corner.y + 10))
    server.input(at('move', corner.x + 11, corner.y + 10))
    server.input(at('move', corner.x + 11, corner.y + 10))
    server.input(at('down', corner.x + 11, corner.y + 10))
    server.input(at('move', corner.x + 11, corner.y + 10))
    await program.settle()
    expect(program.of('motion')).toHaveLength(1)
  })
})

describe('a locked pointer', () => {
  async function locked (): Promise<{ server: ReturnType<typeof start>['server'], program: Program, held: number }> {
    const { server } = start()
    const program = new Program(server)
    const scene = await seated(program, ['zwp_pointer_constraints_v1', 'zwp_relative_pointer_manager_v1'])
    server.input(at('move', corner.x + 10, corner.y + 10))
    program.request(scene.globals.zwp_relative_pointer_manager_v1 as number, 'get_relative_pointer', { new: input.zwpRelativePointerV1 }, scene.pointer)
    const held = program.request(scene.globals.zwp_pointer_constraints_v1 as number, 'lock_pointer', { new: input.zwpLockedPointerV1 }, scene.surface, scene.pointer, null, 2)
    await program.settle()
    program.events.length = 0
    return { server, program, held }
  }

  it('stays on its window however far the hand goes, and ends each movement with a frame', async () => {
    const { server, program } = await locked()
    server.input(at('move', corner.x + 30, corner.y + 10))
    server.input(at('move', corner.x + 900, corner.y + 10))
    server.input({ type: 'wheel', x: corner.x + 900, y: corner.y + 10, dx: 0, dy: 1, steps: true, time: 2 })
    await program.settle()
    expect(program.events.map((e) => e.name).filter((n) => !n.startsWith('axis'))).toEqual(['relative_motion', 'frame', 'relative_motion', 'frame', 'frame'])
  })

  it('says no leap when the lock is let go', async () => {
    const { server, program, held } = await locked()
    server.input(at('move', corner.x + 500, corner.y + 10))
    program.request(held, 'destroy')
    await program.settle()
    program.events.length = 0
    server.input(at('move', corner.x + 20, corner.y + 10))
    server.input(at('move', corner.x + 25, corner.y + 10))
    await program.settle()
    expect(program.of('relative_motion').map((e) => e.args[2])).toEqual([5])
  })
})

describe('relative motion where the pointer changes surface', () => {
  it('is told neither with a leave nor with an enter: Xwayland would move its pointer by it', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await seated(program, ['zwp_relative_pointer_manager_v1'])
    program.request(scene.globals.zwp_relative_pointer_manager_v1 as number, 'get_relative_pointer', { new: input.zwpRelativePointerV1 }, scene.pointer)
    server.input(at('move', corner.x + 10, corner.y + 10))
    await program.settle()
    program.events.length = 0
    server.input(at('move', 5, 5))
    server.input(at('move', corner.x + 20, corner.y + 20))
    server.input(at('move', corner.x + 25, corner.y + 20))
    await program.settle()
    const names = program.events.map((e) => e.name)
    expect(names.slice(0, 2)).toEqual(['leave', 'frame'])
    // Back on the window the enter says where the pointer is; the next movement is told with its motion in one frame.
    expect(names.slice(2)).toEqual(['enter', 'frame', 'relative_motion', 'motion', 'frame'])
  })
})

describe('a wheel event that moved neither axis', () => {
  it('says nothing: axis_source never comes on its own', async () => {
    const { server } = start()
    const program = new Program(server)
    await seated(program)
    server.input(at('move', corner.x + 1, corner.y + 1))
    await program.settle()
    program.events.length = 0
    server.input({ type: 'wheel', x: corner.x + 1, y: corner.y + 1, dx: 0, dy: 0, steps: false, time: 2 })
    await program.settle()
    expect(program.events).toEqual([])
  })
})
