import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'

// The gate's tests run the bytes a site serves: gate/core.js, in a realm that holds only a fake document, so a member the
// script starts to rely on fails here and not in a visitor's browser.

export const CORE_FILE = join(import.meta.dirname, '..', 'gate', 'core.js')
export const CORE_SOURCE = readFileSync(CORE_FILE, 'utf8')
export const TAKE_EVENT = 'orivon-gate:core'

export type Mode = 'page' | 'card' | 'off'
export type Remembered = 'continue' | 'closed'
export type State = 'idle' | 'opening' | 'opened' | 'not-installed' | 'unsure' | 'downloading'
export type Effect = 'open' | 'download' | 'continue'

export interface Where { protocol?: string, hostname: string, pathname: string, search: string, hash: string }
/** `title`, `description`, `icon` and `background` are there only when the tag gives them, the two pictures as file names beside the script. */
export interface Config { mode: Mode, address: string, mount: string, wait?: true, title?: string, description?: string, icon?: string, background?: string }
/** `wait`: the tag says the site waits for its permissions in Orivon; `node`: the page has Node's `process`. */
export interface Facts { framed: boolean, inOrivon: boolean, mode: string, state: string | undefined, wait?: boolean, node?: boolean }
export interface Action { id: 'open' | 'again' | 'download' | 'copy' | 'continue', label: string, disabled: boolean }
/** `note` is what goes under the controls: said only while Continue in this browser is offered. */
export interface View { heading: string, line: string, hint: string, actions: Action[], note: string }
export interface ViewFacts { link: string | undefined, name: string, phone?: boolean, copied?: boolean, wait?: boolean, local?: boolean }
export interface Event { type: string, focused?: boolean, row?: string }
export interface Env {
  set: (fn: () => void, ms: number) => unknown
  clear: (timer: unknown) => void
  focused: () => boolean
  row: string
  changed: (state: State) => void
  perform: (effect: Effect) => void
}
export interface MemoryEnv {
  storage: () => { getItem: (key: string) => string | null, setItem: (key: string, value: string) => void }
  history: { state: unknown, replaceState: (state: unknown, title: string) => void }
  mount: string
}

export interface Core {
  WAIT_MS: number
  LINK: string
  DOWNLOAD: string
  INSTALLERS: string
  WORDS: Record<string, string | ((name: string) => string)>
  inOrivon: (win: unknown) => boolean
  isFramed: (win: unknown) => boolean
  configOf: (data: unknown) => Config
  decide: (facts: Facts) => 'none' | 'page' | 'card' | 'wait'
  targetOf: (location: Where, config: Partial<Config>) => string | undefined
  mountOf: (location: Where, config: Partial<Config>) => string
  isLocal: (location: Partial<Where> | undefined) => boolean
  nameOf: (target: string) => string
  linkFor: (target: string) => string | undefined
  downloadFor: (link: string | undefined) => string
  systemOf: (device: { mobile?: boolean, agent?: string, platform?: string, touch?: number }) => 'phone' | 'windows' | 'mac' | 'linux' | 'unknown'
  installerFor: (system: string, arch?: string) => string | undefined
  reduce: (state: string, event: Event) => { state: State, effect?: Effect }
  createMachine: (env: Env) => { send: (type: string) => void, readonly state: State }
  viewOf: (state: string, facts: ViewFacts) => View
  createMemory: (env: MemoryEnv) => { read: () => Remembered | undefined, write: (value: Remembered) => boolean }
}

export interface Script {
  /** The globals of the page's realm before and after the script ran. */
  before: string[]
  after: string[]
  /** How many listeners the fake document holds for the hand-off event. */
  listeners: () => number
  /** What the second script does: asks for the core. Undefined when nothing answers. */
  take: () => Core | undefined
  /** Sends the hand-off event with whatever it should carry as its detail. */
  dispatch: (detail: unknown) => void
}

/** Runs `source` (the served file by default) in a fresh realm that holds a fake document and nothing else. */
export function loadScript (source: string = CORE_SOURCE): Script {
  const listeners = new Map<string, Array<(event: unknown) => void>>()
  const document = {
    addEventListener: (type: string, listener: (event: unknown) => void) => { listeners.set(type, [...(listeners.get(type) ?? []), listener]) },
    removeEventListener: (type: string, listener: (event: unknown) => void) => { listeners.set(type, (listeners.get(type) ?? []).filter((one) => one !== listener)) },
    dispatchEvent: (event: { type: string }) => { for (const listener of [...(listeners.get(event.type) ?? [])]) listener(event); return true }
  }
  const sandbox: Record<string, unknown> = { document }
  const before = Object.keys(sandbox)
  vm.runInContext(source, vm.createContext(sandbox))
  return {
    before,
    after: Object.keys(sandbox),
    listeners: () => (listeners.get(TAKE_EVENT) ?? []).length,
    take: () => {
      const detail: { core?: Core } = {}
      document.dispatchEvent({ type: TAKE_EVENT, detail } as { type: string })
      return detail.core
    },
    dispatch: (detail) => { document.dispatchEvent({ type: TAKE_EVENT, detail } as { type: string }) }
  }
}

/** The core, taken as the second script takes it. */
export function loadCore (source: string = CORE_SOURCE): Core {
  const core = loadScript(source).take()
  if (core === undefined) throw new Error('the script handed nothing over')
  return core
}

let shared: Core | undefined

/** The served core, loaded once: its functions hold no state, so tests share it. */
export function sharedCore (): Core {
  shared ??= loadCore()
  return shared
}

export const CID = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi'
export const KEY = 'k51qzi5uqu5dm0v7zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz'

/** A location as `window.location` reports one: the parts of an address, already percent-encoded by the URL parser. */
export function at (address: string): Where {
  const url = new URL(address)
  return { protocol: url.protocol, hostname: url.hostname, pathname: url.pathname, search: url.search, hash: url.hash }
}

/** `text` with the character at each of `positions` written as the escape of its code, as an address that a gateway keeps as it was sent spells a name. */
export function escaped (text: string, positions: number[], upper = false): string {
  return [...text].map((char, index) => {
    if (!positions.includes(index)) return char
    const hex = char.charCodeAt(0).toString(16).padStart(2, '0')
    return `%${upper ? hex.toUpperCase() : hex}`
  }).join('')
}
