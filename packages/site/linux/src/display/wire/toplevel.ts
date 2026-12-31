// xdg_toplevel: the window policy. The first window fills the canvas, others float, and a dialog is
// centred on its parent.
import { type XdgToplevelRequests, type ZxdgToplevelDecorationV1Requests, xdgToplevelError, xdgToplevelSend, zxdgToplevelDecorationV1Send, zxdgToplevelDecorationV1Error } from './gen/shell.js'
import { type Resource, dataOf } from './object.js'
import { TITLE_HEIGHT, type Window } from './windows.js'
import type { XdgSurface } from './xdg.js'

const STATE = { maximized: 1, fullscreen: 2, resizing: 3, activated: 4, suspended: 9 }
const SERVER_SIDE = 2

/** A window with a frame of the display's: an xdg toplevel, or an X window of the window manager. */
export type Framed = Pick<Toplevel, 'window' | 'resizing' | 'resizeTo' | 'endResize' | 'maximized' | 'fullscreen' | 'filling' | 'activate' | 'clamp' | 'configure' | 'setState' | 'close'> & {
  /** Set where the frame's owner brings a window back itself; true when it does. */
  restore?: () => boolean
  moved?: () => void
  /** Of a window whose drags are not Wayland's (an X one): what was dropped from outside the page goes this way. */
  drop?: (offers: ReadonlyMap<string, string>, x: number, y: number) => void
}

export class Toplevel {
  private title = ''
  private appId = ''
  parent: Toplevel | undefined
  private min = { width: 0, height: 0 }
  private max = { width: 0, height: 0 }
  maximized = false
  fullscreen = false
  active = false
  /** Nothing of it is seen. */
  suspended = false
  private decoration: Resource | undefined
  private serverSide = false
  /** Set while the user drags an edge: the size asked for and the edges that move. */
  resizing: { width: number, height: number, left: boolean, top: boolean } | undefined
  /** The last configure's serial while it is not acknowledged, and whether a newer size waits for that. */
  private sent: number | undefined
  private held = false
  /** The size the last configure named. */
  private told = { width: 0, height: 0 }
  /** After the button is up: the edges that move until the last size is drawn, and its serial while not acknowledged. */
  private settling: { left: boolean, top: boolean, serial: number | undefined } | undefined
  /** The size before it was maximized or full screen. */
  private floating: { width: number, height: number, x: number, y: number } | undefined

  readonly xdg: XdgSurface
  readonly resource: Resource
  constructor (xdg: XdgSurface, resource: Resource) {
    this.xdg = xdg
    this.resource = resource
    xdg.surface.toplevel = this
    this.serverSide = xdg.surface.serverDecorated
    const windows = xdg.server.windows
    resource.implement<XdgToplevelRequests>({
      destroy: () => {},
      setParent: parent => {
        const other = parent === null ? undefined : dataOf(parent, Toplevel)
        for (let p = other; p !== undefined; p = p.parent) if (p === this) throw resource.error(xdgToplevelError.invalidParent, 'a window cannot be its own parent')
        if (this.window !== undefined && !windows.adopt(this.window, other?.window)) throw resource.error(xdgToplevelError.invalidParent, 'a window cannot be its own parent')
        this.parent = other
        windows.changed()
      },
      setTitle: title => { this.title = title; if (this.window !== undefined) { this.window.title = title; windows.changed() } },
      setAppId: appId => { this.appId = appId; if (this.window !== undefined) { this.window.appId = appId; windows.changed() } },
      showWindowMenu: () => {},
      move: (_seat, serial) => { if (this.window !== undefined) xdg.server.seat.startMove(this, serial) },
      resize: (_seat, serial, edges) => {
        if (edges > 10 || (edges & 3) === 3 || (edges & 12) === 12) throw resource.error(xdgToplevelError.invalidResizeEdge, `edges ${edges}`)
        if (this.window !== undefined) xdg.server.seat.startResize(this, serial, edges)
      },
      setMaxSize: (width, height) => {
        if (width < 0 || height < 0) throw resource.error(xdgToplevelError.invalidSize, 'a negative size')
        this.max = { width, height }
      },
      setMinSize: (width, height) => {
        if (width < 0 || height < 0) throw resource.error(xdgToplevelError.invalidSize, 'a negative size')
        this.min = { width, height }
      },
      setMaximized: () => { this.setState(true, this.fullscreen) },
      // Before its first picture the window that fills the canvas has nothing to undo: a program says so of the state it
      // starts in (gtk_window_unmaximize), and would be a small window in an empty tab.
      unsetMaximized: () => { this.setState(this.window === undefined && xdg.server.primary === this, this.fullscreen) },
      setFullscreen: () => { this.setState(this.maximized, true) },
      unsetFullscreen: () => { this.setState(this.maximized, false) },
      setMinimized: () => { if (this.window !== undefined) xdg.server.minimize(this.window) },
    }, this)
    resource.onDestroy(() => {
      this.decoration?.destroy()
      xdg.surface.toplevel = undefined
      this.leave()
      xdg.childGone()
    })
  }

  get window (): Window | undefined { return this.xdg.window }

  get filling (): boolean { return this.maximized || this.fullscreen }

  /** Maximized with a frame of the display's, and not the first window: the frame stays, or nothing could undo it. */
  get barred (): boolean { return this.serverSide && this.maximized && !this.fullscreen && this.xdg.server.primary !== this }

  /** How much of the canvas the frame takes above a window that fills the rest. */
  private get above (): number { return this.barred ? TITLE_HEIGHT : 0 }

  setState (maximized: boolean, fullscreen: boolean): void {
    const window = this.window
    const wasFilling = this.filling
    const unseen = window !== undefined && this.xdg.server.windows.hidden(window)
    if (fullscreen !== this.fullscreen && !(fullscreen && unseen)) this.xdg.server.shell.fullscreen?.(fullscreen)
    this.maximized = maximized
    this.fullscreen = fullscreen
    if (window !== undefined) {
      if (!wasFilling && this.filling) this.floating = { ...window.geometry, x: window.x, y: window.y }
      window.maximized = maximized
      window.fullscreen = fullscreen
      if (this.filling) this.xdg.server.windows.move(window, 0, this.above)
      // One that filled the canvas from the start has no place to go back to: its title bar must fit above it.
      else if (wasFilling) this.xdg.server.windows.move(window, this.floating?.x ?? 40, this.floating?.y ?? 40)
      this.xdg.server.windows.changed()
    }
    if (this.xdg.configured) this.configure()
  }

  private size (): { width: number, height: number } {
    const canvas = this.xdg.server.output
    if (this.filling) return { width: canvas.width, height: canvas.height - this.above }
    if (this.resizing !== undefined) return this.resizing
    if (this.floating !== undefined) return this.floating
    return { width: 0, height: 0 }
  }

  firstConfigure (): void {
    const server = this.xdg.server
    const fixed = this.max.width > 0 && this.max.width === this.min.width && this.max.height === this.min.height
    // An X window that fills the canvas stays in sight: a Wayland window opened over it floats.
    const covered = server.windows.toplevels.some(w => w.foreign !== undefined && w.maximized && !server.windows.hidden(w))
    if (server.primary === undefined && this.parent === undefined && !fixed && !covered) {
      server.primary = this
      this.maximized = true
    }
    // It is told it is in use before it draws its first picture, or that one is drawn greyed and drawn again.
    this.active = server.seat.wouldTake(this.xdg.surface, this.parent?.window)
    if (this.resource.version >= 5) {
      // Maximize, fullscreen and minimize; there is no window menu.
      xdgToplevelSend.wmCapabilities(this.resource, new Uint8Array(Uint32Array.of(2, 3, 4).buffer))
    }
    this.configure()
  }

  /** A new size from the edge being dragged: told now, or once the last one told is acknowledged. */
  resizeTo (size: NonNullable<Toplevel['resizing']>): void {
    this.resizing = size
    this.settling = undefined
    if (this.sent === undefined) this.configure()
    else this.held = true
  }

  endResize (): void {
    const last = this.resizing
    if (last === undefined) return
    this.resizing = undefined
    this.configure(this.filling ? this.size() : last)
    this.settling = { left: last.left, top: last.top, serial: this.sent }
  }

  acknowledged (serial: number): void {
    if (this.settling?.serial !== undefined && serial >= this.settling.serial) this.settling.serial = undefined
    if (this.sent === undefined || serial < this.sent) return
    this.sent = undefined
    if (!this.held) return
    this.held = false
    this.configure()
  }

  configure (size: { width: number, height: number } = this.size()): void {
    const canvas = this.xdg.server.output
    this.held = false
    const states = [
      ...(this.maximized ? [STATE.maximized] : []), ...(this.fullscreen ? [STATE.fullscreen] : []),
      ...(this.resizing === undefined ? [] : [STATE.resizing]), ...(this.active ? [STATE.activated] : []),
      ...(this.suspended && this.resource.version >= 6 ? [STATE.suspended] : []),
    ]
    if (this.resource.version >= 4) xdgToplevelSend.configureBounds(this.resource, canvas.width, canvas.height - (this.filling ? this.above : TITLE_HEIGHT))
    xdgToplevelSend.configure(this.resource, size.width, size.height, new Uint8Array(Uint32Array.from(states).buffer))
    if (this.decoration !== undefined) zxdgToplevelDecorationV1Send.configure(this.decoration, this.serverSide ? SERVER_SIDE : 1)
    this.sent = this.xdg.configure()
    this.told = { width: size.width, height: size.height }
  }

  /** Server side decoration was asked for, by either protocol. */
  decorate (serverSide: boolean): void {
    this.serverSide = serverSide
    if (this.window !== undefined) { this.window.decorated = serverSide; this.xdg.server.windows.changed() }
  }

  decorationObject (resource: Resource): void {
    this.decoration = resource
    const set = (mode: number): void => {
      if (mode !== 1 && mode !== SERVER_SIDE) throw resource.error(zxdgToplevelDecorationV1Error.invalidMode, `mode ${mode}`)
      this.decorate(mode === SERVER_SIDE)
      if (this.xdg.configured) this.configure()
    }
    resource.implement<ZxdgToplevelDecorationV1Requests>({
      destroy: () => { this.decoration = undefined; this.decorate(false) },
      setMode: set,
      unsetMode: () => { set(SERVER_SIDE) },
    })
  }

  map (): Window {
    const windows = this.xdg.server.windows
    const window = windows.create(this.xdg.surface, 'toplevel', this.parent?.window)
    Object.assign(window, { title: this.title, appId: this.appId, decorated: this.serverSide, maximized: this.maximized, fullscreen: this.fullscreen, active: this.active })
    return window
  }

  mapped (window: Window): void {
    // The window that fills the canvas may be drawn after a smaller one its program opened with it, and would cover it whole.
    if (this.xdg.server.primary === this && this.filling) this.xdg.server.windows.lower(window)
    this.place(window)
    const seat = this.xdg.server.seat
    seat.opened(window, this.xdg.server.activation.takeFor(this.xdg.surface))
    if (seat.keyboard.window !== window) this.activate(false)
    this.adoptWaiting(window)
    // The canvas may have changed while the program made its first picture, when it had no window to be told by. And a
    // program may have made that picture before it read its first size, and resize only at the next one (vkcube).
    const now = this.size(), drawn = window.geometry
    const differs = (size: { width: number, height: number }): boolean => size.width !== now.width || size.height !== now.height
    if (this.filling && (differs(this.told) || differs(drawn))) this.configure()
  }

  private place (window: Window): void {
    if (this.filling) { this.center(window); return }
    const canvas = this.xdg.server.output
    const { width, height } = window.geometry
    const over = window.parent ?? undefined
    const count = this.xdg.server.windows.toplevels.length - 1
    const x = over === undefined ? 40 + 30 * (count % 8) : over.x + Math.floor((over.geometry.width - width) / 2)
    const y = over === undefined ? 40 + 30 * (count % 8) : over.y + Math.floor((over.geometry.height - height) / 2)
    const top = window.decorated ? TITLE_HEIGHT : 0
    this.xdg.server.windows.move(window, Math.max(0, Math.min(x, canvas.width - width)), Math.max(top, Math.min(y, canvas.height - height)))
  }

  /** A dialog drawn before the window it is a dialog of goes above it once that is drawn: it would stay under it. */
  private adoptWaiting (window: Window): void {
    const windows = this.xdg.server.windows
    for (const child of windows.toplevels) {
      const top = child.surface.toplevel
      if (top === undefined || top.parent !== this || child.parent !== undefined || !windows.adopt(child, window)) continue
      windows.raise(child)
      top.place(child)
      this.xdg.server.seat.opened(child)
    }
  }

  /** A program that keeps a smaller size than the canvas it was told to fill is shown in the middle. */
  center (window: Window): void {
    const canvas = this.xdg.server.output
    const { width, height } = window.geometry
    const above = this.above
    this.xdg.server.windows.move(window, Math.max(0, Math.floor((canvas.width - width) / 2)), above + Math.max(0, Math.floor((canvas.height - above - height) / 2)))
  }

  updated (window: Window, before: { width: number, height: number }): void {
    if (this.filling) { this.center(window); return }
    const edges = this.resizing ?? this.settling
    if (edges === undefined) return
    if (this.resizing === undefined && this.settling?.serial === undefined) this.settling = undefined
    const after = window.geometry
    this.xdg.server.windows.move(window, edges.left ? window.x + before.width - after.width : window.x, edges.top ? window.y + before.height - after.height : window.y)
  }

  unmapped (_window: Window): void {
    this.leave()
    this.maximized = false
    this.fullscreen = false
    this.floating = undefined
    this.resizing = undefined
    this.settling = undefined
    this.sent = undefined
    this.held = false
  }

  /** It no longer is the window that fills the canvas, nor holds the browser in full screen. */
  leave (): void {
    if (this.fullscreen) this.xdg.server.shell.fullscreen?.(false)
    this.fullscreen = false
    if (this.xdg.server.primary === this) this.xdg.server.primary = undefined
  }

  /** The size a resize may ask for. */
  clamp (width: number, height: number): { width: number, height: number } {
    const fit = (v: number, low: number, high: number): number => Math.max(low || 1, high > 0 ? Math.min(v, high) : v)
    return { width: fit(width, this.min.width, this.max.width), height: fit(height, this.min.height, this.max.height) }
  }

  close (): void { xdgToplevelSend.close(this.resource) }

  suspend (on: boolean): void {
    if (this.suspended === on) return
    this.suspended = on
    if (this.resource.version >= 6 && this.xdg.configured) this.configure()
  }

  activate (on: boolean): void {
    if (this.window !== undefined) this.window.active = on
    if (this.active === on) return
    this.active = on
    if (this.xdg.configured) this.configure()
  }
}
