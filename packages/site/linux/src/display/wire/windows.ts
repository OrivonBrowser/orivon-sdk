// The windows on the canvas: their order, their places and which of them the keyboard belongs to.
import type { WindowState } from '../../seams.js'
import type { Server } from './server.js'
import type { Surface } from './surface.js'
import type { Framed } from './toplevel.js'

export const TITLE_HEIGHT = 30

export class Window {
  x = 0
  y = 0
  title = ''
  appId = ''
  decorated = false
  active = false
  maximized = false
  fullscreen = false
  /** A cursor the browser draws itself: kept for its frame callbacks, not given to the renderer. */
  native = false
  /** Put away by its program or the person: in the row of titles, and nothing of it is drawn. */
  minimized = false
  /** It opened while another program had the keyboard: marked, and in the row, until it gets the keyboard. */
  waiting = false
  /** The window geometry the program set; else the whole surface. */
  set: { x: number, y: number, width: number, height: number } | undefined

  /** Set for a window whose frame is not an xdg toplevel's. */
  foreign: Framed | undefined

  readonly id: number
  readonly surface: Surface
  readonly role: WindowState['role']
  parent: Window | undefined
  constructor (id: number, surface: Surface, role: WindowState['role'], parent?: Window) {
    this.id = id
    this.surface = surface
    this.role = role
    this.parent = parent
  }

  /** "The set window geometry clamped to the bounding rectangle of the combined geometry of the surface of the
   *  xdg_surface and the associated subsurfaces" (xdg_surface.set_window_geometry). */
  get geometry (): { x: number, y: number, width: number, height: number } {
    const set = this.set
    if (set === undefined) return { x: 0, y: 0, ...this.surface.size }
    const bounds = extent(this.surface)
    const x = Math.max(set.x, bounds.left), y = Math.max(set.y, bounds.top)
    const width = Math.min(set.x + set.width, bounds.right) - x, height = Math.min(set.y + set.height, bounds.bottom) - y
    // Nothing of it left (a surface without a picture yet): as it was set.
    return width > 0 && height > 0 ? { x, y, width, height } : set
  }
}

interface Extent { left: number, top: number, right: number, bottom: number }

/** The rectangle around a surface and the subsurfaces that are shown, in its own coordinates. */
function extent (surface: Surface, x = 0, y = 0, into: Extent = { left: 0, top: 0, right: 0, bottom: 0 }): Extent {
  into.left = Math.min(into.left, x)
  into.top = Math.min(into.top, y)
  into.right = Math.max(into.right, x + surface.size.width)
  into.bottom = Math.max(into.bottom, y + surface.size.height)
  for (const sub of [...surface.below, ...surface.above]) if (sub.surface.buffer !== null) extent(sub.surface, x + sub.position.x, y + sub.position.y, into)
  return into
}

const marked = (w: Window): string => w.waiting ? `[new] ${w.title || w.appId || 'Window'}` : w.title

export class Windows {
  /** Bottom to top: toplevels and popups. The cursor and the drag icon go above them all. */
  private stack: Window[] = []
  cursor: Window | undefined
  drag: Window | undefined
  private next = 1
  private scheduled = false
  private readonly seen = new Set<number>()
  private sent = ''
  private forced = false
  private row = '[]'

  private readonly server: Server
  constructor (server: Server) {
    this.server = server
  }

  create (surface: Surface, role: WindowState['role'], parent?: Window): Window {
    return new Window(this.next++, surface, role, parent)
  }

  /** A number for a row that has no window, of the same count as theirs. */
  ticket (): number { return this.next++ }

  add (window: Window): void {
    if (window.role === 'cursor') this.cursor = window
    else if (window.role === 'drag') this.drag = window
    else if (!this.stack.includes(window)) this.stack.push(window)
    this.changed()
  }

  remove (window: Window): void {
    if (this.cursor === window) this.cursor = undefined
    if (this.drag === window) this.drag = undefined
    this.stack = this.stack.filter(w => w !== window)
    for (const child of this.stack) if (child.parent === window && child.role === 'toplevel') child.parent = window.parent
    // A popup does not outlive what it hangs from.
    // Its program is told (popup_done), or it would wait for ever for a menu that is no longer on the screen.
    for (const popup of this.stack.filter(w => w.parent === window && w.role === 'popup')) this.server.popupOf(popup)?.dismiss()
    this.server.activation.windowGone(window)
    this.changed()
  }

  get all (): readonly Window[] { return this.stack }

  /** Whether the window, or what it hangs from, is put away. */
  hidden (window: Window): boolean { return window.minimized || (window.parent !== undefined && this.hidden(window.parent)) }

  get toplevels (): Window[] { return this.stack.filter(w => w.role === 'toplevel') }

  /** Hangs `window` under `parent`; false where `parent` hangs under `window`. */
  adopt (window: Window, parent: Window | undefined): boolean {
    for (let p = parent; p !== undefined; p = p.parent) if (p === window) return false
    window.parent = parent
    return true
  }

  /** The window the surface is the root of. */
  windowOf (surface: Surface): Window | undefined {
    let root = surface
    while (root.sub !== undefined) root = root.sub.parent
    return [...this.stack, this.cursor, this.drag].find(w => w?.surface === root)
  }

  /** Where the surface's own origin lies on the canvas. */
  origin (surface: Surface): { x: number, y: number } {
    let x = 0, y = 0, at = surface
    while (at.sub !== undefined) { x += at.sub.position.x; y += at.sub.position.y; at = at.sub.parent }
    const window = this.windowOf(at)
    if (window === undefined) return { x, y }
    return { x: x + window.x - window.geometry.x, y: y + window.y - window.geometry.y }
  }

  /** Puts the window on top, its dialogs and popups above it. */
  raise (window: Window): void {
    const family = (w: Window): boolean => w === window || (w.parent !== undefined && family(w.parent))
    this.stack = [...this.stack.filter(w => !family(w)), ...this.stack.filter(family)]
    this.changed()
  }

  /** Puts the window beneath the smaller ones, but above the last that fills the canvas: under that nothing of it is seen. */
  lower (window: Window): void {
    const others = this.stack.filter(w => w !== window)
    const above = others.findLastIndex(w => w.maximized || w.fullscreen) + 1
    this.stack = [...others.slice(0, above), window, ...others.slice(above)]
    this.changed()
  }

  move (window: Window, x: number, y: number): void {
    const dx = x - window.x, dy = y - window.y
    if (dx === 0 && dy === 0) return
    window.x = x
    window.y = y
    for (const child of this.stack) if (child.parent === window && child.role === 'popup') this.move(child, child.x + dx, child.y + dy)
    this.changed()
  }

  /** Every window that is shown, the cursor and the drag icon among them. */
  get shown (): Window[] { return [...this.stack, this.drag, this.cursor].flatMap(w => w === undefined || !w.surface.mapped || this.hidden(w) ? [] : [w]) }

  /** Sends the list again, which makes the renderer draw a frame. */
  redraw (): void {
    this.forced = true
    this.changed()
  }

  /** Tells the renderer once after everything that changes now. */
  changed (): void {
    if (this.scheduled) return
    this.scheduled = true
    queueMicrotask(() => { this.publish() })
  }

  publish (): void {
    this.scheduled = false
    for (const popup of this.server.popups) popup.reconsider()
    const barred = (w: Window): boolean => w.surface.toplevel?.barred === true
    const list: WindowState[] = [...this.stack, this.drag, this.cursor].flatMap(w => w === undefined || w.native || !w.surface.mapped || this.hidden(w)
      ? []
      : [{
          id: w.id, surface: w.surface.id, role: w.role, ...(w.parent === undefined ? {} : { parent: w.parent.id }), x: w.x, y: w.y, geometry: w.geometry,
          title: marked(w), appId: w.appId, decorated: w.decorated && !w.fullscreen && !(w.maximized && w.y < TITLE_HEIGHT), active: w.active, maximized: w.maximized && !barred(w), fullscreen: w.fullscreen,
        }])
    const away = [...this.stack.filter(w => w.minimized || w.waiting).map(w => ({ id: w.id, title: marked(w) || w.appId || 'Window' })), ...this.server.xwayland.rows]
    const row = JSON.stringify(away)
    if (row !== this.row) {
      this.row = row
      this.server.shell.minimized?.(away)
    }
    const json = JSON.stringify(list)
    if (json === this.sent && !this.forced) return
    this.forced = false
    this.sent = json
    this.server.renderer.windows(list)
    for (const window of this.stack) {
      if (window.role !== 'toplevel' || !window.surface.mapped) continue
      const program = this.server.programOf(window.surface.resource.client)
      if (!this.seen.has(program)) { this.seen.add(program); this.server.shell.shown?.(program) }
    }
    this.server.seat.pointer.refresh()
    const main = this.stack.find(w => w.role === 'toplevel')
    this.server.titled(main?.title ?? '')
  }
}
