// What several programs, or a slow or careless one, may do to the windows, the focus and the page around them.
import { describe, expect, it } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import * as input from '../../src/display/wire/gen/input.js'
import * as shell from '../../src/display/wire/gen/shell.js'
import { Program, start } from './program.js'
import { window } from './scene.js'

type Input = Parameters<ReturnType<typeof start>['server']['input']>[0]
type Scene = Awaited<ReturnType<typeof window>>
const at = (kind: 'move' | 'down' | 'up', x: number, y: number, time = 1): Input => ({ type: 'pointer', kind, x, y, button: kind === 'move' ? 0 : 0x110, time })

/** A menu under the window, mapped, with a grab that names `serial`. */
async function menu (program: Program, scene: Scene, serial: number): Promise<{ popup: number, surface: number }> {
  const positioner = program.request(scene.wm, 'create_positioner', { new: shell.xdgPositioner })
  program.request(positioner, 'set_size', 100, 50)
  program.request(positioner, 'set_anchor_rect', 0, 0, 10, 10)
  program.request(positioner, 'set_anchor', 8)
  program.request(positioner, 'set_gravity', 8)
  const surface = program.request(scene.compositor, 'create_surface', { new: core.wlSurface })
  const xdg = program.request(scene.wm, 'get_xdg_surface', { new: shell.xdgSurface }, surface)
  const popup = program.request(xdg, 'get_popup', { new: shell.xdgPopup }, scene.xdg, positioner)
  program.request(popup, 'grab', scene.seat, serial)
  program.request(surface, 'commit')
  await program.settle()
  program.request(xdg, 'ack_configure', program.of('configure').filter(e => e.id === xdg).at(-1)?.args[0] as number)
  program.request(surface, 'attach', scene.buffer, 0, 0)
  program.request(surface, 'commit')
  await program.settle()
  return { popup, surface }
}

describe('a program that is slow', () => {
  it('is told of a canvas that changed before its first picture, once that is there', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program, [], 64, false)
    const sizes = (): unknown[] => program.of('configure').filter(e => e.id === scene.toplevel).map(e => e.args.slice(0, 2))
    server.resize(640, 480, 1)
    program.request(scene.xdg, 'ack_configure', program.of('configure').filter(e => e.id === scene.xdg).at(-1)?.args[0] as number)
    program.request(scene.surface, 'attach', scene.buffer, 0, 0)
    program.request(scene.surface, 'commit')
    await program.settle()
    expect(sizes().at(-1)).toEqual([640, 480])
  })
  it('may acknowledge every configure in turn, however many waited', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program)
    for (let i = 0; i < 100; i++) server.resize(800 + i, 600, 1)
    await program.settle()
    const serials = program.of('configure').filter(e => e.id === scene.xdg).map(e => e.args[0] as number).slice(-100)
    for (const serial of serials) program.request(scene.xdg, 'ack_configure', serial)
    await program.settle()
    expect(program.of('error')).toEqual([])
  })
})

describe('a window that filled the screen', () => {
  it('gives the page back while minimized, and takes it again when restored', async () => {
    const asked: boolean[] = []
    const { server } = start({ shell: { fullscreen: on => { asked.push(on) } } })
    const program = new Program(server)
    const scene = await window(program)
    program.request(scene.toplevel, 'set_fullscreen', 0)
    await program.settle()
    program.request(scene.toplevel, 'set_minimized')
    await program.settle()
    // The page tells the server what the browser then did.
    server.fullscreen(false)
    server.restore(server.windows.toplevels[0]?.id ?? 0)
    expect(asked).toEqual([true, false, true])
  })

  it('gives the page back when it closes', async () => {
    const asked: boolean[] = []
    const { server } = start({ shell: { fullscreen: on => { asked.push(on) } } })
    const program = new Program(server)
    const scene = await window(program)
    program.request(scene.toplevel, 'set_fullscreen', 0)
    await program.settle()
    program.request(scene.toplevel, 'destroy')
    await program.settle()
    expect(asked).toEqual([true, false])
  })

  it('has its title bar on the canvas once it no longer fills it', async () => {
    const { server, renderer } = start()
    server.resize(64, 64, 1)
    const program = new Program(server)
    const scene = await window(program, ['zxdg_decoration_manager_v1'])
    const decoration = program.request(scene.globals.zxdg_decoration_manager_v1 as number, 'get_toplevel_decoration', { new: shell.zxdgToplevelDecorationV1 }, scene.toplevel)
    program.request(decoration, 'set_mode', 2)
    program.request(scene.toplevel, 'unset_maximized')
    await program.settle()
    expect(renderer.list[0]?.decorated).toBe(true)
    expect(renderer.list[0]?.y).toBeGreaterThanOrEqual(30)
  })
})

describe('a program the person is not working in', () => {
  async function two (): Promise<{ server: ReturnType<typeof start>['server'], front: Program & { seat: number, surface: number, device: number }, back: Program, scene: Scene }> {
    const { server, renderer } = start()
    const back = new Program(server, 1)
    const scene = await window(back, ['xdg_activation_v1', 'wl_data_device_manager'])
    const front = new Program(server, 2)
    const mine = await window(front, ['wl_data_device_manager'])
    const device = front.request(mine.globals.wl_data_device_manager as number, 'get_data_device', { new: core.wlDataDevice }, mine.seat)
    front.request(mine.seat, 'get_keyboard', { new: core.wlKeyboard })
    await front.settle()
    // The person chooses it: it opened beside the one being worked in.
    server.restore(renderer.list.at(-1)?.id as number)
    await front.settle()
    expect(front.of('enter')).toHaveLength(1)
    return { server, front: Object.assign(front, { seat: mine.seat, surface: mine.surface, device }), back, scene }
  }

  it('does not take the keyboard with a token of its own', async () => {
    const { front, back, scene } = await two()
    const token = back.request(scene.globals.xdg_activation_v1 as number, 'get_activation_token', { new: shell.xdgActivationTokenV1 })
    back.request(token, 'commit')
    await back.settle()
    back.request(scene.globals.xdg_activation_v1 as number, 'activate', back.of('done').at(-1)?.args[0] as string, scene.surface)
    await back.settle()
    await front.settle()
    expect(front.of('leave')).toEqual([])
  })

  it('does not set the clipboard or the primary selection, though it names a serial', async () => {
    const { front, back, scene } = await two()
    const manager = scene.globals.wl_data_device_manager as number
    const device = back.request(manager, 'get_data_device', { new: core.wlDataDevice }, scene.seat)
    const source = back.request(manager, 'create_data_source', { new: core.wlDataSource })
    back.request(source, 'offer', 'text/plain')
    await front.settle()
    const before = front.of('selection').length
    for (const serial of [0, 1, 0xffffffff]) back.request(device, 'set_selection', source, serial)
    await back.settle()
    await front.settle()
    expect(front.of('selection').slice(before)).toEqual([])
    expect(back.of('error')).toEqual([])
  })

  it('does not take the keyboard with a menu', async () => {
    const { front, back, scene } = await two()
    const { popup } = await menu(back, scene, 0)
    await front.settle()
    expect(front.of('leave')).toEqual([])
    expect(back.of('popup_done').map(e => e.id)).toEqual([popup])
    expect(back.of('error')).toEqual([])
  })

  it('does not take the pointer with an old press', async () => {
    const { server, front, back, scene } = await two()
    back.request(scene.seat, 'get_pointer', { new: core.wlPointer })
    front.request(front.seat, 'get_pointer', { new: core.wlPointer })
    await back.settle()
    await front.settle()
    // `back` is in the middle of the canvas, `front` at its place in the cascade.
    for (const event of [at('move', 370, 270), at('down', 370, 270), at('up', 370, 270), at('move', 75, 75), at('down', 75, 75)]) server.input(event)
    await back.settle()
    await front.settle()
    const before = front.of('leave').length
    const manager = scene.globals.wl_data_device_manager as number
    back.request(back.request(manager, 'get_data_device', { new: core.wlDataDevice }, scene.seat), 'start_drag', null, scene.surface, null, back.of('button')[0]?.args[0] as number)
    await back.settle()
    await front.settle()
    expect(front.of('leave')).toHaveLength(before)
    // The program under the button may.
    front.request(front.device, 'start_drag', null, front.surface, null, front.of('button').at(-1)?.args[0] as number)
    await front.settle()
    expect(front.of('leave')).toHaveLength(before + 1)
  })
})

describe('a window that opens', () => {
  async function beside (): Promise<{ server: ReturnType<typeof start>['server'], renderer: ReturnType<typeof start>['renderer'], rows: { id: number, title: string }[][], back: Program, scene: Scene, front: Program }> {
    const rows: { id: number, title: string }[][] = []
    const { server, renderer } = start({ shell: { minimized: windows => { rows.push([...windows]) } } })
    const back = new Program(server, 1)
    const scene = await window(back, ['xdg_activation_v1'])
    back.request(scene.seat, 'get_keyboard', { new: core.wlKeyboard })
    await back.settle()
    return { server, renderer, rows, back, scene, front: new Program(server, 2) }
  }

  it('leaves the keyboard where it is, is marked and named in the row, until the person chooses it', async () => {
    const { server, renderer, rows, back, front } = await beside()
    const mine = await window(front, [], 64, false)
    front.request(mine.seat, 'get_keyboard', { new: core.wlKeyboard })
    front.request(mine.toplevel, 'set_title', 'Other')
    front.request(mine.xdg, 'ack_configure', front.of('configure').at(-1)?.args[0] as number)
    front.request(mine.surface, 'attach', mine.buffer, 0, 0)
    front.request(mine.surface, 'commit')
    await front.settle()
    await back.settle()
    expect(back.of('leave')).toEqual([])
    expect(front.of('enter')).toEqual([])
    const top = renderer.list.at(-1)
    expect(top?.title).toBe('[new] Other')
    expect(rows.at(-1)).toEqual([{ id: top?.id, title: '[new] Other' }])
    server.restore(top?.id as number)
    await front.settle()
    expect(front.of('enter')).toHaveLength(1)
    expect(renderer.list.at(-1)?.title).toBe('Other')
    expect(rows.at(-1)).toEqual([])
  })

  it('takes the keyboard with a live token of the program that has it', async () => {
    const { back, scene, front } = await beside()
    const token = back.request(scene.globals.xdg_activation_v1 as number, 'get_activation_token', { new: shell.xdgActivationTokenV1 })
    back.request(token, 'commit')
    await back.settle()
    const mine = await window(front, ['xdg_activation_v1'], 64, false)
    front.request(mine.seat, 'get_keyboard', { new: core.wlKeyboard })
    front.request(mine.globals.xdg_activation_v1 as number, 'activate', back.of('done').at(-1)?.args[0] as string, mine.surface)
    front.request(mine.xdg, 'ack_configure', front.of('configure').at(-1)?.args[0] as number)
    front.request(mine.surface, 'attach', mine.buffer, 0, 0)
    front.request(mine.surface, 'commit')
    await front.settle()
    expect(front.of('enter')).toHaveLength(1)
  })

  it('takes the keyboard from a window of its own program', async () => {
    const { server, back, scene } = await beside()
    const again = new Program(server, 1)
    const second = await window(again)
    again.request(second.seat, 'get_keyboard', { new: core.wlKeyboard })
    await again.settle()
    expect(again.of('enter')).toHaveLength(1)
    expect(scene.surface).toBeGreaterThan(0)
    await back.settle()
  })
})

describe('the program that has the keyboard', () => {
  it('is named to the page, which asks before another opens a link', async () => {
    const heard: (number | undefined)[] = []
    const { server, renderer } = start({ shell: { keyboard: program => { heard.push(program) } } })
    const first = new Program(server, 1)
    await window(first)
    await window(new Program(server, 2))
    expect(heard).toEqual([1])
    server.restore(renderer.list.at(-1)?.id as number)
    expect(heard).toEqual([1, 2])
    server.ended(2)
    server.ended(1)
    expect(heard).toEqual([1, 2, 1, undefined])
  })
})

describe('a window that is resized by its edge', () => {
  async function resizing (edges: number): Promise<{ server: ReturnType<typeof start>['server'], renderer: ReturnType<typeof start>['renderer'], program: Program, scene: Scene, from: { x: number, y: number }, sizes: () => [number, number][], serials: () => number[] }> {
    const { server, renderer } = start()
    await window(new Program(server, 9))
    const program = new Program(server)
    const scene = await window(program)
    program.request(scene.seat, 'get_pointer', { new: core.wlPointer })
    program.request(scene.xdg, 'set_window_geometry', 0, 0, 64, 64)
    program.request(scene.surface, 'commit')
    await program.settle()
    const own = renderer.list.at(-1) as { x: number, y: number }
    const from = { x: own.x + 5, y: own.y + 5 }
    server.input(at('move', from.x, from.y)); server.input(at('down', from.x, from.y))
    await program.settle()
    const sizes = (): [number, number][] => program.of('configure').filter(e => e.id === scene.toplevel).map(e => [e.args[0] as number, e.args[1] as number])
    const serials = (): number[] => program.of('configure').filter(e => e.id === scene.xdg).map(e => e.args[0] as number)
    // It acknowledged the focus's configure, as a program does.
    program.request(scene.xdg, 'ack_configure', serials().at(-1) as number)
    program.request(scene.toplevel, 'resize', scene.seat, program.of('button').at(-1)?.args[0] as number, edges)
    await program.settle()
    return { server, renderer, program, scene, from, sizes, serials }
  }

  it('is told one size at a time, the newest when it has acknowledged the last', async () => {
    const { server, program, scene, from, sizes, serials } = await resizing(8)
    const before = sizes().length
    for (let i = 1; i <= 100; i++) server.input(at('move', from.x + i, from.y))
    await program.settle()
    expect(sizes()).toHaveLength(before)
    program.request(scene.xdg, 'ack_configure', serials().at(-1) as number)
    await program.settle()
    expect(sizes().slice(before)).toEqual([[164, 64]])
    for (let i = 101; i <= 120; i++) server.input(at('move', from.x + i, from.y))
    server.input(at('up', from.x + 120, from.y))
    await program.settle()
    expect(sizes().slice(before)).toEqual([[164, 64], [184, 64]])
    expect(program.of('error')).toEqual([])
  })

  it('keeps its far edge in place when the last size is drawn after the button is up', async () => {
    const { server, renderer, program, scene, from, sizes, serials } = await resizing(4)
    const right = (): number => { const w = renderer.list.at(-1) as { x: number, geometry: { width: number } }; return w.x + w.geometry.width }
    const edge = right()
    server.input(at('move', from.x - 36, from.y)); server.input(at('up', from.x - 36, from.y))
    await program.settle()
    expect(sizes().at(-1)).toEqual([100, 64])
    program.request(scene.xdg, 'ack_configure', serials().at(-1) as number)
    program.request(scene.surface, 'attach', program.request(scene.pool, 'create_buffer', { new: core.wlBuffer }, 0, 100, 64, 400, 0), 0, 0)
    program.request(scene.xdg, 'set_window_geometry', 0, 0, 100, 64)
    program.request(scene.surface, 'commit')
    await program.settle()
    expect(right()).toBe(edge)
  })
})

describe('something being dragged', () => {
  it('is given back, not dropped, when the person leaves the page', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program, ['wl_data_device_manager'])
    const manager = scene.globals.wl_data_device_manager as number
    program.request(scene.seat, 'get_pointer', { new: core.wlPointer })
    const device = program.request(manager, 'get_data_device', { new: core.wlDataDevice }, scene.seat)
    await program.settle()
    server.input(at('move', 390, 290)); server.input(at('down', 390, 290))
    await program.settle()
    const source = program.request(manager, 'create_data_source', { new: core.wlDataSource })
    program.request(source, 'offer', 'text/plain')
    program.request(device, 'start_drag', source, scene.surface, null, program.of('button')[0]?.args[0] as number)
    await program.settle()
    server.input(at('move', 392, 292))
    await program.settle()
    const offer = program.of('data_offer').at(-1)?.args[0] as number
    program.request(source, 'set_actions', 1)
    program.request(offer, 'set_actions', 1, 1)
    program.request(offer, 'accept', 1, 'text/plain')
    await program.settle()
    server.input({ type: 'pointer', kind: 'cancel', x: 392, y: 292, button: 0x110, time: 2 })
    await program.settle()
    expect(program.of('drop')).toEqual([])
    expect(program.of('cancelled').map(e => e.id)).toEqual([source])
    expect(program.of('error')).toEqual([])
  })
})

describe('a menu', () => {
  it('ends with a press on the title bar of its own window', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const first = new Program(server, 9)
    await window(first)
    const scene = await window(program, ['zxdg_decoration_manager_v1'])
    program.request(program.request(scene.globals.zxdg_decoration_manager_v1 as number, 'get_toplevel_decoration', { new: shell.zxdgToplevelDecorationV1 }, scene.toplevel), 'set_mode', 2)
    program.request(scene.seat, 'get_pointer', { new: core.wlPointer })
    await program.settle()
    const place = renderer.list.find(w => w.decorated) as { x: number, y: number }
    server.input(at('move', place.x + 2, place.y + 2)); server.input(at('down', place.x + 2, place.y + 2))
    await program.settle()
    await menu(program, scene, program.of('button').at(-1)?.args[0] as number)
    server.input(at('up', place.x + 2, place.y + 2))
    server.input(at('down', place.x + 5, place.y - 10))
    await program.settle()
    expect(program.of('popup_done')).toHaveLength(1)
  })

  it('has the pointer over it while the button that opened it is still down', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program)
    program.request(scene.seat, 'get_pointer', { new: core.wlPointer })
    await program.settle()
    server.input(at('move', 369, 269)); server.input(at('down', 369, 269))
    await program.settle()
    const { surface } = await menu(program, scene, program.of('button').at(-1)?.args[0] as number)
    server.input(at('move', 390, 290)); server.input(at('up', 390, 290))
    await program.settle()
    // A release on a popup waits for the program to say that it has read what it was sent.
    for (let n = 0; n < 3; n++) {
      program.request(scene.wm, 'pong', program.of('ping').at(-1)?.args[0] as number)
      await program.settle()
      await new Promise(resolve => setTimeout(resolve, 40))
    }
    await program.settle()
    expect(program.of('enter').at(-1)?.args[1]).toBe(surface)
    expect(program.events.findIndex(e => e.name === 'enter' && e.args[1] === surface)).toBeLessThan(program.events.findLastIndex(e => e.name === 'button'))
  })
})

describe('a menu whose window or canvas changes', () => {
  async function placed (reactive: boolean): Promise<[number, number][]> {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program)
    const positioner = program.request(scene.wm, 'create_positioner', { new: shell.xdgPositioner })
    program.request(positioner, 'set_size', 100, 50)
    program.request(positioner, 'set_anchor_rect', 0, 0, 10, 10)
    program.request(positioner, 'set_anchor', 8)
    program.request(positioner, 'set_gravity', 8)
    program.request(positioner, 'set_constraint_adjustment', 3)
    if (reactive) program.request(positioner, 'set_reactive')
    const surface = program.request(scene.compositor, 'create_surface', { new: core.wlSurface })
    const xdg = program.request(scene.wm, 'get_xdg_surface', { new: shell.xdgSurface }, surface)
    const popup = program.request(xdg, 'get_popup', { new: shell.xdgPopup }, scene.xdg, positioner)
    program.request(surface, 'commit')
    await program.settle()
    program.request(xdg, 'ack_configure', program.of('configure').filter(e => e.id === xdg).at(-1)?.args[0] as number)
    program.request(surface, 'attach', scene.buffer, 0, 0)
    program.request(surface, 'commit')
    await program.settle()
    server.resize(440, 320, 1)
    await program.settle()
    await program.settle()
    expect(program.of('error')).toEqual([])
    return program.of('configure').filter(e => e.id === popup).map(e => [e.args[0] as number, e.args[1] as number])
  }

  it('is placed again where its program asked for that', async () => {
    const told = await placed(true)
    expect(told).toHaveLength(2)
    // The parent stands at 368, 268 until it draws at the new size: the menu is slid back onto the canvas.
    expect(told[1]).toEqual([440 - 100 - 368, 320 - 50 - 268])
  })

  it('stays where it was where not', async () => {
    expect(await placed(false)).toHaveLength(1)
  })
})

describe('a window that is dragged', () => {
  it('cannot be lost beyond the canvas', async () => {
    const { server, renderer } = start()
    await window(new Program(server, 9))
    const program = new Program(server)
    const scene = await window(program)
    program.request(scene.seat, 'get_pointer', { new: core.wlPointer })
    await program.settle()
    for (const [x, y] of [[-3000, 300], [3000, 300], [300, 3000]] as const) {
      const own = renderer.list.at(-1) as { x: number, y: number }
      const from = [Math.max(own.x, 0) + 5, own.y + 5] as const
      server.input(at('move', ...from)); server.input(at('down', ...from))
      await program.settle()
      program.request(scene.toplevel, 'move', scene.seat, program.of('button').at(-1)?.args[0] as number)
      await program.settle()
      server.input(at('move', x, y)); server.input(at('up', x, y))
      await program.settle()
      const window = renderer.list.at(-1) as { x: number, y: number, geometry: { width: number } }
      expect(window.x).toBeLessThan(800)
      expect(window.x + window.geometry.width).toBeGreaterThan(0)
      expect(window.y).toBeLessThan(600)
    }
  })
})

describe('a game that holds the pointer', () => {
  async function locked (): Promise<{ held: boolean[], server: ReturnType<typeof start>['server'], program: Program, scene: Scene }> {
    const held: boolean[] = []
    const { server } = start({ shell: { pointerLock: on => { held.push(on) } } })
    const program = new Program(server)
    const scene = await window(program, ['zwp_pointer_constraints_v1'])
    const pointer = program.request(scene.seat, 'get_pointer', { new: core.wlPointer })
    await program.settle()
    server.input(at('move', 390, 290))
    // 2: persistent.
    program.request(scene.globals.zwp_pointer_constraints_v1 as number, 'lock_pointer', { new: input.zwpLockedPointerV1 }, scene.surface, pointer, null, 2)
    await program.settle()
    expect(held).toEqual([true])
    return { held, server, program, scene }
  }

  it('has it again when the person is back at the page', async () => {
    const { held, server } = await locked()
    server.input({ type: 'focus', on: false })
    server.input({ type: 'focus', on: true })
    expect(held).toEqual([true, false, true])
  })

  it('is told when the browser takes the lock away, and locks again at the next press', async () => {
    const { held, server, program } = await locked()
    server.input({ type: 'unlocked' })
    await program.settle()
    expect(program.of('unlocked')).toHaveLength(1)
    server.input(at('down', 390, 290))
    server.input(at('up', 390, 290))
    await program.settle()
    expect(program.of('locked')).toHaveLength(2)
    expect(held).toEqual([true, false, true])
  })

  it('lets it go with its window, though the lock object is still there', async () => {
    const { held, program, scene } = await locked()
    program.request(scene.toplevel, 'destroy')
    program.request(scene.xdg, 'destroy')
    program.request(scene.surface, 'destroy')
    await program.settle()
    expect(held).toEqual([true, false])
  })
})

describe('a subsurface whose surface is gone', () => {
  it('is not shown by a later commit of its parent', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const scene = await window(program, ['wl_subcompositor'])
    const child = program.request(scene.compositor, 'create_surface', { new: core.wlSurface })
    program.request(scene.globals.wl_subcompositor as number, 'get_subsurface', { new: core.wlSubsurface }, child, scene.surface)
    program.request(child, 'attach', scene.buffer, 0, 0)
    program.request(child, 'commit')
    program.request(child, 'destroy')
    program.request(scene.surface, 'commit')
    await program.settle()
    expect(renderer.surfaces.size).toBe(1)
  })
})

describe('a long text of an input method', () => {
  it('arrives whole', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program, ['zwp_text_input_manager_v3'])
    program.request(scene.seat, 'get_keyboard', { new: core.wlKeyboard })
    const field = program.request(scene.globals.zwp_text_input_manager_v3 as number, 'get_text_input', { new: input.zwpTextInputV3 }, scene.seat)
    program.request(field, 'enable')
    program.request(field, 'commit')
    await program.settle()
    const text = '語'.repeat(2500)
    server.input({ type: 'text', kind: 'commit', text, cursor: 0 })
    await program.settle()
    expect(program.of('commit_string').map(e => e.args[0]).join('')).toBe(text)
  })
})

describe('a copy of a program that has ended', () => {
  it('is refused to the page, which would write an empty text over the person\'s own', async () => {
    let read: ((type: string) => Promise<Uint8Array>) | undefined
    const { server } = start({ clipboard: { offered: (_types, get) => { read = get }, outside: undefined } })
    const program = new Program(server, 4)
    const scene = await window(program, ['wl_data_device_manager'])
    const manager = scene.globals.wl_data_device_manager as number
    const source = program.request(manager, 'create_data_source', { new: core.wlDataSource })
    program.request(source, 'offer', 'text/plain')
    program.request(program.request(manager, 'get_data_device', { new: core.wlDataDevice }, scene.seat), 'set_selection', source, 0)
    await program.settle()
    server.ended(4)
    await expect(read?.('text/plain')).rejects.toThrow('gone')
  })
})

describe('a window that is put away', () => {
  it('is told that nothing of it is seen, until it is back', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const scene = await window(program)
    const suspended = (): boolean => new Uint32Array((program.of('configure').filter(e => e.id === scene.toplevel).at(-1)?.args[2] as Uint8Array).slice().buffer).includes(9)
    program.request(scene.toplevel, 'set_minimized')
    await program.settle()
    expect(renderer.list).toEqual([])
    expect(suspended()).toBe(true)
    server.restore(1)
    await program.settle()
    expect(suspended()).toBe(false)
  })
})

describe('a program\'s first window', () => {
  it('is told to the page once, when it is on the screen', async () => {
    const shown: number[] = []
    const { server } = start({ shell: { shown: program => { shown.push(program) } } })
    const program = new Program(server, 3)
    await window(program)
    await window(program)
    expect(shown).toEqual([3])
  })
})

describe('a window that will take the keyboard', () => {
  const ACTIVATED = 4
  const first = (program: Program, toplevel: number): number[] => {
    const args = program.of('configure').filter(e => e.id === toplevel)[0]?.args
    return [...new Uint32Array((args?.[2] as Uint8Array).slice().buffer)]
  }

  it('is told it is in use before it draws, so its first picture is not greyed', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program, [], 64, false)
    expect(first(program, scene.toplevel)).toContain(ACTIVATED)
  })

  it('is not told so while the page has no focus', async () => {
    const { server } = start()
    server.input({ type: 'focus', on: false })
    const program = new Program(server)
    const scene = await window(program, [], 64, false)
    expect(first(program, scene.toplevel)).not.toContain(ACTIVATED)
  })

  it('is not told so while another program has the keyboard', async () => {
    const { server } = start()
    await window(new Program(server, 1))
    const late = new Program(server, 2)
    const scene = await window(late, [], 64, false)
    expect(first(late, scene.toplevel)).not.toContain(ACTIVATED)
  })
})
