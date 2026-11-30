// A stand-in for the part of a browser that the files `build` writes for a page's handlers look at: a document that hears events in the capture phase, elements
// and a window that hear them where they stand, the order a browser dispatches in, and the event handler property an element has for an event (`onclick`),
// which a browser treats as one listener of its own. What it models was measured in Chromium (`page-stand.test.ts` holds each fact):
//   - the document's capture listeners run before the element's own, and the element's listeners are read after them, so a function assigned to its handler
//     property, or a listener added to it, inside a capture listener is run for that same event;
//   - once an event has been dispatched, a `load` event's `target` reads null; an `error` event's does not;
//   - an event goes from its target up through the elements that hold it unless it is one of those that stay at their target (the load and the error of an
//     element, the media events, a focus), and an element that is not in the page passes no event to the document;
//   - the page is read in steps: a script of the page runs only after the browser has told every observer of the document what was added since the last step
//     (`StandPage.runScript`), and what a script adds is told when the script ends, by a microtask the first change queues, so the next script sees what the observers did,
//     the script itself does not, and a microtask the script queued after its first change runs after the observers (`page-stand-watch.ts`);
//   - an event fired at the document (`readystatechange`, `DOMContentLoaded`, a script's own) has the window in its path, except a `load`: the window's capture listeners run first,
//     then the document's, those added for the capture phase before the others whatever the order they were added in, since at the target a browser runs the capture listeners
//     first, and then, for an event that bubbles (`DOMContentLoaded`, not `readystatechange`), the window's listeners of the bubble phase;
//   - an observer is told of an attribute that changes as of an element added (`page-stand-watch.ts`): what the stand models is the DOM standard's, and an engine call reads it;
//   - an element can hold a shadow tree, open or closed: an event leaves the tree for its host, and so reaches the document, only when it is composed (a click is, a
//     load, an error, a change, a submit and a toggle are not), the document reads the outermost host as its target, and the path it reads (`composedPath`) holds
//     the elements of an open tree and none of a closed one. What it models of shadow trees is the DOM standard's, and `copies/` of the proof project reads it in
//     three engines.
import { Script, createContext } from 'node:vm'
import { MARKER } from '../src/bundle/page-handlers.ts'
import type { HandlerRow } from '../src/bundle/page-handlers.ts'
import { earlyFile } from '../src/bundle/page-early.ts'
import { fitPage } from '../src/bundle/page.ts'
import { StandWatch } from './page-stand-watch.ts'

export type Listener = (this: Stand, event: StandEvent) => unknown

/** The events that stay at their target: no element that holds it hears it, and no listener of the document in the bubble phase. A browser sends every other up. */
const FLAT = new Set([
  'readystatechange', 'load', 'error', 'abort', 'loadstart', 'suspend', 'emptied', 'stalled', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'durationchange', 'play',
  'playing', 'waiting', 'ended', 'focus', 'blur', 'mouseenter', 'mouseleave', 'scroll', 'toggle'
])

/** The events a browser fires that are not composed: they never leave the shadow tree their target is in. A script's `new Event(type)` is not composed either. */
const NOT_COMPOSED = new Set([...FLAT].filter((type) => !['focus', 'blur', 'mouseenter', 'mouseleave'].includes(type)).concat(['change', 'submit', 'reset']))

/** What a page's queries cost: the elements a query looked at and the attributes read, which a test of the cost of a file reads and resets (`resetWork`). */
export const work = { scanned: 0, read: 0 }
export const resetWork = (): void => { work.scanned = 0; work.read = 0 }

/** The marker a selector names: `[onorivon]` is any marker (true), `[onorivon="x"]` is x. */
function markerOfSelector (selector: string): string | true | undefined {
  if (selector === `[${MARKER}]`) return true
  return new RegExp(`^\\[${MARKER}="([^"]*)"\\]$`).exec(selector)?.[1]
}

/** What an event goes through: an element, a shadow root, or the document. */
export type Place = Stand | StandRoot | StandDocument

/** The root of the tree a place is in: the shadow root, the document, or the top element of a tree that is in neither. */
function rootOf (place: Place): Place {
  let node = place
  while (node instanceof Stand && node.parentNode !== null) node = node.parentNode
  return node
}

/** Whether `place` is in the tree of `root`, or in one nested in it through a host. */
function within (place: Place, root: StandRoot): boolean {
  let top = rootOf(place)
  while (top !== root) {
    if (!(top instanceof StandRoot)) return false
    top = rootOf(top.host)
  }
  return true
}

/** The target as a listener on `against` reads it: the host of each tree that `against` is not in, outermost last. */
function retarget (target: Stand, against: Place): Stand {
  let node = target
  for (let root = rootOf(node); root instanceof StandRoot && !within(against, root); root = rootOf(node)) node = root.host
  return node
}

/** Whether `place` is inside a closed tree that `against` is not in, so that a path read from `against` does not show it. */
function hidden (place: Place, against: Place): boolean {
  for (let root = rootOf(place); root instanceof StandRoot; root = rootOf(root.host)) {
    if (root.mode === 'closed' && !within(against, root)) return true
  }
  return false
}

/** An event as a browser makes it, as far as the files look at it. */
export class StandEvent {
  defaultPrevented = false
  readonly type: string
  /** Whether it goes up from its target to the elements that hold it. */
  readonly bubbles: boolean
  /** Whether it leaves a shadow tree for the host: what a browser fires by itself is composed unless it is one of `NOT_COMPOSED`. */
  readonly composed: boolean
  /** The target of the dispatch, as it was dispatched at; a listener reads it retargeted (`target`). */
  private actual: Stand | null = null
  /** The places the dispatch goes through, target first, and the one whose listener is running. Empty outside a dispatch. */
  private route: readonly Place[] = []
  private at: Place | undefined
  constructor (type: string, composed: boolean = !NOT_COMPOSED.has(type)) {
    this.type = type
    this.bubbles = !FLAT.has(type)
    this.composed = composed
  }
  get target (): Stand | null { return this.actual === null || this.at === undefined ? this.actual : retarget(this.actual, this.at) }
  set target (value: Stand | null) {
    this.actual = value
    this.at = undefined
  }
  /** The places of the path, as `composedPath` reads them while a listener runs: those inside a closed tree the listener is not in are left out. Nothing outside a dispatch. */
  composedPath (): Place[] {
    const at = this.at
    return at === undefined ? [] : this.route.filter((place) => !hidden(place, at))
  }
  /** The dispatch says where the event is: the places it goes through and the one that is hearing it, or nothing when it is over. */
  passing (route: readonly Place[], at: Place | undefined): void {
    this.route = route
    this.at = at
  }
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

/** What a browser keeps of one listener: the function it runs, whether the element still holds it, whether it is for the capture phase, and whether it is the element's handler property. */
interface Slot {
  call: Listener
  removed: boolean
  capture: boolean
  property: boolean
}

/** The types that an element of the stand has an event handler property for, unless a case takes one away. `focusin` is not one: Chromium and Firefox have no `onfocusin` property. */
export const PROPERTIES: readonly string[] = [
  'click', 'dblclick', 'input', 'change', 'submit', 'keydown', 'keyup', 'mouseover', 'mouseenter', 'focus', 'blur', 'toggle', 'scroll', 'load', 'error', 'abort',
  'loadstart', 'suspend', 'emptied', 'stalled', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'durationchange', 'play', 'playing', 'waiting', 'ended'
]

/**
 * What a browser does with the result of a handler property of the window, which differs from an element's: the error event calls it with the message, the file, the line,
 * the column and the error, and true cancels; the beforeunload event (a BeforeUnloadEvent, whose returnValue is a string) is cancelled by a result that is not null or
 * undefined, which is the text the person is asked with when no other listener gave one; every other event is cancelled by false.
 */
function windowResult (call: Listener, window: Stand, event: StandEvent): void {
  if (event instanceof StandErrorEvent) {
    if ((call as unknown as (...values: unknown[]) => unknown).call(window, event.message, event.filename, event.lineno, event.colno, event.error) === true) event.preventDefault()
    return
  }
  const value = call.call(window, event)
  if (event.type === 'beforeunload') {
    if (event instanceof StandBeforeUnload && value !== null && value !== undefined) {
      event.preventDefault()
      if (event.returnValue === '') event.returnValue = String(value)
    }
  } else if (value === false) event.preventDefault()
}

/** The types the window has an event handler property for, as a page's `<body>` hands them to it. */
export const WINDOW_PROPERTIES: readonly string[] = [
  'load', 'error', 'beforeunload', 'unload', 'resize', 'scroll', 'blur', 'focus', 'hashchange', 'message', 'popstate', 'pagehide', 'pageshow', 'storage', 'online', 'offline'
]

/** An element, or the window: the listeners it holds by type, the attributes it carries, a `rel` for a link, and an `on...` property for each type it has one. */
export class Stand {
  readonly nodeType = 1
  rel = ''
  /** The elements this one holds, in order: what a query of the document walks. A shadow tree's elements are not here. */
  readonly children: Stand[] = []
  readonly attributes = new Map<string, string>()
  /** The types a script assigned to an `on...` property that reads another value (see `shadow`): the assignment went nowhere. */
  readonly stray: string[] = []
  /** The element that holds this one, the shadow root it is the child of, or the document when it is at the top; none until it is put in a page or inside an element. */
  parentNode: Stand | StandRoot | StandDocument | null = null
  /** The shadow tree this element holds when it is open, as a script reads it; a closed one reads null. */
  shadowRoot: StandRoot | null = null
  private document: StandDocument | undefined
  private readonly properties: readonly string[]
  private readonly listeners = new Map<string, Slot[]>()
  private readonly handlers = new Map<string, { call: Listener, slot: Slot }>()
  /** Whether `joinPage` has put the element in a page: one made for a page is not in it until then. */
  private inPage = false
  /** Whether this is the window, whose handler properties a browser calls by rules of their own (`windowResult`). */
  private readonly isWindow: boolean
  constructor (document?: StandDocument, properties: readonly string[] = [], isWindow = false) {
    this.document = document
    this.properties = properties
    this.isWindow = isWindow
    for (const type of properties) {
      Object.defineProperty(this, `on${type}`, { configurable: true, get: () => this.handlers.get(type)?.call ?? null, set: (value: unknown) => { this.assign(type, value) } })
    }
  }
  /** The first element this one holds, or null. */
  get firstElementChild (): Stand | null { return this.children[0] ?? null }
  /** Puts `child` last inside this element, taking it out of the place it was in: it is in the page when this element is. */
  append (child: Stand): Stand {
    child.leave()
    child.parentNode = this
    this.children.push(child)
    if (this.document !== undefined) this.document.connect(child)
    return child
  }
  /** Takes this element out of the element or the document that holds it. */
  leave (): void {
    const parent = this.parentNode
    if (parent instanceof Stand) parent.children.splice(parent.children.indexOf(this), 1)
    else if (parent instanceof StandDocument) parent.release(this)
    this.parentNode = null
  }
  /** The elements inside this one that carry a marker, in order, as `querySelectorAll` finds them: a selector of the attribute alone, or of one marker. */
  querySelectorAll (selector: string): Stand[] {
    const found: Stand[] = []
    collect(this.children, markerOfSelector(selector), found)
    return found
  }
  /** `cloneNode(true)`: a new element with the attributes of this one and nothing it was given (no listener, no handler property), in no page until it is put in one; `deep` copies what it holds too. */
  clone (deep = false): Stand {
    const copy = new Stand(undefined, this.properties)
    copy.rel = this.rel
    for (const [name, value] of this.attributes) copy.attributes.set(name, value)
    if (deep) for (const child of this.children) copy.append(child.clone(true))
    return copy
  }
  /** What `StandDocument.connect` does to the element: its events pass the document from now on. */
  joinPage (document: StandDocument): void {
    this.document = document
    this.parentNode ??= document
    this.inPage = true
  }
  /** Whether the element is in the page: a script reads it as `isConnected`. */
  get isConnected (): boolean { return this.inPage }
  /** The document this element has been put in, if any. */
  pageOf (): StandDocument | undefined { return this.document }
  /** Whether the element is in a shadow tree, which no query of the document reaches. */
  inShadow (): boolean { return rootOf(this) instanceof StandRoot }
  /** A shadow tree of its own for this element: its elements go to the document, through this element, only for an event that is composed. */
  attachShadow (mode: 'open' | 'closed'): StandRoot {
    const root = new StandRoot(this, mode)
    this.shadowRoot = mode === 'open' ? root : null
    return root
  }
  hasAttribute (name: string): boolean { return this.attributes.has(name) }
  /** Sets an attribute, as a script does: an observer of the document that asks for it is told when the element is in the page. */
  setAttribute (name: string, value: string): void {
    const old = this.attributes.get(name) ?? null
    this.attributes.set(name, value)
    this.changed(name, old)
  }
  removeAttribute (name: string): void {
    const old = this.attributes.get(name)
    if (old === undefined) return
    this.attributes.delete(name)
    this.changed(name, old)
  }
  private changed (name: string, old: string | null): void {
    if (this.inPage && !this.inShadow()) this.document?.watch.changed(this, name, old)
  }
  getAttribute (name: string): string | null {
    work.read += 1
    return this.attributes.get(name) ?? null
  }
  /** A property `on<type>` that reads `value`, as a form's does when it holds a control of that name: it is no handler and an assignment to it holds nothing. */
  shadow (type: string, value: unknown): void {
    Object.defineProperty(this, `on${type}`, { configurable: true, get: () => value, set: () => { this.stray.push(type) } })
  }
  /**
   * A listener is added once for one function and flag, and the flag is kept for the window's own listeners at an event fired at the document (`heard`): an element's listeners
   * run in the order they were added whatever their flag, which no file of the stand adds for the capture phase.
   */
  addEventListener (type: string, listener: Listener, options?: Options): void {
    const capture = captureOf(options)
    if (this.listeners.get(type)?.some((slot) => !slot.property && slot.call === listener && slot.capture === capture) === true) return
    this.add(type, { call: listener, removed: false, capture, property: false })
  }
  removeEventListener (type: string, listener: Listener, options?: Options): void {
    const gone = this.listeners.get(type)?.find((slot) => !slot.property && slot.call === listener && slot.capture === captureOf(options))
    if (gone === undefined) return
    gone.removed = true
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((slot) => slot !== gone))
  }
  /** How many listeners were added (`addEventListener`), of every type or of one: the handler properties are not counted. */
  listening (type?: string): number {
    return [...this.listeners].filter(([held]) => type === undefined || held === type).reduce((count, [, slots]) => count + slots.filter((slot) => !slot.property).length, 0)
  }
  /** What `document.open()` does to the window: the listeners that were added are erased, and the handler properties stay. */
  erase (): void {
    for (const [type, slots] of this.listeners) {
      for (const slot of slots) if (!slot.property) slot.removed = true
      this.listeners.set(type, slots.filter((slot) => slot.property))
    }
  }
  /** The window's own listeners of one phase for an event fired at the document: the capture listeners, or the others and the handler property. */
  heard (event: StandEvent, capture: boolean): void {
    for (const slot of [...this.listeners.get(event.type) ?? []]) if (!slot.removed && (capture ? slot.capture : !slot.capture)) slot.call.call(this, event)
  }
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
    const slot: Slot = { removed: false, call: () => undefined, capture: false, property: true }
    const entry = { call: value as Listener, slot }
    slot.call = function (this: Stand, event: StandEvent) {
      if (this.isWindow) windowResult(entry.call, this, event)
      else if (entry.call.call(this, event) === false) event.preventDefault()
    }
    this.handlers.set(type, entry)
    this.add(type, slot)
  }
  /**
   * The browser dispatching an event of `type` at this element: the document's capture listeners first, then the listeners of the element and, for an event that
   * goes up, of each element that holds it, each read when the event gets there, and last the document's listeners of the bubble phase. The event goes through the
   * elements that hold its target and, from a shadow root to its host, only when it is composed; an element that is not in the page, or in a tree the event does
   * not leave, passes nothing to the document. When the dispatch is done a `load` event has no target any more, as in Chromium; an `error` event keeps it.
   */
  dispatch (type: string, event: StandEvent = new StandEvent(type)): StandEvent {
    event.target = this
    const route: Place[] = []
    for (let place: Place | null = this; place !== null; place = place instanceof Stand ? place.parentNode : place instanceof StandRoot && event.composed ? place.host : null) route.push(place)
    const page = route.find((place): place is StandDocument => place instanceof StandDocument)
    event.passing(route, page)
    page?.capture(event)
    const path = event.bubbles ? route.filter((place): place is Stand => place instanceof Stand) : [this]
    for (const node of path) {
      event.passing(route, node)
      for (const slot of [...node.listeners.get(type) ?? []]) if (!slot.removed) slot.call.call(node, event)
    }
    event.passing(route, page)
    if (event.bubbles) page?.bubble(event)
    event.passing([], undefined)
    if (type === 'load') event.target = null
    return event
  }
}

/** A shadow tree: the elements an element holds apart from its children. Its parent is nothing, and an event reaches the host from it only when it is composed. */
export class StandRoot {
  readonly nodeType = 11
  readonly parentNode = null
  readonly host: Stand
  readonly mode: 'open' | 'closed'
  constructor (host: Stand, mode: 'open' | 'closed') {
    this.host = host
    this.mode = mode
  }
  /** Puts `child` last in the tree, taking it out of the place it was in: it is in the page when the host is, and no query of the document finds it. */
  append (child: Stand): Stand {
    child.leave()
    child.parentNode = this
    this.host.pageOf()?.connect(child)
    return child
  }
}

/** What a browser keeps of a listener on the document: its type, its function, whether it was added for the capture phase, and whether it is passive. */
interface Held {
  type: string
  call: Listener
  capture: boolean
  passive: boolean
}

/** The options a listener is added with: the capture flag, or an object that holds it and says whether the listener is passive. */
type Options = boolean | { capture?: boolean, passive?: boolean }

/** The elements of `roots` and of all they hold, in document order, that carry the marker `id` (any marker for `true`; none for undefined). */
function collect (roots: readonly Stand[], id: string | true | undefined, found: Stand[]): void {
  for (const element of roots) {
    work.scanned += 1
    if (id !== undefined && element.hasAttribute(MARKER) && (id === true || element.attributes.get(MARKER) === id)) found.push(element)
    collect(element.children, id, found)
  }
}

export class StandDocument {
  readonly nodeType = 9
  /** `loading` while the page is read, `interactive` when it has been and `DOMContentLoaded` is told, then `complete`. */
  readyState: 'loading' | 'interactive' | 'complete' = 'loading'
  /** The page's `<body>`, or its `<frameset>` when it has one: what `document.body` reads. Null until a case names it (`StandPage.element` with `body`). */
  body: Stand | null = null
  private listeners: Held[] = []
  /** The elements that stand at the top of the page, in order. */
  private readonly top: Stand[] = []
  /** The observers of the document and the microtasks of the page (`page-stand-watch.ts`). */
  readonly watch = new StandWatch()
  /** The window, which is in the path of an event fired at the document: the page that holds both says which it is (`StandPage`). */
  window: Stand | undefined
  /** `options` is the flag a listener is added with, or an object that holds it: a listener added without it never hears an event at its target's descendants. */
  addEventListener (type: string, listener: Listener, options?: Options): void {
    const capture = captureOf(options)
    if (this.listeners.some((one) => one.type === type && one.call === listener && one.capture === capture)) return
    this.listeners.push({ type, call: listener, capture, passive: typeof options === 'object' && options.passive === true })
  }
  removeEventListener (type: string, listener: Listener, options?: Options): void {
    this.listeners = this.listeners.filter((one) => !(one.type === type && one.call === listener && one.capture === captureOf(options)))
  }
  /** `document.open()`: every listener of the document and of the window is erased, and the page is being read again. The observers of the document stay. */
  open (): void {
    this.listeners = []
    this.window?.erase()
    this.readyState = 'loading'
  }
  /** How many listeners the document holds, of either phase. */
  held (): number { return this.listeners.length }
  /** Whether each listener of `type` is passive, in the order they were added. */
  passive (type: string): boolean[] { return this.listeners.filter((one) => one.type === type).map((one) => one.passive) }
  /** The capture listeners of an event that passes on its way to its target, in the order they were added; one removed meanwhile is not run. */
  capture (event: StandEvent): void { this.run(event, true) }
  /** The listeners of the bubble phase of an event that has gone up through the elements. */
  bubble (event: StandEvent): void { this.run(event, false) }
  /** An event at the document itself, as `readystatechange` and `DOMContentLoaded` are (`deliver`). */
  fire (type: string): void { this.deliver(new StandEvent(type)) }
  /** An event a script makes and dispatches at the document (`deliver`). */
  dispatchEvent (event: { type: string }): boolean {
    this.deliver(event as StandEvent)
    return true
  }
  /**
   * An event fired at the document, as a browser runs it: the window is in its path unless it is a `load`, so the window's capture listeners run first, then the document's own,
   * those of the capture phase before the others (at its target a browser runs the capture listeners first), and last, for an event that bubbles, the window's others.
   */
  private deliver (event: StandEvent): void {
    const view = event.type === 'load' ? undefined : this.window
    view?.heard(event, true)
    this.run(event, true)
    this.run(event, false)
    if (event.bubbles) view?.heard(event, false)
  }
  private run (event: StandEvent, capture: boolean): void {
    for (const one of this.listeners.filter((held) => held.type === event.type && held.capture === capture)) {
      if (this.listeners.includes(one)) one.call.call(this as unknown as Stand, event)
    }
  }
  /** An element that carries the marker `id`, as the page's `onorivon` attribute makes it; several may share one (a clone keeps its attributes). */
  mark (id: number | string, element: Stand): Stand {
    element.attributes.set(MARKER, String(id))
    return this.connect(element)
  }
  /** Puts an element, and what it holds, in the page: its events pass the document from now on, and the observers are told of it, unless it stands in a shadow tree. Putting it in twice changes nothing. */
  connect (element: Stand): Stand {
    if (element.isConnected) return element
    this.join(element)
    if (element.inShadow()) return element
    if (element.parentNode === this) this.top.push(element)
    this.watch.added(element)
    return element
  }
  private join (element: Stand): void {
    element.joinPage(this)
    for (const child of element.children) this.join(child)
  }
  /** An element that moved from the top of the page into another element. */
  release (element: Stand): void {
    const at = this.top.indexOf(element)
    if (at >= 0) this.top.splice(at, 1)
  }
  /** The marked elements of the page in document order, the ones in a shadow tree left out: those of one marker for a selector that names it, every marked one for a selector that does not. */
  querySelectorAll (selector: string): Stand[] {
    const found: Stand[] = []
    collect(this.top, markerOfSelector(selector), found)
    return found
  }
  /** A `MutationObserver` of this document, as a page's global scope holds it. */
  get MutationObserver (): StandWatch['MutationObserver'] { return this.watch.MutationObserver }
  /** What the browser does before a script of the page runs: each observer is told of what was added since it was last told. */
  checkpoint (): void { this.watch.checkpoint() }
  /** What the browser does when a script ends: the microtasks run, the observers' among them when the script added anything. */
  drain (): void { this.watch.drain() }
}

const captureOf = (options: Options | undefined): boolean => (typeof options === 'object' ? options.capture === true : options === true)
