// A stand-in for the part of a browser that the files `build` writes for a page's handlers look at: a document that hears events in the capture phase, elements
// and a window that hear them where they stand, the order a browser dispatches in (the document's capture listeners first, then the element's own, in the order
// they were added), and the event handler property an element has for an event (`onclick`), which a browser treats as one listener of its own.
import { EARLY_EVENTS, MARKER, RECORDER_NAME, listenerFile } from '../src/bundle/page-handlers.ts'
import type { HandlerRow } from '../src/bundle/page-handlers.ts'
import { recorderFile } from '../src/bundle/page-recorder.ts'

export type Listener = (this: Stand, event: StandEvent) => unknown

/** An event as a browser makes it, as far as the files look at it. */
export class StandEvent {
  defaultPrevented = false
  target: Stand | null = null
  readonly type: string
  constructor (type: string) { this.type = type }
  preventDefault (): void { this.defaultPrevented = true }
}

/** The event a script's error is: a window's `error` handler is called with these five values, and cancels by returning true. */
export class StandErrorEvent extends StandEvent {
  readonly message: string
  readonly filename: string
  readonly lineno: number
  readonly colno: number
  readonly error: unknown
  constructor (message = 'it broke', filename = 'app.js', lineno = 3, colno = 7, error: unknown = new Error('it broke')) {
    super('error')
    this.message = message
    this.filename = filename
    this.lineno = lineno
    this.colno = colno
    this.error = error
  }
}

/** The event before a page is left: its returnValue is a string, as a plain event's is not, and a string that is not empty asks the person. */
export class StandBeforeUnload extends StandEvent {
  returnValue = ''
  constructor () { super('beforeunload') }
}

/** What a browser keeps of one listener: the function it runs, and whether the element still holds it. */
interface Slot {
  call: Listener
  removed: boolean
}

/** The types that an element of the stand has an event handler property for, unless a case takes one away (a browser has `onfocusin` on none of its elements). */
const PROPERTIES: readonly string[] = [...new Set(['click', 'input', 'focus', 'focusin', 'load', 'error', ...EARLY_EVENTS])]

/** An element, or the window: the listeners it holds by type, the attributes it carries, a `rel` for a link, and an `on...` property for each type it has one. */
export class Stand {
  rel = ''
  readonly attributes = new Set<string>()
  /** The types a script assigned to an `on...` property that reads another value (see `shadow`): the assignment went nowhere. */
  readonly stray: string[] = []
  private readonly document: StandDocument | undefined
  private readonly listeners = new Map<string, Slot[]>()
  private readonly handlers = new Map<string, { call: Listener, slot: Slot }>()
  constructor (document?: StandDocument, properties: readonly string[] = []) {
    this.document = document
    for (const type of properties) {
      Object.defineProperty(this, `on${type}`, { configurable: true, get: () => this.handlers.get(type)?.call ?? null, set: (value: unknown) => { this.assign(type, value) } })
    }
  }
  hasAttribute (name: string): boolean { return this.attributes.has(name) }
  /** A property `on<type>` that reads `value`, as a form's does when it holds a control of that name: it is no handler and an assignment to it holds nothing. */
  shadow (type: string, value: unknown): void {
    Object.defineProperty(this, `on${type}`, { configurable: true, get: () => value, set: () => { this.stray.push(type) } })
  }
  addEventListener (type: string, listener: Listener): void { this.add(type, { call: listener, removed: false }) }
  private add (type: string, slot: Slot): void { this.listeners.set(type, [...this.listeners.get(type) ?? [], slot]) }
  /**
   * The event handler property as a browser keeps it: the first function that is set adds a listener at the end of the list, a later function replaces the first
   * where it stands, and a value that is no function removes the listener. The function is called with the element as `this`; returning false cancels.
   */
  private assign (type: string, value: unknown): void {
    const held = this.handlers.get(type)
    if (typeof value !== 'function') {
      if (held === undefined) return
      held.slot.removed = true
      this.listeners.set(type, (this.listeners.get(type) ?? []).filter((slot) => slot !== held.slot))
      this.handlers.delete(type)
      return
    }
    if (held !== undefined) {
      held.call = value as Listener
      return
    }
    const slot: Slot = { removed: false, call: () => undefined }
    const entry = { call: value as Listener, slot }
    slot.call = function (this: Stand, event: StandEvent) { if (entry.call.call(this, event) === false) event.preventDefault() }
    this.handlers.set(type, entry)
    this.add(type, slot)
  }
  /** The browser dispatching an event of `type` at this element: the document's capture listeners first, then the element's own. */
  dispatch (type: string, event: StandEvent = new StandEvent(type)): StandEvent {
    event.target = this
    this.document?.capture(event)
    for (const slot of [...this.listeners.get(type) ?? []]) if (!slot.removed) slot.call.call(this, event)
    return event
  }
}

export class StandDocument {
  private readonly captured = new Map<string, Listener[]>()
  private readonly marked = new Map<number, Stand[]>()
  /** `capture` is the flag a listener is added with: a listener added without it never hears an event at its target's descendants first. */
  addEventListener (type: string, listener: Listener, capture?: boolean): void {
    if (capture === true) this.captured.set(type, [...this.captured.get(type) ?? [], listener])
  }
  removeEventListener (type: string, listener: Listener, capture?: boolean): void {
    if (capture === true) this.captured.set(type, (this.captured.get(type) ?? []).filter((held) => held !== listener))
  }
  /** How many capture listeners the document holds. */
  held (): number { return [...this.captured.values()].reduce((sum, listeners) => sum + listeners.length, 0) }
  capture (event: StandEvent): void {
    for (const listener of this.captured.get(event.type) ?? []) listener.call(this as unknown as Stand, event)
  }
  /** An element that carries the marker `id`, as the page's `data-orivon-on` attribute makes it; several may share one (a clone keeps its attributes). */
  mark (id: number, element: Stand): Stand {
    element.attributes.add(MARKER)
    this.marked.set(id, [...this.marked.get(id) ?? [], element])
    return element
  }
  querySelectorAll (selector: string): Stand[] { return this.marked.get(Number(/"(\d+)"/.exec(selector)?.[1])) ?? [] }
}

/** What the recorder leaves on the window for the handlers file: the events it kept, and how to stop it. */
export interface Recorded {
  events: StandEvent[]
  stop: () => void
}

export interface Ran {
  this: unknown
  event: StandEvent
  /** What the function was called with, and the values its parameters held by name, when a case asks to see them (`RECORD_ARGS`). */
  args?: unknown[]
  named?: unknown[]
}

/** What a case may say of an element: its `rel`, the types it has no event handler property for, and the types whose property reads another value, by type. */
export interface ElementOptions {
  rel?: string
  without?: readonly string[]
  shadowed?: Readonly<Record<string, unknown>>
}

/** One page: its document, its window, what each handler recorded in `seen`, and the errors the window was told of. */
export class StandPage {
  readonly document = new StandDocument()
  /** A window that processes nothing by itself: a page's window handlers are listeners the handlers file adds. */
  readonly window = new Stand()
  readonly seen: Ran[] = []
  readonly errors: unknown[] = []
  constructor () {
    Object.assign(this.window, { reportError: (error: unknown) => { this.errors.push(error) } })
  }
  /** An element of this page: `marker` ties it to the rows with that id, and none leaves it with no `data-orivon-on`. */
  element (marker?: number, options: ElementOptions = {}): Stand {
    const element = new Stand(this.document, PROPERTIES.filter((type) => options.without?.includes(type) !== true))
    element.rel = options.rel ?? ''
    for (const [type, value] of Object.entries(options.shadowed ?? {})) element.shadow(type, value)
    return marker === undefined ? element : this.document.mark(marker, element)
  }
  /** The recorder file, run as the browser runs its script tag. */
  runRecorder (): void { new Function('document', 'window', recorderFile())(this.document, this.window) }
  /** The handlers file for `rows`, run as the browser runs its script tag; `recorded` is whether the page loads the recorder (by default, whether a row needs it). */
  runHandlers (rows: readonly HandlerRow[], recorded?: boolean): void { this.runText(listenerFile('index.html', rows, recorded)) }
  /** A handlers file as `build` wrote it, run as the browser runs its script tag. */
  runText (text: string): void { new Function('document', 'window', 'seen', 'ErrorEvent', text)(this.document, this.window, this.seen, StandErrorEvent) }
  /** What the recorder keeps for the handlers file: undefined when it never ran or was taken. */
  recorded (): Recorded | undefined { return (this.window as unknown as Record<string, Recorded | undefined>)[RECORDER_NAME] }
}

export const RECORD = 'seen.push({ this: this, event: event })'
/** Records what the function was called with, and the values of the five parameters a window's error handler names. */
export const RECORD_ARGS = 'seen.push({ this: this, event: event, args: Array.prototype.slice.call(arguments), named: [event, source, lineno, colno, error] })'
export const rowOf = (event: string, code = RECORD, id = 1): HandlerRow => ({ id, event, window: false, code })
export const windowRow = (event: string, code = RECORD, id = 1): HandlerRow => ({ id, event, window: true, code })
