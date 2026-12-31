// The Wayland server: its globals, its connections and what the parts of it ask of each other.
import { dragged } from './dropped.js'
import { Reads } from '../../reads.js'
import type { FromHost, InputEvent, Renderer } from '../../seams.js'
import { Client, type Link, interfaces } from './client.js'
import { Cursors } from './cursor.js'
import { Data } from './data.js'
import { Budget, MAX_CONNECTIONS, Pixels } from './limits.js'
import * as core from './gen/core.js'
import * as input from './gen/input.js'
import * as shell from './gen/shell.js'
import * as surfaceTables from './gen/surface.js'
import { globals, type Global } from './globals.js'
import { Output, Fractional } from './output.js'
import { Constraints, Relative } from './pointer-extras.js'
import { Seat } from './seat.js'
import { Activation, Idle } from './shell-extras.js'
import type { Resource } from './object.js'
import type { Popup } from './popup.js'
import type { Surface } from './surface.js'
import type { Framed } from './toplevel.js'
import { PopupHold } from './popup-hold.js'
import { TextInputs } from './text-input.js'
import { TextHold } from './text-hold.js'
import { Unseen } from './unseen.js'
import type { ClipboardLink } from '../../seams.js'
import { XwaylandWindows } from './xwayland.js'
import { Frames, type Options, type Port, type Seeing, type Shell } from './types.js'
import { type Window, Windows } from './windows.js'
import { steady } from '../../steady.js'

/** How long a press may be answered after the page lost the focus: as long as a browser lets a page act on one. */
export const PRESS_AWAY_MS = 5000

export class Server {
  readonly renderer: Renderer & Seeing
  readonly shell: Shell
  readonly frames = new Frames()
  readonly formats: readonly number[]
  readonly report: (text: string) => void
  readonly surfaces = new Map<number, Surface>()
  /** The popups that are shown, to be placed again where they asked for that. */
  readonly popups = new Set<Popup>()
  nextSurface = 1
  private nextSerial = 0
  private readonly presses: { serial: number, client: Client, at: number }[] = []
  private readonly budgets = new Map<number, Budget>()
  private reports = 0
  private readonly said = new Set<string>()
  private readonly clients = new Map<Client, number>()
  private readonly sockets = new Map<Port, { program: number, link: Link }>()
  /** Whether the page is not looked at. */
  hidden = false
  readonly unseen = new Unseen(this)
  /** The toplevel that was first, and fills the canvas. */
  primary: Surface['toplevel']
  readonly globals: readonly Global[]
  readonly windows = new Windows(this)
  readonly xwayland = new XwaylandWindows(this)
  readonly clipboard: ClipboardLink | undefined
  readonly seat: Seat
  readonly hold = new PopupHold(this, event => { this.send(event) })
  readonly textHold = new TextHold(this, event => { this.deliver(event) })
  readonly data: Data
  readonly output = new Output()
  readonly fractional = new Fractional(this.output)
  readonly cursor = new Cursors(this)
  readonly textInput = new TextInputs(this)
  readonly constraints = new Constraints(this)
  readonly relative = new Relative()
  readonly activation = new Activation(this)
  readonly idle = new Idle(this)

  constructor (options: Options) {
    this.renderer = options.renderer
    this.shell = options.shell ?? {}
    this.formats = options.formats ?? [0x34324241, 0x34324258, 0x36314752]
    const report = options.report ?? ((text: string) => { console.warn(`display: ${text}`) })
    // A program that fails again and again does not fill the console.
    this.report = text => { if (this.reports++ < 100) report(text) }
    this.seat = new Seat(this)
    this.clipboard = options.clipboard
    this.data = new Data(this, options.clipboard)
    this.globals = globals(this)
    this.renderer.onFrame = time => { this.frame(time) }
    this.renderer.onSeen = () => { this.unseen.changed() }
  }

  /** Says once what a program asked for and does not get. */
  once (key: string, text: string): void {
    if (this.said.has(key)) return
    this.said.add(key)
    this.report(text)
  }

  serial (): number { return ++this.nextSerial >>> 0 }
  /** A serial of something the person did to a program, which it may answer with a grab or a copy. */
  pressed (serial: number, client: Client): void {
    this.presses.push({ serial, client, at: performance.now() })
    if (this.presses.length > 32) this.presses.shift()
  }

  /** A press counts for as long as the page has the focus. Once the person is elsewhere a program may still finish what it
   *  was just asked, and with an older press it would write over what they copy there. */
  wasPressed (serial: number, client: Client): boolean {
    const since = this.seat.keyboard.pageFocused ? 0 : performance.now() - PRESS_AWAY_MS
    return this.presses.some(p => p.serial === serial && p.client === client && p.at >= since)
  }

  /** The server's end of one program's socket. */
  connect (port: Port, program: number): void {
    const connections = new Map<number, Client>()
    let budget = this.budgets.get(program)
    if (budget === undefined) this.budgets.set(program, budget = new Budget())
    const link: Link = { postMessage: (message, transfer) => { port.postMessage(message, transfer) }, memory: new Map(), budget, pixels: new Pixels(), reads: new Reads((message) => { port.postMessage(message, []) }) }
    this.sockets.set(port, { program, link })
    port.onmessage = ({ data }) => {
      const message = data as FromHost
      if (message.type === 'open') {
        if (link.budget.connections >= MAX_CONNECTIONS) {
          this.report(`a program's connection is refused: it has ${MAX_CONNECTIONS} already`)
          port.postMessage({ type: 'close', connection: message.connection }, [])
          return
        }
        link.budget.connections++
        const client = new Client(message.connection, message.pid, link, this.report)
        client.display.implement(this.displayRequests(client))
        connections.set(message.connection, client)
        this.clients.set(client, program)
        client.onClose(() => { connections.delete(message.connection); this.clients.delete(client); link.budget.connections-- })
      } else if (message.type === 'mapped') {
        const found = link.memory.get(message.file)
        if (found !== undefined) found.views = message.views
      } else if (message.type === 'bytes') {
        link.reads.take(message)
      } else if (message.type === 'resized') {
        const found = link.memory.get(message.file)
        if (found !== undefined) found.size = message.size
      } else connections.get(message.connection)?.receive(message)
    }
  }

  programOf (client: Client): number { return this.clients.get(client) ?? 0 }

  outputBound (resource: Resource): void {
    this.output.bind(resource)
    for (const surface of this.surfaces.values()) {
      if (surface.resource.client === resource.client && this.windows.windowOf(surface) !== undefined) surface.shown()
    }
  }

  /** A program ended: what it left open goes, and with it the views of its memory, which would keep all of it alive. */
  ended (program: number): void {
    for (const [client, of] of [...this.clients]) if (of === program) client.close(false)
    for (const [port, { program: of, link }] of [...this.sockets]) {
      if (of !== program) continue
      link.memory.clear()
      port.onmessage = null
      port.close?.()
      this.sockets.delete(port)
    }
    this.budgets.delete(program)
    this.xwayland.ended(program)
  }

  private displayRequests (client: Client): object {
    const requests: core.WlDisplayRequests = {
      sync: callback => { core.wlCallbackSend.done(callback, this.serial()) },
      getRegistry: (registry: Resource) => {
        registry.implement({
          bind: (name: number, wanted: string, version: number, id: number) => {
            const global = this.globals[name - 1]
            if (global === undefined || global.iface.name !== wanted || version < 1 || version > global.iface.version) {
              throw registry.error(0, `no global ${name} ${wanted} of version ${version}`)
            }
            global.bind(client.create(id, global.iface, version))
          },
        })
        this.globals.forEach((global, at) => { core.wlRegistrySend.global(registry, at + 1, global.iface.name, global.iface.version) })
      },
    }
    return requests
  }

  input (event: InputEvent): void {
    if (event.type === 'focus' && !event.on) { this.hold.flush(); this.textHold.flush() }
    else if (this.hold.keeps(event)) return
    this.send(event)
  }

  private send (event: InputEvent): void {
    if (event.type === 'focus' || !this.textHold.keeps(event)) this.deliver(event)
  }

  private deliver (event: InputEvent): void {
    this.data.outside()
    if (event.type === 'text') this.textInput.text(event)
    else this.seat.input(event)
    if (event.type === 'focus') this.constraints.focus(event.on ? this.seat.pointer.focus?.surface : undefined)
  }

  resize (width: number, height: number, scale: number): void {
    this.output.resize(width, height, scale)
    this.renderer.resize(width, height, scale)
    for (const surface of this.surfaces.values()) if (this.windows.windowOf(surface) !== undefined) surface.shown()
    for (const window of this.windows.toplevels) {
      const toplevel = window.surface.toplevel
      if (toplevel?.filling === true) {
        // It stays where it is until the program draws its new size, unless that is off the canvas altogether: there it
        // would be unseen, get no frame callback, and a program waiting for one would never draw again. One as large as
        // the canvas belongs in its corner, as on Linux, whether or not the program draws again.
        const outside = window.x >= this.output.width || window.y >= this.output.height
        const covers = window.geometry.width >= this.output.width && window.geometry.height >= this.output.height
        if (outside || covers) toplevel.center(window)
        toplevel.configure()
      } else {
        const x = Math.min(window.x, Math.max(0, this.output.width - 40)), y = Math.min(window.y, Math.max(0, this.output.height - 40))
        if (x === window.x && y === window.y) continue
        this.windows.move(window, x, y)
        window.foreign?.moved?.()
      }
    }
    this.windows.changed()
  }

  /** The page is looked at, or is not: another tab is in front of it, or it is scrolled out of sight. */
  visible (on: boolean): void {
    if (on !== this.hidden) return
    this.hidden = !on
    this.renderer.seen?.(on)
    // A renderer that keeps what is seen says so itself.
    if (this.renderer.seen === undefined) this.unseen.changed()
    if (on) this.windows.redraw()
  }

  /** The browser entered or left fullscreen on its own, as with its Escape. */
  fullscreen (on: boolean): void {
    if (on) return
    for (const window of this.windows.toplevels) {
      // One that is put away keeps its state: the browser left full screen because of it, and goes back with it.
      if (this.windows.hidden(window)) continue
      const toplevel = this.toplevelOf(window)
      if (toplevel?.fullscreen === true) toplevel.setState(toplevel.maximized, false)
    }
  }

  drop (x: number, y: number, uris: readonly string[], text?: Readonly<Record<string, string>>): void {
    const hit = this.renderer.hit(x, y)
    const offers = dragged(uris, text)
    const window = hit?.part === 'client' ? this.windows.all.find(w => w.id === hit.window) : undefined
    if (window?.foreign?.drop !== undefined) { window.foreign.drop(offers, x, y); return }
    this.data.dropOutside(offers, { hit, surface: hit === undefined ? undefined : this.surfaces.get(hit.surface) },
      () => { this.input({ type: 'pointer', kind: 'move', x, y, button: 0, time: steady(performance.now()) >>> 0 }) })
  }

  close (): void {
    for (const client of [...this.clients.keys()]) client.close(true)
    this.unseen.close()
    this.hold.drop()
    this.textHold.drop()
  }

  private frame (time: number): void {
    if (this.hidden) return
    this.output.tick(time)
    const seen = new Set<Surface>()
    const walk = (surface: Surface): void => {
      if (seen.has(surface) || surface.buffer === null) return
      seen.add(surface)
      if (!this.unseen.is(surface.id)) surface.frame(time)
      for (const sub of [...surface.below, ...surface.above]) walk(sub.surface)
    }
    for (const window of this.windows.shown) walk(window.surface)
  }

  childCommitted (surface: Surface): void {
    const sub = surface.sub
    if (sub === undefined) return
    const shows = surface.buffer !== null
    if (shows) surface.shown()
    if (shows === sub.shown) return
    sub.shown = shows
    // A desynchronized child appears without its parent committing.
    if (!sub.synchronized()) sub.parent.publish([])
  }

  /** A press outside the popups that grab ends them, and is not given to anybody; while none is shown yet, it ends nothing. */
  dismissOutside (surface: Surface | undefined): boolean {
    const menu = this.seat.popups.holder
    if (menu === undefined || surface?.resource.client === menu.resource.client) return false
    this.seat.popups.dismissAll()
    return true
  }

  minimize (window: Window): void {
    if (window.minimized) return
    window.minimized = true
    this.screen(false)
    this.seat.popups.dismissAll()
    this.seat.windowHidden()
    this.windows.changed()
    this.unseen.changed()
  }

  /** A put-away window takes the browser out of full screen, as it would show the desktop; brought back it fills the screen again. */
  private screen (back: boolean): void {
    const full = this.windows.toplevels.filter(w => this.toplevelOf(w)?.fullscreen === true)
    if (full.length > 0 && full.some(w => !this.windows.hidden(w)) === back) this.shell.fullscreen?.(back)
  }

  /** The person chose the title in the row. */
  restore (id: number): void {
    if (this.xwayland.restoreBare(id)) return
    const window = this.windows.all.find(w => w.id === id)
    if (window === undefined || !(window.minimized || window.waiting) || window.foreign?.restore?.() === true) return
    for (let at: Window | undefined = window; at !== undefined; at = at.parent) at.minimized = false
    this.unseen.changed()
    this.screen(true)
    // A dialog that waited because this one was put away is on the screen again, and is no news.
    for (const other of this.windows.all) for (let at = other.parent; at !== undefined; at = at.parent) if (at === window) other.waiting = false
    this.windows.raise(window)
    this.seat.focus(window)
    this.windows.redraw()
  }

  /** The window that was pressed takes the keyboard. The one that fills the canvas stays beneath. */
  activateByClick (window: Window): void {
    if (window.role !== 'toplevel') return
    this.restore(window.id)
    if (this.primary?.window !== window && !(window.maximized && window.foreign !== undefined)) this.windows.raise(window)
    this.seat.focus(window)
  }

  popupOf (window: Window): Popup | undefined {
    for (const popup of this.popups) if (popup.xdg.window === window) return popup
    return undefined
  }

  toplevelOf (window: Window): Framed | undefined { return window.foreign ?? window.surface.toplevel }

  titled (title: string): void {
    if (title === this.title) return
    this.title = title
    this.shell.title?.(title)
  }

  private title = ''
}

for (const table of Object.values({ ...core, ...shell, ...surfaceTables, ...input })) {
  if (typeof table === 'object' && 'requests' in table) interfaces.set(table.name, table)
}
