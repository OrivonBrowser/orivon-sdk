// wl_keyboard: the keymap, the focus and the keys held.
import type { InputEvent } from '../../seams.js'
import { type WlKeyboardRequests, wlKeyboardSend } from './gen/core.js'
import type { Resource } from './object.js'
import type { Server } from './server.js'
import type { Window } from './windows.js'

type Of<T> = Extract<InputEvent, { type: T }>

/** How long a key pressed before any window had the keyboard is kept for the first one that takes it, and how many. */
const EARLY_MS = 1000
const EARLY_MOST = 64

interface Early { readonly at: number, readonly event: Of<'key'> | Of<'modifiers'> }

export class Keyboard {
  private readonly objects: Resource[] = []
  private map: Uint8Array | undefined
  private held = new Set<number>()
  private mods = { depressed: 0, latched: 0, locked: 0, group: 0 }
  pageFocused = true
  private program: number | undefined
  /** The window the keyboard belongs to, whether or not the page has the focus. */
  window: Window | undefined
  /** The window that has it now: none while the page has no focus. */
  entered: Window | undefined
  /** What was typed while the first window was not there yet; undefined once a window has had it. */
  private early: Early[] | undefined = []

  readonly server: Server
  constructor (server: Server) {
    this.server = server
  }

  add (resource: Resource): void {
    this.objects.push(resource)
    resource.implement<WlKeyboardRequests>({ release: () => {} }, this)
    resource.onDestroy(() => { this.objects.splice(this.objects.indexOf(resource), 1) })
    this.sendKeymap(resource)
    wlKeyboardSend.repeatInfo(resource, 25, 600)
    if (this.entered !== undefined && this.entered.surface.resource.client === resource.client) {
      this.sendEnter(resource, this.entered)
      this.typeEarly()
    }
  }

  private keep (event: Early['event']): void {
    if (this.early === undefined || !this.pageFocused) return
    if (this.early.length < EARLY_MOST) this.early.push({ at: performance.now(), event })
  }

  /** Once a window has the keyboard and its program can read it, what was typed just before it came is typed to it. */
  private typeEarly (): void {
    const early = this.early
    if (early === undefined || this.entered === undefined || this.of(this.entered).length === 0) return
    this.early = undefined
    const since = performance.now() - EARLY_MS
    for (const { at, event } of early) {
      if (at < since) continue
      if (event.type === 'key') this.key(event)
      else this.modifiers(event)
    }
  }

  private of (window: Window): Resource[] { return this.objects.filter(k => k.client === window.surface.resource.client) }

  private sendKeymap (resource: Resource): void {
    if (this.map === undefined) return
    // XKB_V1. The program maps the file itself.
    wlKeyboardSend.keymap(resource, 1, { kind: 'memory', bytes: this.map.slice() }, this.map.byteLength)
  }

  keymap (text: string): void {
    this.map = new TextEncoder().encode(text + '\0')
    for (const keyboard of this.objects) this.sendKeymap(keyboard)
    // A program makes a new state for a new keymap, with nothing held: it is told again what is.
    if (this.entered !== undefined) {
      for (const keyboard of this.of(this.entered)) wlKeyboardSend.modifiers(keyboard, this.server.serial(), this.mods.depressed, this.mods.latched, this.mods.locked, this.mods.group)
    }
  }

  private sendEnter (resource: Resource, window: Window): void {
    const serial = this.server.serial()
    wlKeyboardSend.enter(resource, serial, window.surface.resource, new Uint8Array(Uint32Array.from(this.held).buffer))
    wlKeyboardSend.modifiers(resource, this.server.serial(), this.mods.depressed, this.mods.latched, this.mods.locked, this.mods.group)
  }

  focus (window: Window | undefined): void {
    this.window = window
    const program = window === undefined ? undefined : this.server.programOf(window.surface.resource.client)
    if (program !== this.program) {
      this.program = program
      this.server.shell.keyboard?.(program)
    }
    this.activate()
    this.enter(this.pageFocused ? window : undefined)
  }

  private activate (): void {
    let root = this.window
    while (root !== undefined && root.role === 'popup') root = root.parent
    for (const other of this.server.windows.toplevels) this.server.toplevelOf(other)?.activate(other === root && this.pageFocused)
    this.server.windows.changed()
  }

  private enter (window: Window | undefined): void {
    const before = this.entered
    if (before === window) return
    this.entered = window
    if (before !== undefined && before.surface.resource.alive) {
      const serial = this.server.serial()
      for (const keyboard of this.of(before)) wlKeyboardSend.leave(keyboard, serial, before.surface.resource)
    }
    // The clipboard's offer comes before the focus, as the protocol asks.
    this.server.data.focus(window?.surface.resource.client)
    if (window !== undefined) for (const keyboard of this.of(window)) this.sendEnter(keyboard, window)
    this.server.textInput.focus(window?.surface)
    if (window?.role === 'popup') this.server.hold.mark(window.surface.resource.client)
    this.typeEarly()
  }

  pageFocus (on: boolean): void {
    this.pageFocused = on
    if (!on) this.held.clear()
    this.activate()
    this.enter(on ? this.window : undefined)
  }

  key (event: Of<'key'>): void {
    if (this.entered === undefined && this.window === undefined && this.early !== undefined) { this.keep(event); return }
    // The program repeats keys itself.
    if (event.down === this.held.has(event.code)) return
    if (event.down) this.held.add(event.code)
    else this.held.delete(event.code)
    if (this.entered === undefined) return
    const serial = this.server.serial()
    this.server.pressed(serial, this.entered.surface.resource.client)
    if (event.down) this.server.textHold.keySent(this.entered.surface.resource.client)
    for (const keyboard of this.of(this.entered)) wlKeyboardSend.key(keyboard, serial, event.time >>> 0, event.code, event.down ? 1 : 0)
    if (event.down && this.entered.role === 'popup') this.server.hold.mark(this.entered.surface.resource.client)
  }

  /** The modifiers held down now. */
  get depressed (): number { return this.mods.depressed }

  modifiers (event: Of<'modifiers'>): void {
    // The kept one is told again after the window's enter; the newest is what that enter says.
    if (this.entered === undefined && this.window === undefined) this.keep(event)
    this.mods = { depressed: event.depressed, latched: event.latched, locked: event.locked, group: event.group }
    this.server.data.modifiers(event.depressed)
    if (this.entered === undefined) return
    const serial = this.server.serial()
    for (const keyboard of this.of(this.entered)) wlKeyboardSend.modifiers(keyboard, serial, event.depressed, event.latched, event.locked, event.group)
  }
}
