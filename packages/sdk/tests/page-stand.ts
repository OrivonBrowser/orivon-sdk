// A stand-in for the part of a browser that the files `build` writes for a page's handlers look at: a document that hears events in the capture phase, elements
// and a window that hear them where they stand, and the order a browser dispatches in (the document's capture listeners first, then the element's own).
import { MARKER, RECORDER_NAME, listenerFile } from '../src/bundle/page-handlers.ts'
import type { HandlerRow } from '../src/bundle/page-handlers.ts'
import { recorderFile } from '../src/bundle/page-recorder.ts'

export type Listener = (this: Stand, event: StandEvent) => void

/** An event as a browser makes it, as far as the files look at it. */
export class StandEvent {
  defaultPrevented = false
  target: Stand | null = null
  readonly type: string
  constructor (type: string) { this.type = type }
  preventDefault (): void { this.defaultPrevented = true }
}

/** An element, or the window: the listeners it holds by type, the attributes it carries, and a `rel` for a link. */
export class Stand {
  rel = ''
  readonly attributes = new Set<string>()
  private readonly document: StandDocument | undefined
  private readonly listeners = new Map<string, Listener[]>()
  constructor (document?: StandDocument) { this.document = document }
  hasAttribute (name: string): boolean { return this.attributes.has(name) }
  addEventListener (type: string, listener: Listener): void { this.listeners.set(type, [...this.listeners.get(type) ?? [], listener]) }
  /** The browser dispatching an event of `type` at this element: the document's capture listeners first, then the element's own. */
  dispatch (type: string): StandEvent {
    const event = new StandEvent(type)
    event.target = this
    this.document?.capture(event)
    for (const listener of this.listeners.get(type) ?? []) listener.call(this, event)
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
}

/** One page: its document, its window, what each handler recorded in `seen`, and the errors the window was told of. */
export class StandPage {
  readonly document = new StandDocument()
  readonly window = new Stand()
  readonly seen: Ran[] = []
  readonly errors: unknown[] = []
  constructor () {
    Object.assign(this.window, { reportError: (error: unknown) => { this.errors.push(error) } })
  }
  /** An element of this page: `marker` ties it to the rows with that id, and none leaves it with no `data-orivon-on`. */
  element (marker?: number, properties: Partial<Pick<Stand, 'rel'>> = {}): Stand {
    const element = Object.assign(new Stand(this.document), properties)
    return marker === undefined ? element : this.document.mark(marker, element)
  }
  /** The recorder file, run as the browser runs its script tag. */
  runRecorder (): void { new Function('document', 'window', recorderFile())(this.document, this.window) }
  /** The handlers file for `rows`, run as the browser runs its script tag. */
  runHandlers (rows: readonly HandlerRow[]): void { new Function('document', 'window', 'seen', listenerFile('index.html', rows))(this.document, this.window, this.seen) }
  /** What the recorder keeps for the handlers file: undefined when it never ran or was taken. */
  recorded (): Recorded | undefined { return (this.window as unknown as Record<string, Recorded | undefined>)[RECORDER_NAME] }
}

export const RECORD = 'seen.push({ this: this, event: event })'
export const rowOf = (event: string, code = RECORD, id = 1): HandlerRow => ({ id, event, window: false, code })
