// What a person does with a window's frame, and what its program is told when the parts it hangs from go away.
import { describe, expect, it } from 'vitest'
import * as core from '../../src/display/wire/gen/core.js'
import * as shell from '../../src/display/wire/gen/shell.js'
import * as surfaces from '../../src/display/wire/gen/surface.js'
import { Program, start } from './program.js'
import { type Scene, window } from './scene.js'

async function popupUnder (program: Program, scene: Scene, grab = false): Promise<{ popup: number, surface: number, xdg: number }> {
  const positioner = program.request(scene.wm, 'create_positioner', { new: shell.xdgPositioner })
  program.request(positioner, 'set_size', 20, 20)
  program.request(positioner, 'set_anchor_rect', 0, 0, 1, 1)
  const surface = program.request(scene.compositor, 'create_surface', { new: core.wlSurface })
  const xdg = program.request(scene.wm, 'get_xdg_surface', { new: shell.xdgSurface }, surface)
  const popup = program.request(xdg, 'get_popup', { new: shell.xdgPopup }, scene.xdg, positioner)
  if (grab) program.request(popup, 'grab', scene.seat, program.of('enter').at(-1)?.args[0] as number ?? 0)
  program.request(surface, 'commit')
  await program.settle()
  program.request(xdg, 'ack_configure', program.of('configure').filter(e => e.id === xdg).at(-1)?.args[0] as number)
  program.request(surface, 'attach', scene.buffer, 0, 0)
  program.request(surface, 'commit')
  await program.settle()
  return { popup, surface, xdg }
}

describe('a popup', () => {
  it('is told that it is done when its parent is unmapped', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program)
    const { popup } = await popupUnder(program, scene)
    program.request(scene.surface, 'attach', null, 0, 0)
    program.request(scene.surface, 'commit')
    await program.settle()
    expect(program.of('popup_done').map(e => e.id)).toEqual([popup])
  })
})

describe('the first window, which fills the canvas', () => {
  const sizes = (program: Program, toplevel: number): unknown[] => program.of('configure').filter(e => e.id === toplevel).map(e => e.args.slice(0, 2))

  it('is told its size once more when its first picture has another', async () => {
    const { server } = start()
    server.resize(400, 300, 1)
    const program = new Program(server)
    const { toplevel } = await window(program)
    expect(sizes(program, toplevel)).toEqual([[400, 300], [400, 300]])
  })

  it('is told no more when its first picture fills the canvas', async () => {
    const { server } = start()
    server.resize(64, 64, 1)
    const program = new Program(server)
    const { toplevel } = await window(program)
    expect(sizes(program, toplevel)).toEqual([[64, 64]])
  })

  it('fills it although the program says at its start that it is not maximized', async () => {
    const { server, renderer } = start()
    server.resize(400, 300, 1)
    const program = new Program(server)
    // As GTK 4 does after gtk_window_unmaximize: right after the first commit, before the first size is read.
    const { toplevel, xdg, surface, buffer } = await window(program, [], 64, false)
    program.request(toplevel, 'unset_maximized')
    program.request(toplevel, 'unset_fullscreen')
    await program.settle()
    expect(sizes(program, toplevel).at(-1)).toEqual([400, 300])
    program.request(xdg, 'ack_configure', program.of('configure').filter(e => e.id === xdg).at(-1)?.args[0] as number)
    program.request(surface, 'attach', buffer, 0, 0)
    program.request(surface, 'commit')
    await program.settle()
    expect(renderer.list.at(-1)).toMatchObject({ maximized: true })
    program.request(toplevel, 'unset_maximized')
    await program.settle()
    expect(renderer.list.at(-1)).toMatchObject({ maximized: false })
  })
})

describe('a second window that is maximized with the display\'s frame', () => {
  it('keeps the title bar above it, and gives it back its place', async () => {
    const { server, renderer } = start()
    server.resize(400, 300, 1)
    const program = new Program(server)
    await window(program)
    const second = await window(program, ['zxdg_decoration_manager_v1'])
    const decoration = program.request(second.globals.zxdg_decoration_manager_v1 as number, 'get_toplevel_decoration', { new: shell.zxdgToplevelDecorationV1 }, second.toplevel)
    program.request(decoration, 'set_mode', 2)
    program.request(second.toplevel, 'set_maximized')
    await program.settle()
    expect(renderer.list.at(-1)).toMatchObject({ decorated: true, maximized: false, y: 30 })
    expect(program.of('configure').filter(e => e.id === second.toplevel).at(-1)?.args.slice(0, 2)).toEqual([400, 270])
    program.request(second.toplevel, 'unset_maximized')
    await program.settle()
    expect(renderer.list.at(-1)).toMatchObject({ decorated: true, maximized: false })
  })
})

describe('a drag of the left edge', () => {
  it('moves the window of a program that sets no geometry', async () => {
    const { server, renderer } = start()
    server.resize(400, 300, 1)
    const program = new Program(server)
    await window(program)
    const second = await window(program)
    program.request(second.seat, 'get_pointer', { new: core.wlPointer })
    await program.settle()
    const before = renderer.list.at(-1)
    server.input({ type: 'pointer', kind: 'down', x: (before?.x ?? 0) + 1, y: (before?.y ?? 0) + 30, button: 0, time: 1 })
    await program.settle()
    const serial = program.of('button').at(-1)?.args[0] as number
    program.request(second.toplevel, 'resize', second.seat, serial, 4)
    server.input({ type: 'pointer', kind: 'move', x: (before?.x ?? 0) - 19, y: (before?.y ?? 0) + 30, button: 0, time: 2 })
    await program.settle()
    program.request(second.xdg, 'ack_configure', program.of('configure').filter(e => e.id === second.xdg).at(-1)?.args[0] as number)
    const buffer = program.request(second.pool, 'create_buffer', { new: core.wlBuffer }, 0, 84, 64, 336, 0)
    program.request(second.surface, 'attach', buffer, 0, 0)
    program.request(second.surface, 'commit')
    await program.settle()
    expect(renderer.list.at(-1)?.x).toBe((before?.x ?? 0) - 20)
  })
})

describe('a menu that grabs', () => {
  it('keeps the keyboard when its own window under it is pressed', async () => {
    const { server, renderer } = start()
    server.resize(400, 300, 1)
    const program = new Program(server)
    const scene = await window(program)
    program.request(scene.seat, 'get_pointer', { new: core.wlPointer })
    const keyboard = program.request(scene.seat, 'get_keyboard', { new: core.wlKeyboard })
    await program.settle()
    const { popup, surface } = await popupUnder(program, scene, true)
    void popup
    const enters = (): unknown[] => program.of('enter').filter(e => e.id === keyboard).map(e => e.args[1])
    expect(enters().at(-1)).toBe(surface)
    const under = renderer.list[0]
    server.input({ type: 'pointer', kind: 'down', x: (under?.x ?? 0) + 60, y: (under?.y ?? 0) + 60, button: 0, time: 1 })
    await program.settle()
    expect(enters().at(-1)).toBe(surface)
  })
})

describe('a window geometry larger than the surface', () => {
  it('is what of it the surfaces cover', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const scene = await window(program)
    program.request(scene.xdg, 'set_window_geometry', -60, -60, 300, 300)
    program.request(scene.surface, 'commit')
    await program.settle()
    expect(renderer.list[0]?.geometry).toEqual({ x: 0, y: 0, width: 64, height: 64 })
  })
})

describe('a reactive popup', () => {
  it('is placed again when the canvas shrinks, and only a reactive one', async () => {
    for (const reactive of [true, false]) {
      const { server } = start()
      server.resize(400, 300, 1)
      const program = new Program(server)
      const scene = await window(program)
      const positioner = program.request(scene.wm, 'create_positioner', { new: shell.xdgPositioner })
      program.request(positioner, 'set_size', 100, 100)
      program.request(positioner, 'set_anchor_rect', 0, 0, 1, 1)
      program.request(positioner, 'set_gravity', 8)
      program.request(positioner, 'set_offset', 100, 0)
      program.request(positioner, 'set_constraint_adjustment', 1)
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
      const places = (): unknown[] => program.of('configure').filter(e => e.id === popup).map(e => e.args[0])
      expect(places()).toHaveLength(1)
      server.resize(180, 300, 1)
      await program.settle()
      expect(places()).toHaveLength(reactive ? 2 : 1)
    }
  })
})

describe('a dialog of a window that is put away', () => {
  it('is listed, takes no key while unseen, and comes back with its parent', async () => {
    const rows: string[][] = []
    const { server } = start({ shell: { minimized: list => { rows.push(list.map(w => w.title)) }, title: () => {} } })
    const program = new Program(server)
    const scene = await window(program)
    const keyboard = program.request(scene.seat, 'get_keyboard', { new: core.wlKeyboard })
    program.request(scene.toplevel, 'set_title', 'main')
    program.request(scene.toplevel, 'set_minimized')
    await program.settle()
    const surface = program.request(scene.compositor, 'create_surface', { new: core.wlSurface })
    const xdg = program.request(scene.wm, 'get_xdg_surface', { new: shell.xdgSurface }, surface)
    const dialog = program.request(xdg, 'get_toplevel', { new: shell.xdgToplevel })
    program.request(dialog, 'set_title', 'done')
    program.request(dialog, 'set_parent', scene.toplevel)
    program.request(surface, 'commit')
    await program.settle()
    program.request(xdg, 'ack_configure', program.of('configure').filter(e => e.id === xdg).at(-1)?.args[0] as number)
    program.request(surface, 'attach', scene.buffer, 0, 0)
    program.request(surface, 'commit')
    await program.settle()
    expect(program.of('enter').filter(e => e.id === keyboard).map(e => e.args[1])).not.toContain(surface)
    expect(rows.at(-1)).toEqual(['main', '[new] done'])
    server.restore(server.windows.all.at(-1)?.id as number)
    await program.settle()
    expect(rows.at(-1)).toEqual([])
    expect(program.of('enter').filter(e => e.id === keyboard).at(-1)?.args[1]).toBe(surface)
  })
})

describe('the tab\'s title', () => {
  it('goes back to the page\'s own when the last window is closed', async () => {
    const titles: string[] = []
    const { server } = start({ shell: { title: text => { titles.push(text) } } })
    const program = new Program(server)
    const scene = await window(program)
    program.request(scene.toplevel, 'set_title', 'main')
    await program.settle()
    program.request(scene.toplevel, 'destroy')
    await program.settle()
    expect(titles).toEqual(['main', ''])
  })
})

describe('the frame', () => {
  it('closes on the left button alone', async () => {
    const { server, renderer } = start()
    server.resize(400, 300, 1)
    const program = new Program(server)
    await window(program)
    const second = await window(program, ['zxdg_decoration_manager_v1'])
    const decoration = program.request(second.globals.zxdg_decoration_manager_v1 as number, 'get_toplevel_decoration', { new: shell.zxdgToplevelDecorationV1 }, second.toplevel)
    program.request(decoration, 'set_mode', 2)
    program.request(second.surface, 'commit')
    await program.settle()
    const at = renderer.list.at(-1)
    for (const button of [1, 2, 0]) {
      for (const kind of ['down', 'up'] as const) server.input({ type: 'pointer', kind, x: (at?.x ?? 0) + 50, y: (at?.y ?? 0) - 10, button, time: 1 })
      await program.settle()
      expect(program.of('close'), `button ${button}`).toHaveLength(button === 0 ? 1 : 0)
    }
  })
})

describe('a popup under one that was dismissed', () => {
  it('is dismissed at once and never shown', async () => {
    const { server, renderer } = start()
    const program = new Program(server)
    const scene = await window(program)
    program.request(scene.seat, 'get_keyboard', { new: core.wlKeyboard })
    await program.settle()
    const first = await popupUnder(program, scene, true)
    server.seat.popups.dismissAll()
    const positioner = program.request(scene.wm, 'create_positioner', { new: shell.xdgPositioner })
    program.request(positioner, 'set_size', 20, 20)
    program.request(positioner, 'set_anchor_rect', 0, 0, 1, 1)
    const surface = program.request(scene.compositor, 'create_surface', { new: core.wlSurface })
    const xdg = program.request(scene.wm, 'get_xdg_surface', { new: shell.xdgSurface }, surface)
    const popup = program.request(xdg, 'get_popup', { new: shell.xdgPopup }, first.xdg, positioner)
    program.request(surface, 'commit')
    await program.settle()
    program.request(xdg, 'ack_configure', program.of('configure').filter(e => e.id === xdg).at(-1)?.args[0] as number)
    program.request(surface, 'attach', scene.buffer, 0, 0)
    program.request(surface, 'commit')
    await program.settle()
    expect(program.of('popup_done').map(e => e.id)).toEqual([first.popup, popup])
    expect(renderer.list.filter(w => w.role === 'popup')).toEqual([])
  })
})

describe('an idle inhibitor', () => {
  it('keeps the screen on while any stands, and lets go when its program goes', async () => {
    const asked: boolean[] = []
    const { server } = start({ shell: { wakeLock: on => { asked.push(on) } } })
    const program = new Program(server)
    const scene = await window(program, ['zwp_idle_inhibit_manager_v1'])
    const manager = scene.globals.zwp_idle_inhibit_manager_v1 as number
    const one = program.request(manager, 'create_inhibitor', { new: surfaces.zwpIdleInhibitorV1 }, scene.surface)
    program.request(manager, 'create_inhibitor', { new: surfaces.zwpIdleInhibitorV1 }, scene.surface)
    await program.settle()
    program.request(one, 'destroy')
    await program.settle()
    expect(asked).toEqual([true])
    server.ended(1)
    await program.settle()
    expect(asked).toEqual([true, false])
  })
})

describe('a full screen window that is put away', () => {
  it('takes the browser out of full screen, and back in when it returns', async () => {
    const asked: boolean[] = []
    const { server } = start({ shell: { fullscreen: on => { asked.push(on) }, minimized: () => {} } })
    const program = new Program(server)
    const scene = await window(program)
    program.request(scene.toplevel, 'set_fullscreen', null)
    program.request(scene.toplevel, 'set_minimized')
    await program.settle()
    expect(asked).toEqual([true, false])
    // What the page says when the browser has left.
    server.fullscreen(false)
    server.restore(server.windows.all[0]?.id as number)
    await program.settle()
    expect(asked).toEqual([true, false, true])
    expect(program.of('configure').filter(e => e.id === scene.toplevel).at(-1)?.args[2]).toContain(2)
  })
})

describe('a page with an X11 and a Wayland window', () => {
  it('lets the one that was first fill the canvas, and floats the other over it', async () => {
    const { server, renderer } = start()
    server.resize(400, 300, 1)
    const covered = (): boolean | undefined => server.xwayland.shell(1, () => ({}) as never).covered?.()
    expect(covered()).toBe(false)
    const program = new Program(server)
    await window(program)
    expect(covered()).toBe(true)
    // The first window as an X server's: the next Wayland window leaves it in sight.
    Object.assign(server.windows.toplevels[0] as object, { foreign: { activate: () => {}, configure: () => {} }, maximized: true })
    server.primary = undefined
    await window(program)
    expect(renderer.list.at(-1)).toMatchObject({ maximized: false })
    expect(server.primary).toBeUndefined()
  })
})

describe('an X window that is put away before its first picture', () => {
  it('stands in the row, and the person brings it back', async () => {
    let row: readonly { id: number, title: string }[] = []
    const { server } = start({ shell: { minimized: windows => { row = windows } } })
    const back: number[] = []
    const x = server.xwayland.shell(1, () => ({ restore: (id: number) => { back.push(id) } }) as never)
    x.iconify(5, 'mail', 'app')
    await Promise.resolve()
    expect(row.map(entry => entry.title)).toEqual(['mail'])
    x.retitle(5, 'news', 'app')
    await Promise.resolve()
    expect(row.map(entry => entry.title)).toEqual(['news'])
    server.restore(row[0]?.id ?? 0)
    await Promise.resolve()
    expect(back).toEqual([5])
    expect(row).toEqual([])
  })

  it('leaves the row when its program withdraws it', async () => {
    let row: readonly { id: number, title: string }[] = []
    const { server } = start({ shell: { minimized: windows => { row = windows } } })
    const x = server.xwayland.shell(1, () => ({}) as never)
    x.iconify(5, 'mail', 'app')
    await Promise.resolve()
    x.hide(5)
    await Promise.resolve()
    expect(row).toEqual([])
  })
})

describe('a dialog that waited because its window was put away', () => {
  it('is no news once the window is brought back', async () => {
    const { server } = start()
    const program = new Program(server)
    const scene = await window(program)
    const main = server.windows.all[0] as NonNullable<typeof server.windows.all[0]>
    server.minimize(main)
    await window(program)
    const dialog = server.windows.all.at(-1) as typeof main
    server.windows.adopt(dialog, main)
    dialog.waiting = true
    server.restore(main.id)
    expect(dialog.waiting).toBe(false)
    expect(scene.surface).toBeGreaterThan(0)
  })
})
