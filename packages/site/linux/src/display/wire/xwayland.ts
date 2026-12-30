// Rootless Xwayland: each of its surfaces is a window, placed and named by the X window manager (../xwm), which hears of it on
// the X side. A surface shows only when both sides have spoken.
import type { XWindowState, XwmControls, XwmShell } from '../xwm/shell.js'
import { type SurfaceHandle, XSurfaces } from '../xwm/surfaces.js'
import { type XwaylandShellV1Requests, type XwaylandSurfaceV1Requests, xwaylandShellV1Error } from './gen/shell.js'
import { type Resource, dataOf } from './object.js'
import type { Server } from './server.js'
import { Surface } from './surface.js'
import type { Framed } from './toplevel.js'
import type { Window } from './windows.js'

class XSurface implements SurfaceHandle, Framed {
  window: Window | undefined
  state: XWindowState | undefined
  controls: XwmControls | undefined
  resizing: Framed['resizing']
  private active = false

  private readonly all: XwaylandWindows
  readonly surface: Surface
  constructor (all: XwaylandWindows, surface: Surface) {
    this.all = all
    this.surface = surface
  }

  get maximized (): boolean { return this.state?.maximized ?? false }
  get fullscreen (): boolean { return this.state?.fullscreen ?? false }
  get filling (): boolean { return this.maximized || this.fullscreen }

  update (state: XWindowState | undefined, controls: XwmControls): void {
    this.state = state
    this.controls = controls
    this.sync()
  }

  sync (): void {
    const server = this.all.server
    const state = this.state
    if (state === undefined || this.surface.buffer === null) { this.remove(); return }
    const fresh = this.window === undefined
    const window = this.window ?? server.windows.create(this.surface, state.role)
    this.window = window
    window.foreign = this
    const parent = state.parent === undefined ? undefined : this.all.byId((state as State).program, state.parent)?.window
    // An X program may name any window as another's parent, in a ring too.
    if (!server.windows.adopt(window, parent)) window.parent = undefined
    Object.assign(window, { title: state.title, appId: state.appId, decorated: state.decorated, maximized: state.maximized, fullscreen: state.fullscreen })
    server.windows.move(window, state.rect.x, state.rect.y)
    if (fresh) {
      this.all.forgetAway(`${(state as State).program}:${state.id}`)
      server.windows.add(window)
      this.surface.shown()
      if (this.all.wanted === this) this.all.activate((state as State).program, state.id)
    }
    server.windows.changed()
  }

  remove (): void {
    const window = this.window
    if (window === undefined) return
    this.window = undefined
    this.active = false
    this.all.server.windows.remove(window)
    this.all.server.seat.windowGone(window)
  }

  activate (on: boolean): void {
    if (on && !this.active && this.state !== undefined) this.controls?.focus(this.state.id)
    this.active = on
    if (this.window !== undefined) this.window.active = on
  }

  clamp (width: number, height: number): { width: number, height: number } { return { width: Math.max(1, width), height: Math.max(1, height) } }
  resizeTo (size: NonNullable<Framed['resizing']>): void { this.resizing = size; this.configure() }
  endResize (): void { this.resizing = undefined }
  configure (): void { if (this.resizing !== undefined && this.state !== undefined) this.controls?.resize(this.state.id, this.resizing.width, this.resizing.height) }
  setState (maximized: boolean, fullscreen: boolean): void {
    if (this.state === undefined) return
    if (fullscreen !== this.fullscreen) this.controls?.fullscreen(this.state.id, fullscreen)
    if (maximized !== this.maximized) this.controls?.maximize(this.state.id, maximized)
  }

  close (): void { if (this.state !== undefined) this.controls?.close(this.state.id) }
  drop (offers: ReadonlyMap<string, string>, x: number, y: number): void { if (this.state !== undefined) this.controls?.drop?.(this.state.id, offers, { x: Math.round(x), y: Math.round(y) }) }
  moved (): void { if (this.window !== undefined && this.state !== undefined) this.controls?.move(this.state.id, this.window.x, this.window.y) }
}

type State = XWindowState & { program: number }

/** A window its X program put away. Its surface is gone, and it stays in the row of titles until it is brought back. */
const putAway = (window: Window, controls: XwmControls, id: number, asked: () => void): Framed => ({
  window, resizing: undefined, maximized: false, fullscreen: false, filling: false,
  activate: () => {}, resizeTo: () => {}, endResize: () => {}, configure: () => {}, setState: () => {},
  clamp: (width, height) => ({ width, height }),
  close: () => { controls.close(id) },
  restore: () => { asked(); controls.restore(id); return true },
})

export class XwaylandWindows {
  private readonly programs = new Map<number, XSurfaces>()
  private readonly surfaces = new Set<XSurface>()
  wanted: XSurface | undefined
  private readonly away = new Map<string, Window>()
  /** Windows the person brought back: they take the keyboard when they are shown, whoever has it. */
  private readonly asked = new Set<string>()

  readonly server: Server
  constructor (server: Server) {
    this.server = server
  }

  private of (program: number): XSurfaces {
    let found = this.programs.get(program)
    if (found === undefined) this.programs.set(program, found = new XSurfaces())
    return found
  }

  /** The program ended: its X server's window manager goes with it. */
  ended (program: number): void {
    for (const name of [...this.away.keys(), ...this.bare.keys()]) if (name.startsWith(`${program}:`)) this.forgetAway(name)
    this.programs.delete(program)
  }

  forgetAway (name: string): void {
    if (this.bare.delete(name)) this.server.windows.changed()
    const window = this.away.get(name)
    if (window === undefined) return
    this.away.delete(name)
    this.server.windows.remove(window)
  }

  /** Windows put away before their first picture, by name. */
  private readonly bare = new Map<string, { row: number, title: string, appId: string, restore: () => void }>()

  get rows (): { id: number, title: string }[] { return [...this.bare.values()].map(b => ({ id: b.row, title: b.title || b.appId || 'Window' })) }

  /** The person chose a row that has no window behind it. */
  restoreBare (row: number): boolean {
    for (const [name, b] of this.bare) {
      if (b.row !== row) continue
      this.bare.delete(name)
      this.asked.add(name)
      this.server.windows.changed()
      b.restore()
      return true
    }
    return false
  }

  private iconify (program: number, id: number): boolean {
    const found = this.byId(program, id)
    const window = found?.window
    if (found === undefined || window === undefined || found.controls === undefined) return false
    this.forgetAway(`${program}:${id}`)
    this.away.set(`${program}:${id}`, window)
    window.foreign = putAway(window, found.controls, id, () => { this.asked.add(`${program}:${id}`) })
    // The surface gives the window up: what it commits before it goes shows nothing.
    found.window = undefined
    found.state = undefined
    this.server.minimize(window)
    this.server.seat.windowGone(window)
    return true
  }

  byId (program: number, id: number): XSurface | undefined { return [...this.surfaces].find(s => (s.state as State | undefined)?.program === program && s.state?.id === id) }

  activate (program: number, id: number): void {
    const found = this.byId(program, id)
    if (found?.window === undefined) { this.wanted = found; return }
    this.wanted = undefined
    this.server.windows.raise(found.window)
    if (this.asked.delete(`${program}:${id}`)) this.server.seat.focus(found.window)
    else this.server.seat.opened(found.window)
  }

  /** The window manager's view of the display, for the Xwayland of one program. */
  shell (program: number, controls: () => XwmControls): XwmShell {
    const surfaces = this.of(program)
    const joined = surfaces.shell()
    let pending: number | undefined
    return {
      canvas: () => ({ width: this.server.output.width, height: this.server.output.height }),
      covered: () => this.server.primary !== undefined,
      show: window => {
        surfaces.controls = controls()
        joined.show({ ...window, program } as State)
        if (pending === window.id && this.byId(program, window.id)?.window !== undefined) { pending = undefined; this.activate(program, window.id) }
      },
      hide: id => { joined.hide(id); this.forgetAway(`${program}:${id}`) },
      iconify: (id, title, appId) => {
        if (this.iconify(program, id)) return
        // No picture of it yet, so no window here: the row is made from what the manager knows.
        joined.hide(id)
        this.bare.set(`${program}:${id}`, { row: this.server.windows.ticket(), title, appId, restore: () => { controls().restore(id) } })
        this.server.windows.changed()
      },
      retitle: (id, title, appId) => {
        const window = this.away.get(`${program}:${id}`) ?? this.bare.get(`${program}:${id}`)
        if (window === undefined) return
        Object.assign(window, { title, appId })
        this.server.windows.changed()
      },
      raise: id => {
        const window = this.byId(program, id)?.window
        if (window !== undefined) this.server.windows.raise(window)
      },
      activate: id => { pending = this.byId(program, id)?.window === undefined ? id : undefined; if (pending === undefined) this.activate(program, id) },
      fullscreen: on => { this.server.shell.fullscreen?.(on) },
      grab: (id, edges) => {
        const found = this.byId(program, id)
        if (found !== undefined) this.server.seat.pointer.dragFor(found, edges)
      },
      report: text => { this.server.report(text) },
      clipboard: this.server.clipboard,
    }
  }

  bind (program: () => number, resource: Resource): void {
    resource.implement<XwaylandShellV1Requests>({
      destroy: () => {},
      getXwaylandSurface: (id, target) => {
        const surface = dataOf(target, Surface)
        const x = new XSurface(this, surface)
        surface.setRole('xwayland_surface', { name: 'xwayland_surface', committed: () => { x.sync() } }, () => resource.error(xwaylandShellV1Error.role, 'the surface has another role'))
        // Held only once the role is its own: a refused request would leave it, and the program's memory, for good.
        this.surfaces.add(x)
        let forget: (() => void) | undefined
        id.implement<XwaylandSurfaceV1Requests>({
          setSerial: (low, high) => {
            forget?.()
            forget = this.of(program()).add({ serial: (BigInt(high >>> 0) << 32n) | BigInt(low >>> 0) }, x)
          },
          destroy: () => {},
        })
        surface.onDestroy(() => { forget?.(); x.remove(); this.surfaces.delete(x) })
      },
    })
  }
}
