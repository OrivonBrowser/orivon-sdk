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

  get geometry (): { x: number, y: number, width: number, height: number } {
    return this.set ?? { x: 0, y: 0, ...this.surface.size }
  }
}

const marked = (w: Window): string => w.waiting ? `[new] ${w.title || w.appId || 'Window'}` : w.title

export class Windows {
  /** Bottom to top: toplevels and popups. The cursor and the drag icon go above them all. */
  private stack: Window[] = []
  cursor: Window | undefined
  drag: Window | undefined
  private next = 1
  private scheduled = false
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
    for (const popup of this.stack.filter(w => w.parent === window && w.role === 'popup')) {
      this.remove(popup)
      this.server.seat.windowGone(popup)
    }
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
    const list: WindowState[] = [...this.stack, this.drag, this.cursor].flatMap(w => w === undefined || w.native || !w.surface.mapped || this.hidden(w)
      ? []
      : [{
          id: w.id, surface: w.surface.id, role: w.role, ...(w.parent === undefined ? {} : { parent: w.parent.id }), x: w.x, y: w.y, geometry: w.geometry,
          title: marked(w), appId: w.appId, decorated: w.decorated && !w.maximized && !w.fullscreen, active: w.active, maximized: w.maximized, fullscreen: w.fullscreen,
        }])
    const away = this.stack.filter(w => w.minimized || w.waiting).map(w => ({ id: w.id, title: marked(w) || w.appId || 'Window' }))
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
    this.server.seat.pointer.refresh()
    const main = this.stack.find(w => w.role === 'toplevel')
    if (main !== undefined) this.server.titled(main.title)
  }
}
