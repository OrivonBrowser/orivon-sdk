import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { vi } from 'vitest'
import { CORE_SOURCE } from './gate-harness.ts'

// A fake page for the gate's second script: just the parts of a document, a window and a shadow root that gate.js touches, so a
// member the script starts to rely on fails here and not in a visitor's browser. It runs the served files as they are, in a realm
// that holds nothing else. Real browsers are the next step's tests.

export const GATE_FILE = join(import.meta.dirname, '..', 'gate', 'gate.js')
export const GATE_SOURCE = readFileSync(GATE_FILE, 'utf8')
export const SCRIPT_SRC = 'https://example.com/orivon/gate/gate.js'
export const MARK_SRC = 'https://example.com/orivon/gate/orivon-mark.png'
export const SHEET_SRC = 'https://example.com/orivon/gate/gate.css'

type Listener = (event: FakeEvent) => void

export class FakeEvent {
  readonly type: string
  readonly detail: unknown
  target: unknown = null
  defaultPrevented = false
  constructor (type: string, init?: { detail?: unknown }) {
    this.type = type
    this.detail = init?.detail
  }
  preventDefault (): void { this.defaultPrevented = true }
}

/** What the page did that a test asserts on, in the order it happened. */
export interface World {
  log: string[]
  /** An error that reached the browser from a listener: what the gate guards against. */
  errors: unknown[]
  navigations: Array<{ href: string, rel: string | null, referrerpolicy: string | null }>
  reloads: number
  copied: string[]
  stored: Map<string, string>
  replaced: unknown[]
  /** The names of the Trusted Types policies the page's scripts made. */
  policies: string[]
  document: FakeDocument
  focused: FakeElement | null
  hasFocus: boolean
  options: PageOptions
}

class Target {
  private readonly listeners = new Map<string, Array<{ fn: Listener, once: boolean }>>()
  protected readonly world: World
  constructor (world: World) { this.world = world }
  addEventListener (type: string, fn: Listener, options?: { once?: boolean }): void {
    // The first script's own wait for the hand-off is not something the page did.
    if ((this.label() === 'window' || this.label() === 'document') && type !== 'orivon-gate:core') this.world.log.push(`listen:${this.label()}:${type}`)
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), { fn, once: options?.once === true }])
  }
  removeEventListener (type: string, fn: Listener): void { this.listeners.set(type, (this.listeners.get(type) ?? []).filter((one) => one.fn !== fn)) }
  /** Every listener runs, as in a browser, and one that throws is reported and does not stop the others. */
  dispatchEvent (event: FakeEvent): boolean {
    event.target ??= this
    for (const one of [...(this.listeners.get(event.type) ?? [])]) {
      if (one.once) this.removeEventListener(event.type, one.fn)
      try { one.fn(event) } catch (error) { this.world.errors.push(error) }
    }
    return !event.defaultPrevented
  }
  listenerCount (type: string): number { return (this.listeners.get(type) ?? []).length }
  protected label (): string { return 'target' }
}

class FakeWindowTarget extends Target {
  protected override label (): string { return 'window' }
}

export class FakeElement extends Target {
  readonly tag: string
  readonly attrs = new Map<string, string>()
  children: FakeElement[] = []
  parent: FakeElement | null = null
  text = ''
  value = ''
  /** The whole value is selected. */
  selected = false
  /** The direction the selection was made in, `none` for `select()`. */
  direction = 'none'
  /** How far an input is scrolled sideways; a selection that ends at the end of a long value leaves it there, as an engine does. */
  scrollLeft = 0
  shadow: FakeShadow | null = null
  dataset: Record<string, string> = {}
  src = ''
  constructor (tag: string, world: World) {
    super(world)
    this.tag = tag
  }
  protected override label (): string { return this.tag }
  setAttribute (name: string, value: string): void { this.attrs.set(name, String(value)) }
  getAttribute (name: string): string | null { return this.attrs.get(name) ?? null }
  removeAttribute (name: string): void { this.attrs.delete(name) }
  get textContent (): string { return this.text + this.children.map((child) => child.textContent).join('') }
  set textContent (value: string) {
    for (const child of this.children) child.parent = null
    this.children = []
    this.text = value
  }
  append (...nodes: FakeElement[]): void {
    if (this.tag === 'html' || this.tag === 'head') this.world.log.push(`insert:${nodes.map((node) => node.tag).join(',')}`)
    if (this.world.options.appendThrows === true && this.tag === 'html') throw new Error('HierarchyRequestError')
    if (this.world.options.showThrows === true && this instanceof FakeShadow && nodes.some((node) => node.tag === 'main' || node.tag === 'aside')) throw new Error('QuotaExceededError')
    for (const node of nodes) {
      node.remove()
      node.parent = this
      this.children.push(node)
    }
  }
  replaceChildren (...nodes: FakeElement[]): void {
    for (const child of [...this.children]) child.remove()
    this.append(...nodes)
  }
  remove (): void {
    if (this.parent === null) return
    this.parent.children = this.parent.children.filter((child) => child !== this)
    this.parent = null
    if (this.world.focused !== null && this.contains(this.world.focused)) this.world.focused = null
  }
  contains (node: FakeElement | null): boolean {
    for (let at = node; at !== null; at = at.parent) if (at === this) return true
    return false
  }
  get isConnected (): boolean {
    for (let at: FakeElement | null = this; at !== null; at = at.parent ?? (at instanceof FakeShadow ? at.host : null)) {
      if (at === this.world.document.documentElement) return true
    }
    return false
  }
  attachShadow (init: { mode: string }): FakeShadow {
    if (this.world.options.attachShadowThrows === true) throw new Error('NotSupportedError')
    if (init.mode !== 'open') throw new Error('the gate leaves its shadow root open')
    this.shadow = new FakeShadow(this, this.world)
    return this.shadow
  }
  get shadowRoot (): FakeShadow | null { return this.shadow }
  focus (): void { if (this.isConnected) this.world.focused = this }
  select (): void { this.selected = true; this.scrollLeft = this.value.length }
  setSelectionRange (start: number, end: number, direction = 'none'): void { this.selected = start === 0 && end === this.value.length; this.direction = direction }
  /** A click runs the listeners, and then the link's own navigation unless one prevented it, as a browser does, even for a link taken out of the page meanwhile. */
  click (): void {
    const event = new FakeEvent('click')
    this.dispatchEvent(event)
    const href = this.getAttribute('href')
    if (!event.defaultPrevented && this.tag === 'a' && href !== null) this.world.navigations.push({ href, rel: this.getAttribute('rel'), referrerpolicy: this.getAttribute('referrerpolicy') })
  }
  /** This element and everything under it, in tree order, not crossing into a shadow root. */
  descendants (): FakeElement[] { return [this, ...this.children.flatMap((child) => child.descendants())] }
  find (test: (node: FakeElement) => boolean): FakeElement | undefined { return this.descendants().find(test) }
}

export class FakeShadow extends FakeElement {
  readonly host: FakeElement
  constructor (host: FakeElement, world: World) {
    super('#shadow-root', world)
    this.host = host
  }
  get activeElement (): FakeElement | null { const at = this.world.focused; return at !== null && this.contains(at) ? at : null }
}

export class FakeDocument extends Target {
  readonly documentElement: FakeElement
  readonly head: FakeElement
  readonly body: FakeElement
  readyState = 'loading'
  visibilityState = 'visible'
  currentScript: FakeElement | null = null
  constructor (world: World) {
    super(world)
    this.documentElement = new FakeElement('html', world)
    this.head = new FakeElement('head', world)
    this.body = new FakeElement('body', world)
    this.documentElement.children = [this.head, this.body]
    this.head.parent = this.documentElement
    this.body.parent = this.documentElement
  }
  protected override label (): string { return 'document' }
  set title (_value: string) { this.world.log.push('title') }
  get title (): string { return '' }
  createElement (tag: string): FakeElement { return new FakeElement(tag.toLowerCase(), this.world) }
  hasFocus (): boolean { return this.world.hasFocus }
  write (input: string | { trusted: string }): void {
    const { options } = this.world
    if (options.writeThrows === true || (options.trustedTypes !== undefined && options.trustedTypes !== 'available' && typeof input === 'string')) throw new TypeError('This document requires TrustedHTML assignment')
    const text = typeof input === 'string' ? input : input.trusted
    this.world.log.push('write')
    // A <plaintext> tag turns the rest of the document into text; the page then holds this element and nothing the site wrote.
    if (text === '<plaintext>') this.body.append(this.createElement('plaintext'))
  }
  querySelector (selector: string): FakeElement | null {
    const meta = /^meta\[name="([^"]+)"\]$/.exec(selector)
    const found = this.documentElement.find((node) => (meta === null ? node.tag === selector : node.tag === 'meta' && node.getAttribute('name') === meta[1]))
    return found ?? null
  }
}

export interface PageOptions {
  /** The address of the page, `https://example.com/` unless given. */
  address?: string
  /** The data attributes of the gate's script tag. */
  data?: Record<string, string>
  inOrivon?: boolean
  framed?: boolean
  /** What session storage does: works (the default), throws on access, or is absent. */
  storage?: 'works' | 'throws'
  /** What session storage already holds. */
  stored?: Record<string, string>
  historyState?: unknown
  historyRefuses?: boolean
  userAgent?: string
  mobile?: boolean
  clipboard?: 'works' | 'refused' | 'throws' | 'absent'
  writeThrows?: boolean
  /** Whether the page has Trusted Types: `available` where it does not require them, `required` where a write needs TrustedHTML, and `allow-list` where it also names the policies that may be made, the gate's not among them. */
  trustedTypes?: 'available' | 'required' | 'allow-list'
  attachShadowThrows?: boolean
  appendThrows?: boolean
  navigatorThrows?: boolean
  locationThrows?: boolean
  customEventThrows?: boolean
  /** Placing the page or the card in the shadow root throws, as it would if the browser refused it after the site was held. */
  showThrows?: boolean
  readyState?: string
  hasFocus?: boolean
  viewport?: boolean
  coreSource?: string
  gateSource?: string
  /** Leave out the first script, as a page that lost it. */
  noCore?: boolean
  /** Load the second script twice, as a page that carries its tag twice does. */
  twice?: boolean
}

export interface Control { id: string | null, tag: string, text: string, href: string | null, rel: string | null, referrerpolicy: string | null, disabled: boolean, className: string | null }

export interface Page {
  world: World
  document: FakeDocument
  window: Record<string, unknown>
  /** The gate's host element in the document, if it was inserted. */
  host: () => FakeElement | undefined
  root: () => FakeShadow | undefined
  /** The page or the card, once it is shown. */
  box: () => FakeElement | undefined
  controls: () => Control[]
  status: () => { line: string, hint: string }
  /** Every element of the shadow root. */
  all: () => FakeElement[]
  /** The stylesheet, loaded or failed, as a browser reports it some time after the gate asked for it. */
  settle: (outcome?: 'load' | 'error') => void
  /** Runs the timers due now, which is one millisecond on: a timer set inside a timer waits that long, as the gate's drawing of a change does after the click that caused it. */
  flush: () => void
  windowEvent: (type: string) => void
  hide: () => void
  /** The globals the scripts added to the window: none. */
  leftBehind: string[]
}

/** Runs the first script and then the second in a fresh page. Fake timers are the test's to install (`vi.useFakeTimers()`). */
export function loadPage (options: PageOptions = {}): Page {
  const world = { log: [], errors: [], navigations: [], reloads: 0, copied: [], stored: new Map(Object.entries(options.stored ?? {})), replaced: [], policies: [], focused: null, hasFocus: options.hasFocus ?? true, options } as unknown as World
  const document = new FakeDocument(world)
  world.document = document
  document.readyState = options.readyState ?? 'loading'
  if (options.viewport === true) {
    const meta = document.createElement('meta')
    meta.setAttribute('name', 'viewport')
    document.head.children.push(meta)
    meta.parent = document.head
  }
  const url = new URL(options.address ?? 'https://example.com/')
  const windowListeners = new FakeWindowTarget(world)
  const sandbox: Record<string, unknown> = {
    document,
    URL,
    CustomEvent: options.customEventThrows === true ? class { constructor () { throw new Error('CustomEvent is gone') } } : FakeEvent,
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (timer: ReturnType<typeof setTimeout>) => { clearTimeout(timer) },
    history: {
      get state (): unknown { return world.replaced.length > 0 ? world.replaced.at(-1) : (options.historyState ?? null) },
      replaceState: (state: unknown) => { if (options.historyRefuses === true) throw new Error('SecurityError'); world.replaced.push(state) }
    },
    navigator: {
      get userAgent (): string {
        if (options.navigatorThrows === true) throw new Error('navigator is gone')
        return options.userAgent ?? 'Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/150.0'
      },
      userAgentData: options.mobile === undefined ? undefined : { mobile: options.mobile },
      clipboard: options.clipboard === 'absent' ? undefined : {
        writeText: (text: string) => {
          if (options.clipboard === 'throws') throw new Error('NotAllowedError')
          if (options.clipboard === 'refused') return Promise.reject(new Error('NotAllowedError'))
          world.copied.push(text)
          return Promise.resolve()
        }
      }
    },
    addEventListener: (type: string, fn: Listener) => { windowListeners.addEventListener(type, fn) },
    removeEventListener: (type: string, fn: Listener) => { windowListeners.removeEventListener(type, fn) },
    dispatchEvent: (event: FakeEvent) => windowListeners.dispatchEvent(event),
    stop: () => { world.log.push('stop') }
  }
  if (options.trustedTypes !== undefined) {
    sandbox['trustedTypes'] = {
      createPolicy: (name: string, rules: { createHTML: (text: string) => string }) => {
        if (options.trustedTypes === 'allow-list') throw new TypeError(`Policy "${name}" disallowed`)
        world.policies.push(name)
        return { createHTML: (text: string) => ({ trusted: rules.createHTML(text) }) }
      }
    }
  }
  // The window is the realm's own global, as in a browser; an Orivon tab has `orivon`, and a frame has another `top`.
  // A getter that throws is read as undefined by the realm, so a location that cannot be read is one whose parts throw.
  const place = {
    get hostname (): string { if (options.locationThrows === true) throw new Error('SecurityError'); return url.hostname },
    pathname: url.pathname, search: url.search, hash: url.hash, href: url.href, reload: () => { world.reloads += 1 }
  }
  sandbox['location'] = place
  sandbox['window'] = sandbox
  sandbox['self'] = sandbox
  sandbox['top'] = options.framed === true ? {} : sandbox
  if (options.inOrivon === true) sandbox['orivon'] = { version: 1 }
  const blocked = (): never => { throw new Error('SecurityError: the document is sandboxed') }
  sandbox['sessionStorage'] = options.storage === 'throws'
    ? { getItem: blocked, setItem: blocked }
    : { getItem: (key: string) => world.stored.get(key) ?? null, setItem: (key: string, value: string) => { world.stored.set(key, value) } }
  const before = Object.keys(sandbox)
  const script = document.createElement('script')
  script.src = SCRIPT_SRC
  script.dataset = { ...(options.data ?? {}) }
  const context = vm.createContext(sandbox)
  if (options.noCore !== true) vm.runInContext(options.coreSource ?? CORE_SOURCE, context)
  document.currentScript = script
  vm.runInContext(options.gateSource ?? GATE_SOURCE, context)
  if (options.twice === true) vm.runInContext(options.gateSource ?? GATE_SOURCE, context)
  document.currentScript = null
  const leftBehind = Object.keys(sandbox).filter((key) => !before.includes(key))

  const host = (): FakeElement | undefined => document.documentElement.children.find((child) => child.tag === 'orivon-gate')
  const root = (): FakeShadow | undefined => host()?.shadow ?? undefined
  const all = (): FakeElement[] => root()?.descendants().slice(1) ?? []
  const box = (): FakeElement | undefined => all().find((node) => node.tag === 'main' || node.tag === 'aside')
  return {
    world,
    document,
    window: sandbox,
    leftBehind,
    host,
    root,
    box,
    all,
    controls: () => (all().find((node) => node.getAttribute('class') === 'actions')?.children ?? []).map((node) => ({
      id: node.getAttribute('data-id'),
      tag: node.tag,
      text: node.textContent,
      href: node.getAttribute('href'),
      rel: node.getAttribute('rel'),
      referrerpolicy: node.getAttribute('referrerpolicy'),
      disabled: node.getAttribute('aria-disabled') === 'true',
      className: node.getAttribute('class')
    })),
    status: () => {
      const region = all().find((node) => node.getAttribute('role') === 'status')
      return { line: region?.children.find((node) => node.getAttribute('class') === 'line')?.textContent ?? '', hint: region?.children.find((node) => node.getAttribute('class') === 'hint')?.textContent ?? '' }
    },
    settle: (outcome = 'load') => {
      for (const link of all().filter((node) => node.tag === 'link' && node.getAttribute('rel') === 'stylesheet')) link.dispatchEvent(new FakeEvent(outcome))
    },
    flush: () => { vi.advanceTimersByTime(1) },
    windowEvent: (type) => { windowListeners.dispatchEvent(new FakeEvent(type)) },
    hide: () => { document.visibilityState = 'hidden'; document.dispatchEvent(new FakeEvent('visibilitychange')) }
  }
}

/** The element of the shadow root that has `data-id`, as a visitor would press it. */
export function pressable (page: Page, id: string): FakeElement {
  const node = page.all().find((one) => one.getAttribute('data-id') === id)
  if (node === undefined) throw new Error(`no control ${id}`)
  return node
}
