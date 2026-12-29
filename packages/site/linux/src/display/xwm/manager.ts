// The window manager of one rootless Xwayland: it maps, places, focuses and closes the program's windows, and tells the
// display what each is. It is an X client over the connection Xwayland was given with -wm.
import { Atom, internAtoms, type Atoms } from './atoms.js'
import { Dnd } from './dnd.js'
import { isFact, readFacts, words } from './props.js'
import { Selections } from './selection.js'
import type { XwmControls, XwmShell } from './shell.js'
import { TITLE_HEIGHT, isDecorated, isPopup, mayFill, newWindow, place, type XWindow } from './window.js'
import { EventMask, Requests, clientMessage } from './x11/requests.js'
import { XStream, type Screen, type Transport } from './x11/stream.js'

/** A program that makes more windows than this is not tracked further. */
const MAX_WINDOWS = 4096

export class WindowManager implements XwmControls {
  readonly stream: XStream
  private x!: Requests
  private atoms!: Atoms
  private screen!: Screen
  /** Undefined until the X server has answered everything the start asks. */
  private selections: Selections | undefined
  private dnd: Dnd | undefined
  private wm = 0
  private readonly windows = new Map<number, XWindow>()
  /** Mapped windows, the oldest first, and the order they stand in. */
  private clients: number[] = []
  private focused: number | undefined
  private filling: number | undefined
  private tasks: Promise<void> = Promise.resolve()

  private readonly shell: XwmShell
  constructor (transport: Transport, shell: XwmShell) {
    this.shell = shell
    this.stream = new XStream(transport)
    this.stream.onError = error => { if (error.code !== 3 && error.code !== 9) shell.report(`window manager: ${error.message}`) }
  }

  receive (chunk: Uint8Array): void { this.stream.receive(chunk) }
  end (): void {
    this.dnd?.end(false)
    this.stream.fail('Xwayland ended')
    for (const w of this.windows.values()) this.hide(w)
    this.windows.clear()
  }

  async start (): Promise<void> {
    const setup = await this.stream.open()
    this.screen = setup.screen
    const x = this.x = new Requests(this.stream)
    const atoms = this.atoms = await internAtoms(x)
    const root = setup.screen.root
    const composite = await x.extension('Composite')
    const xfixes = await x.extension('XFIXES')
    if (composite === undefined || xfixes === undefined) throw new Error('Xwayland has no Composite or XFIXES extension')
    this.stream.onEvent = (event, type, sent) => { this.event(event, type, sent) }
    x.attributes(root, [[0x800, EventMask.substructureRedirect | EventMask.substructureNotify | EventMask.propertyChange]])
    await x.redirectSubwindows(composite.opcode, root)
    this.wm = this.stream.newId()
    x.createWindow(this.wm, root, -10, -10, 10, 10, EventMask.propertyChange, true)
    for (const window of [root, this.wm]) x.changeProperty(window, atoms._NET_SUPPORTING_WM_CHECK, Atom.window, 32, [this.wm])
    x.changeProperty(this.wm, atoms._NET_WM_NAME, atoms.UTF8_STRING, 8, new TextEncoder().encode('Orivon'))
    x.changeProperty(root, atoms._NET_SUPPORTED, Atom.atom, 32, [
      atoms._NET_SUPPORTED, atoms._NET_SUPPORTING_WM_CHECK, atoms._NET_WM_NAME, atoms._NET_ACTIVE_WINDOW, atoms._NET_CLIENT_LIST, atoms._NET_CLOSE_WINDOW,
      atoms._NET_WM_STATE, atoms._NET_WM_STATE_FULLSCREEN, atoms._NET_WM_STATE_MAXIMIZED_VERT, atoms._NET_WM_STATE_MAXIMIZED_HORZ, atoms._NET_WM_STATE_MODAL,
      atoms._NET_WM_WINDOW_TYPE, atoms._NET_FRAME_EXTENTS, atoms._NET_REQUEST_FRAME_EXTENTS, atoms._NET_WM_MOVERESIZE, atoms._NET_WORKAREA,
    ])
    this.desktop()
    x.attributes(root, [[0x4000, x.fontCursor(68)]])  // left_ptr
    x.setSelectionOwner(this.wm, atoms.WM_S0)
    x.setSelectionOwner(this.wm, atoms._NET_WM_CM_S0)
    const selections = this.selections = new Selections(x, atoms, this.shell, this.wm)
    await x.selectSelectionInput(xfixes.opcode, this.wm, atoms.CLIPBOARD)
    selections.firstEvent = xfixes.firstEvent
    this.dnd = new Dnd(x, atoms, this.wm)
    this.outsideChanged()
  }

  private desktop (): void {
    const { atoms, x } = this
    const root = this.screen.root
    const { width, height } = this.shell.canvas()
    x.changeProperty(root, atoms._NET_NUMBER_OF_DESKTOPS, Atom.cardinal, 32, [1])
    x.changeProperty(root, atoms._NET_CURRENT_DESKTOP, Atom.cardinal, 32, [0])
    x.changeProperty(root, atoms._NET_DESKTOP_GEOMETRY, Atom.cardinal, 32, [width, height])
    x.changeProperty(root, atoms._NET_DESKTOP_VIEWPORT, Atom.cardinal, 32, [0, 0])
    x.changeProperty(root, atoms._NET_WORKAREA, Atom.cardinal, 32, [0, 0, width, height])
  }

  /** Events that ask questions are handled one after the other, so that what follows sees their answer. */
  private queue (task: () => Promise<void> | void): void {
    this.tasks = this.tasks.then(task).catch(error => { this.shell.report(`window manager: ${error instanceof Error ? error.message : String(error)}`) })
  }

  private event (e: DataView, type: number, sent: boolean): void {
    const u = (at: number): number => e.getUint32(at, true)
    const s = (at: number): number => e.getInt16(at, true)
    if (this.dnd?.event(e, type) === true || this.selections?.event(e, type) === true) return
    switch (type) {
      case 16: { // CreateNotify
        const window = u(8)
        if (window !== this.wm && this.windows.size < MAX_WINDOWS) {
          this.windows.set(window, newWindow(window, e.getUint8(22) !== 0, { x: s(12), y: s(14), width: e.getUint16(16, true), height: e.getUint16(18, true) }))
          this.x.attributes(window, [[0x800, EventMask.propertyChange]])
        }
        break
      }
      case 17: { const w = this.windows.get(u(8)); if (w !== undefined) this.queue(() => { this.forget(w) }); break }
      case 18: { const w = this.windows.get(u(8)); if (w !== undefined) this.queue(() => { this.unmapped(w, sent) }); break }
      case 19: { // MapNotify: an override-redirect window maps without asking
        const w = this.windows.get(u(8))
        if (w !== undefined && e.getUint8(12) !== 0) { w.override = true; this.queue(() => this.mapped(w)) }
        break
      }
      case 20: { const w = this.windows.get(u(8)); if (w !== undefined) this.queue(() => this.mapRequest(w)); break }
      case 22: { // ConfigureNotify
        const w = this.windows.get(u(8))
        if (w !== undefined && !sent) this.queue(() => {
          w.override = e.getUint8(26) !== 0
          this.moved(w, { x: s(16), y: s(18), width: e.getUint16(20, true), height: e.getUint16(22, true) })
        })
        break
      }
      case 23: { // ConfigureRequest
        const w = this.windows.get(u(8))
        const mask = e.getUint16(26, true)
        const asked = { x: s(16), y: s(18), width: e.getUint16(20, true), height: e.getUint16(22, true), border: e.getUint16(24, true), sibling: u(12), stack: e.getUint8(1) }
        this.queue(() => { this.configureRequest(u(8), w, mask, asked) })
        break
      }
      case 28: { // PropertyNotify
        const w = this.windows.get(u(4))
        if (w?.mapped === true && !w.override && isFact(this.atoms, u(8))) this.queue(async () => { w.facts = await readFacts(this.x, this.atoms, w.id); this.publish(w) })
        break
      }
      case 33: { // ClientMessage
        const data = [0, 1, 2, 3, 4].map(i => u(12 + i * 4))
        this.queue(() => { this.message(u(4), u(8), data) })
        break
      }
    }
  }

  private async mapRequest (w: XWindow): Promise<void> {
    w.facts = await readFacts(this.x, this.atoms, w.id)
    const geometry = await this.x.geometry(w.id)
    const canvas = this.shell.canvas()
    w.rect = { x: geometry.x, y: geometry.y, width: geometry.width, height: geometry.height }
    if (w.facts.states.includes(this.atoms._NET_WM_STATE_FULLSCREEN)) { w.fullscreen = true; this.shell.fullscreen(true) }
    const wantsMax = w.facts.states.includes(this.atoms._NET_WM_STATE_MAXIMIZED_HORZ)
    if (this.filling === undefined && mayFill(w, this.atoms)) { w.maximized = true; this.filling = w.id } else w.maximized = wantsMax
    if (w.maximized || w.fullscreen) {
      w.floating = w.rect
      w.rect = { x: 0, y: 0, ...canvas }
    } else if (!isPopup(w, this.atoms)) {
      const parent = w.facts.transientFor === undefined ? undefined : this.windows.get(w.facts.transientFor)
      w.rect = { ...w.rect, ...place(w, parent?.mapped === true ? parent : undefined, this.clients.length, canvas) }
    }
    this.x.configure(w.id, { ...w.rect, border: 0, stack: 0 })
    this.writeStates(w)
    this.x.changeProperty(w.id, this.atoms.WM_STATE, this.atoms.WM_STATE, 32, [1, 0])
    this.x.map(w.id)
    this.configureNotify(w)
    await this.mapped(w)
    if (!isPopup(w, this.atoms)) this.shell.activate(w.id)
    this.focus(isPopup(w, this.atoms) ? this.focused : w.id)
  }

  private async mapped (w: XWindow): Promise<void> {
    if (w.mapped) return
    w.facts ??= await readFacts(this.x, this.atoms, w.id)
    w.mapped = true
    this.clients = [...this.clients.filter(id => id !== w.id), w.id]
    this.listClients()
    this.publish(w)
  }

  private unmapped (w: XWindow, sent: boolean): void {
    // A synthetic UnmapNotify is how a program withdraws a window that is not mapped.
    if (!w.mapped && !sent) return
    w.mapped = false
    this.hide(w)
    this.clients = this.clients.filter(id => id !== w.id)
    this.listClients()
    if (!w.override) {
      this.x.changeProperty(w.id, this.atoms.WM_STATE, this.atoms.WM_STATE, 32, [0, 0])
      this.x.deleteProperty(w.id, this.atoms._NET_WM_STATE)
    }
    if (this.filling === w.id) this.filling = undefined
    w.maximized = w.fullscreen = false
    w.surface = undefined
    if (this.focused === w.id) this.focusNext()
  }

  private forget (w: XWindow): void {
    this.unmapped(w, false)
    this.windows.delete(w.id)
  }

  private focusNext (): void {
    this.focused = undefined
    const next = [...this.clients].reverse().find(id => { const w = this.windows.get(id); return w !== undefined && !isPopup(w, this.atoms) })
    if (next !== undefined) this.shell.activate(next)
    this.focus(next)
  }

  private listClients (): void {
    const ids = this.clients.filter(id => this.windows.get(id)?.override === false)
    for (const name of ['_NET_CLIENT_LIST', '_NET_CLIENT_LIST_STACKING'] as const) this.x.changeProperty(this.screen.root, this.atoms[name], Atom.window, 32, ids)
  }

  private moved (w: XWindow, rect: XWindow['rect']): void {
    if (rect.x === w.rect.x && rect.y === w.rect.y && rect.width === w.rect.width && rect.height === w.rect.height) return
    w.rect = rect
    if (w.mapped) this.publish(w)
  }

  private configureRequest (id: number, w: XWindow | undefined, mask: number, asked: { x: number, y: number, width: number, height: number, border: number, sibling: number, stack: number }): void {
    if (w?.mapped === true && (w.maximized || w.fullscreen)) { this.configureNotify(w); return }
    const values: Record<string, number> = {}
    const names = ['x', 'y', 'width', 'height', 'border', 'sibling', 'stack'] as const
    names.forEach((name, bit) => { if ((mask & (1 << bit)) !== 0) values[name] = asked[name] })
    if (w !== undefined) {
      w.rect = { x: values['x'] ?? w.rect.x, y: values['y'] ?? w.rect.y, width: values['width'] ?? w.rect.width, height: values['height'] ?? w.rect.height }
      if (w.mapped) this.publish(w)
    }
    this.x.configure(id, values)
    if (w?.mapped === true && (mask & 0xc) === 0) this.configureNotify(w)
  }

  /** The synthetic ConfigureNotify ICCCM asks for when a window is told where it is. */
  private configureNotify (w: XWindow): void {
    const event = new Uint8Array(32)
    const view = new DataView(event.buffer)
    event[0] = 22
    view.setUint32(4, w.id, true)
    view.setUint32(8, w.id, true)
    view.setInt16(16, w.rect.x, true)
    view.setInt16(18, w.rect.y, true)
    view.setUint16(20, w.rect.width, true)
    view.setUint16(22, w.rect.height, true)
    this.x.sendEvent(w.id, event, EventMask.structureNotify)
  }

  private writeStates (w: XWindow): void {
    const { atoms } = this
    const states = (w.facts?.states ?? []).filter(a => a !== atoms._NET_WM_STATE_FULLSCREEN && a !== atoms._NET_WM_STATE_MAXIMIZED_HORZ && a !== atoms._NET_WM_STATE_MAXIMIZED_VERT)
    if (w.fullscreen) states.push(atoms._NET_WM_STATE_FULLSCREEN)
    if (w.maximized) states.push(atoms._NET_WM_STATE_MAXIMIZED_HORZ, atoms._NET_WM_STATE_MAXIMIZED_VERT)
    if (w.facts !== undefined) w.facts.states = states
    this.x.changeProperty(w.id, atoms._NET_WM_STATE, Atom.atom, 32, states)
    this.x.changeProperty(w.id, atoms._NET_FRAME_EXTENTS, Atom.cardinal, 32, [0, 0, isDecorated(w, atoms) ? TITLE_HEIGHT : 0, 0])
  }

  private fill (w: XWindow, maximized: boolean, fullscreen: boolean): void {
    if (fullscreen !== w.fullscreen) this.shell.fullscreen(fullscreen)
    const was = w.maximized || w.fullscreen
    const is = maximized || fullscreen
    if (!was && is) w.floating = w.rect
    w.maximized = maximized
    w.fullscreen = fullscreen
    if (is) w.rect = { x: 0, y: 0, ...this.shell.canvas() }
    else if (was && w.floating !== undefined) w.rect = { ...w.floating, y: Math.max(TITLE_HEIGHT, w.floating.y) }
    this.x.configure(w.id, w.rect)
    this.writeStates(w)
    this.configureNotify(w)
    this.publish(w)
  }

  private message (window: number, type: number, data: number[]): void {
    const { atoms } = this
    const w = this.windows.get(window)
    if (w === undefined) return
    const [a = 0, b = 0, c = 0] = data
    if (type === atoms.WL_SURFACE_SERIAL) { w.surface = { serial: (BigInt(b) << 32n) | BigInt(a) }; this.publish(w) }
    else if (type === atoms.WL_SURFACE_ID) { w.surface = { objectId: a }; this.publish(w) }
    else if (type === atoms._NET_WM_STATE) {
      const next = (on: boolean): boolean => a === 0 ? false : a === 1 ? true : !on
      const has = (atom: number): boolean => b === atom || c === atom
      const fullscreen = has(atoms._NET_WM_STATE_FULLSCREEN) ? next(w.fullscreen) : w.fullscreen
      const maximized = has(atoms._NET_WM_STATE_MAXIMIZED_HORZ) || has(atoms._NET_WM_STATE_MAXIMIZED_VERT) ? next(w.maximized) : w.maximized
      if (fullscreen !== w.fullscreen || maximized !== w.maximized) this.fill(w, maximized, fullscreen)
    } else if (type === atoms._NET_ACTIVE_WINDOW && w.mapped) { this.shell.activate(window); this.focus(window) }
    else if (type === atoms._NET_CLOSE_WINDOW) this.close(window)
    else if (type === atoms._NET_REQUEST_FRAME_EXTENTS) this.x.changeProperty(window, atoms._NET_FRAME_EXTENTS, Atom.cardinal, 32, [0, 0, TITLE_HEIGHT, 0])
    else if (type === atoms.WM_CHANGE_STATE && a === 3) this.shell.report('minimizing is not supported: a page has no task bar, the window stays')
    else if (type === atoms._NET_WM_MOVERESIZE) {
      // _NET_WM_MOVERESIZE's directions, as xdg_toplevel's edge bits; 8 is move.
      const edges = [5, 1, 9, 8, 10, 2, 6, 4][c]
      if (c === 8) this.shell.grab(window, 0)
      else if (edges !== undefined) this.shell.grab(window, edges)
    }
  }

  private publish (w: XWindow): void {
    if (!w.mapped || w.surface === undefined) return
    const popup = isPopup(w, this.atoms)
    let parent = w.facts?.transientFor
    if (parent === undefined && popup) parent = this.focused
    if (parent !== undefined && (parent === w.id || this.windows.get(parent)?.mapped !== true)) parent = undefined
    w.shown = true
    this.shell.show({
      id: w.id, surface: w.surface, role: popup ? 'popup' : 'toplevel', parent, rect: w.rect, title: w.facts?.title ?? '', appId: w.facts?.appId ?? '',
      decorated: isDecorated(w, this.atoms), maximized: w.maximized, fullscreen: w.fullscreen,
    })
  }

  private hide (w: XWindow): void {
    if (w.fullscreen) this.shell.fullscreen(false)
    w.fullscreen = false
    if (!w.shown) return
    w.shown = false
    this.shell.hide(w.id)
  }

  focus (id: number | undefined): void {
    const w = id === undefined ? undefined : this.windows.get(id)
    if (w !== undefined && isPopup(w, this.atoms)) return
    this.focused = w?.id
    const { atoms } = this
    this.x.changeProperty(this.screen.root, atoms._NET_ACTIVE_WINDOW, Atom.window, 32, [w?.id ?? 0])
    if (w === undefined) { this.x.focus(0); return }
    this.x.focus(w.id)
    this.x.configure(w.id, { stack: 0 })
    if (w.facts?.protocols.includes(atoms.WM_TAKE_FOCUS) === true) this.x.sendEvent(w.id, clientMessage(w.id, atoms.WM_PROTOCOLS, [atoms.WM_TAKE_FOCUS, 0]))
  }

  close (id: number): void {
    const w = this.windows.get(id)
    if (w === undefined) return
    if (w.facts?.protocols.includes(this.atoms.WM_DELETE_WINDOW) === true) this.x.sendEvent(id, clientMessage(id, this.atoms.WM_PROTOCOLS, [this.atoms.WM_DELETE_WINDOW, 0]))
    else this.x.kill(id)
  }

  /** What was dragged from outside the page is dropped on `id`, at canvas coordinates. */
  drop (id: number, offers: ReadonlyMap<string, string>, at: { x: number, y: number }): void {
    if (!this.windows.has(id)) return
    this.dnd?.drop(id, offers, at).catch(error => { this.shell.report(`window manager: ${error instanceof Error ? error.message : String(error)}`) })
  }

  move (id: number, x: number, y: number): void {
    const w = this.windows.get(id)
    if (w === undefined || w.maximized || w.fullscreen) return
    w.rect = { ...w.rect, x, y }
    this.x.configure(id, { x, y })
    this.configureNotify(w)
    this.publish(w)
  }

  resize (id: number, width: number, height: number): void {
    const w = this.windows.get(id)
    if (w === undefined || w.maximized || w.fullscreen) return
    const facts = w.facts
    const fit = (v: number, low: number, high: number): number => Math.max(low || 1, high > 0 ? Math.min(v, high) : v)
    w.rect = { ...w.rect, width: fit(width, facts?.min.width ?? 0, facts?.max.width ?? 0), height: fit(height, facts?.min.height ?? 0, facts?.max.height ?? 0) }
    this.x.configure(id, { width: w.rect.width, height: w.rect.height })
    this.publish(w)
  }

  maximize (id: number, on: boolean): void {
    const w = this.windows.get(id)
    if (w?.mapped === true) this.fill(w, on, w.fullscreen)
  }

  fullscreen (id: number, on: boolean): void {
    const w = this.windows.get(id)
    if (w?.mapped === true) this.fill(w, w.maximized, on)
  }

  canvasResized (): void {
    if (this.selections === undefined) return
    this.desktop()
    for (const w of this.windows.values()) if (w.mapped && (w.maximized || w.fullscreen)) this.fill(w, w.maximized, w.fullscreen)
  }

  outsideChanged (): void { this.selections?.outsideChanged() }

  /** A property's words, for tests and the selections. */
  async cardinals (window: number, atom: number): Promise<number[]> { return words(await this.x.property(window, atom)) }
}
