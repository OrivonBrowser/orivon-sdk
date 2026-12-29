// The X window managers beside the Wayland server: what one X program may do to the display and to other programs.
import { describe, expect, it } from 'vitest'
import type { ClipboardLink } from '../../src/seams.js'
import * as core from '../../src/display/wire/gen/core.js'
import * as shell from '../../src/display/wire/gen/shell.js'
import { whileInFront, xwmServices } from '../../src/display/xwm/serve.js'
import type { XwmPort } from '../../src/display/xwm/port.js'
import type { XWindowState, XwmControls } from '../../src/display/xwm/shell.js'
import { Program, start } from '../wire/program.js'
import { window } from '../wire/scene.js'

const controls = (over: Partial<XwmControls> = {}): XwmControls => ({ focus: () => {}, close: () => {}, move: () => {}, resize: () => {}, maximize: () => {}, fullscreen: () => {}, restore: () => {}, canvasResized: () => {}, outsideChanged: () => {}, ...over })
const state = (id: number, over: Partial<XWindowState> = {}): XWindowState =>
  ({ id, surface: { serial: BigInt(id) }, role: 'toplevel', parent: undefined, rect: { x: 50, y: 60, width: 64, height: 64 }, title: `x${id}`, appId: '', decorated: true, maximized: false, fullscreen: false, ...over })

/** Xwayland surfaces with these serials, with content. */
async function surfaces (program: Program, serials: readonly number[]): Promise<number[]> {
  const made: number[] = []
  const scene = await window(program, ['xwayland_shell_v1'])
  for (const serial of serials) {
    const surface = program.request(scene.compositor, 'create_surface', { new: core.wlSurface })
    const x = program.request(scene.globals.xwayland_shell_v1 as number, 'get_xwayland_surface', { new: shell.xwaylandSurfaceV1 }, surface)
    program.request(x, 'set_serial', serial, 0)
    program.request(surface, 'attach', scene.buffer, 0, 0)
    program.request(surface, 'commit')
    made.push(surface)
  }
  await program.settle()
  return made
}

describe('a window manager whose X server has not answered yet', () => {
  it('disturbs neither a copy of another program nor a resize', async () => {
    const page: ClipboardLink = { offered: () => {}, outside: undefined }
    const services = xwmServices(page, () => server, () => {})
    const { server } = start({ clipboard: services.clipboard })
    const port: XwmPort = { onmessage: null, postMessage: () => {} }
    services.connect(port, 1)
    port.onmessage?.({ data: { type: 'open', connection: 1, pid: 1 } } as MessageEvent)

    const program = new Program(server, 2)
    const scene = await window(program, ['wl_data_device_manager'])
    const manager = scene.globals.wl_data_device_manager as number
    const source = program.request(manager, 'create_data_source', { new: core.wlDataSource })
    program.request(source, 'offer', 'text/plain')
    program.request(program.request(manager, 'get_data_device', { new: core.wlDataDevice }, scene.seat), 'set_selection', source, 0)
    await program.settle()
    expect(program.of('error')).toEqual([])
    expect(() => { services.canvasResized() }).not.toThrow()
  })
})

describe('an X program that copies', () => {
  it('sets the clipboard only while the person is working in it', async () => {
    const offers: string[][] = []
    const { server } = start()
    const link = whileInFront({ offered: types => { offers.push(types) }, outside: undefined }, () => server, 3)
    const copy = (): void => { link.offered(['text/plain'], async () => new Uint8Array(0)) }
    await window(new Program(server, 3))
    await window(new Program(server, 4))
    // The person goes to it.
    server.restore(server.windows.all.at(-1)?.id as number)
    copy()
    expect(offers).toEqual([])
    await window(new Program(server, 3))
    server.restore(server.windows.all.at(-1)?.id as number)
    copy()
    expect(offers).toEqual([['text/plain']])
  })
})

describe('X windows', () => {
  it('that name each other as their parent leave the display working', async () => {
    const { server, renderer } = start()
    const program = new Program(server, 3)
    await surfaces(program, [1, 2])
    const x = server.xwayland.shell(3, () => controls())
    x.show(state(1))
    x.show(state(2, { parent: 1 }))
    x.show(state(1, { parent: 2 }))
    expect(() => { server.windows.publish() }).not.toThrow()
    expect(renderer.list.map(w => w.title)).toEqual(expect.arrayContaining(['x1', 'x2']))
  })

  it('of another program open without taking the keyboard', async () => {
    const { server, renderer } = start()
    await window(new Program(server, 9))
    await surfaces(new Program(server, 3), [1])
    const focused: number[] = []
    const x = server.xwayland.shell(3, () => controls({ focus: id => { focused.push(id as number) } }))
    x.activate(1)
    x.show(state(1))
    server.windows.publish()
    expect(renderer.list.find(w => w.title.endsWith('x1'))?.active).toBe(false)
    expect(focused).toEqual([])
  })

  it('are forgotten with their program', async () => {
    const { server } = start()
    await surfaces(new Program(server, 3), [1])
    server.xwayland.shell(3, () => controls()).show(state(1))
    server.ended(3)
    expect((Reflect.get(server.xwayland, 'programs') as Map<number, unknown>).size).toBe(0)
  })

  it('hear that the person left the full screen', async () => {
    const { server } = start()
    const program = new Program(server, 3)
    await surfaces(program, [1])
    const heard: unknown[] = []
    const x = server.xwayland.shell(3, () => controls({ fullscreen: (id, on) => { heard.push([id, on]) } }))
    x.show(state(1, { fullscreen: true }))
    server.fullscreen(false)
    expect(heard).toEqual([[1, false]])
  })

  it('that their program puts away stay in the row when the surface goes, and are brought back from it', async () => {
    const rows: string[][] = []
    const { server } = start({ shell: { minimized: windows => { rows.push(windows.map(w => w.title)) } } })
    const program = new Program(server, 3)
    const [surface] = await surfaces(program, [1])
    const restored: number[] = []
    const x = server.xwayland.shell(3, () => controls({ restore: id => { restored.push(id) } }))
    x.show(state(1))
    server.windows.publish()
    const window = server.windows.all.find(w => w.title === 'x1')
    x.iconify(1, 'x1', '')
    program.request(surface as number, 'destroy')
    await program.settle()
    server.windows.publish()
    expect(rows.at(-1)).toEqual(['x1'])
    server.restore(window?.id as number)
    expect(restored).toEqual([1])
    x.hide(1)
    server.windows.publish()
    expect(rows.at(-1)).toEqual([])
  })

  it('that the person brings back take the keyboard, though another program has it', async () => {
    const { server, renderer } = start()
    const program = new Program(server, 3)
    await surfaces(program, [1])
    const x = server.xwayland.shell(3, () => controls())
    x.show(state(1))
    server.windows.publish()
    const window_ = server.windows.all.find(w => w.title === 'x1')
    x.iconify(1, 'x1', '')
    await window(new Program(server, 9))
    server.restore(window_?.id as number)
    x.activate(1)
    x.show(state(1))
    server.windows.publish()
    expect(renderer.list.find(w => w.title === 'x1')?.active).toBe(true)
  })

  it('hear where a smaller canvas put them', async () => {
    const { server } = start()
    const program = new Program(server, 3)
    await surfaces(program, [1])
    const moves: number[][] = []
    const x = server.xwayland.shell(3, () => controls({ move: (id, left, top) => { moves.push([id, left, top]) } }))
    x.show(state(1, { rect: { x: 700, y: 500, width: 64, height: 64 } }))
    server.resize(400, 300, 1)
    expect(moves).toEqual([[1, 360, 260]])
  })
})
