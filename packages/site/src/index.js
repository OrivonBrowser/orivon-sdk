// orivon-site 0.12.0 (MIT): what a Web3site's page imports to work with window.orivon.
// One plain file with no imports and no build step, so a site may copy it. It needs no window, which makes it safe to import where there
// is none (server rendering, a prerender step, a unit test): the only global it reads when it is loaded is `globalThis.orivon`, for the
// export `orivon`, and every other global waits until a function is called.

/** @typedef {import('orivon-contracts').Orivon} Orivon */
/** @typedef {import('orivon-contracts').Grant} Grant */
/** @typedef {import('orivon-contracts').CapabilityRequest} CapabilityRequest */
/** @typedef {import('orivon-contracts').OrivonErrorCode} OrivonErrorCode */
/** @typedef {'absent' | 'unregistered' | 'registered' | 'refused'} SiteState */
/** @typedef {{ readonly loaded: boolean, readonly grants: readonly Grant[] }} GrantsSnapshot */

// The `platformCode` of a `limit` that is a spent daily budget, from the contracts' BUDGET_REASON; tests/errors.test.ts holds the two equal.
const BUDGET_REASON = 'budget'
// The browser holds this many links for a page that is not listening yet (`MAX_HELD` in its preload); the module keeps as many.
const KEEP_LINKS = 16
const DEFAULT_RETRIES = 3
const MAX_RETRIES = 10
const DEFAULT_DELAY_MS = 1000
const MAX_DELAY_MS = 30_000

/** @type {Readonly<Record<OrivonErrorCode, string>>} */
const WORDS = {
  denied: 'Orivon did not allow this: the site has no permission for it, and you can change what it may do in Settings, Web3sites.',
  revoked: 'The permission this was using has been taken back, so it stopped.',
  unreachable: 'Orivon could not reach the other side: it refused, there is no route to it, or its name did not resolve.',
  timeout: 'This took too long, so Orivon stopped waiting for it.',
  reset: 'The other side ended the connection abruptly.',
  closed: 'This was already closed, or it was cancelled before it finished.',
  limit: 'Orivon is holding this site back because it asked for too much too quickly, so try again in a moment.',
  invalid: 'Orivon refused this because the request was not valid.',
  notFound: 'That file or folder does not exist.',
  exists: 'That file or folder already exists.',
  internal: 'Something went wrong inside Orivon, so try again, and report it at orivon://report if it keeps happening.',
  unavailable: 'This is not available on this computer right now, and it may work later.'
}
const BUDGET_WORDS = 'This site has used its limit for today, which starts again tomorrow or can be raised in Settings, Web3sites.'

const ignore = () => undefined

/**
 * A field of a failure, read the way the page receives one: an `Error` or a plain object. Never throws.
 * @param {unknown} error
 * @param {string} name
 */
function field (error, name) {
  try {
    const value = typeof error === 'object' && error !== null ? /** @type {Record<string, unknown>} */ (error)[name] : undefined
    return typeof value === 'string' ? value : undefined
  } catch {
    return undefined
  }
}

/**
 * The `window.orivon` the browser gave this page, or null: in Chrome, in a frame (Orivon gives it to the top frame only), in a
 * server-rendering pass, in a unit test. The test is the one every Orivon tab passes: an object with a numeric `version`.
 * @returns {Orivon | null}
 */
export function getOrivon () {
  const found = /** @type {{ orivon?: unknown }} */ (globalThis).orivon
  if (typeof found !== 'object' || found === null || typeof (/** @type {{ version?: unknown }} */ (found)).version !== 'number') return null
  return /** @type {Orivon} */ (found)
}

/**
 * Whether this page is open in Orivon: `getOrivon() !== null`. False in Chrome, in a frame, in a server-rendering pass, in a unit
 * test and in the main process of an Electron app, which has no window to hold `orivon`; so code that must work in more than one of
 * them asks here before it calls `window.orivon`.
 * @returns {boolean}
 */
export function isOrivon () {
  return getOrivon() !== null
}

/**
 * Which of four things this page is to the browser. `absent`: there is no `orivon`. `registered`: the browser knows this site's
 * manifest. `unregistered`: it does not (a website, a Web3site not yet added): it rejects `app.manifest()` as `internal`. `refused`:
 * it rejects as `denied`, which is the fail-closed surface it falls back to, or a document it will not speak for. Any other failure
 * (a `timeout`, a `limit` that outlasts the retries) is thrown, since no state describes it.
 * @returns {Promise<SiteState>}
 */
export async function siteState () {
  const orivon = getOrivon()
  if (orivon === null) return 'absent'
  try {
    await retryOnLimit(() => orivon.app.manifest())
    return 'registered'
  } catch (error) {
    const code = field(error, 'code')
    if (code === 'denied') return 'refused'
    if (code === 'internal') return 'unregistered'
    throw error
  }
}

/** One sentence for a failure of `orivon.*`, in the browser's words: the code it carries, or `internal` for anything that carries none. @param {unknown} error */
export function explain (error) {
  const code = field(error, 'code')
  if (code === 'limit' && field(error, 'platformCode') === BUDGET_REASON) return { code: /** @type {OrivonErrorCode} */ (code), words: BUDGET_WORDS }
  if (code !== undefined && Object.hasOwn(WORDS, code)) return { code: /** @type {OrivonErrorCode} */ (code), words: WORDS[/** @type {OrivonErrorCode} */ (code)] }
  return { code: /** @type {OrivonErrorCode} */ ('internal'), words: WORDS.internal }
}

/**
 * Waits for `ms`, or rejects with the reason of `signal` as soon as it aborts.
 * @param {number} ms
 * @param {AbortSignal | undefined} signal
 */
function pause (ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) return reject(signal.reason)
    const onAbort = () => { clearTimeout(timer); reject(signal?.reason) }
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(undefined) }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Runs `fn(attempt)`. When it fails with a `limit` (the page called too often) it waits, twice as long each time, and runs it again,
 * at most `retries` more times (3 by default, never over 10), and then throws the last failure. A spent daily budget is never run
 * again, since waiting does not fix it, and nor is any other failure. `signal` ends the waiting and the attempts with its reason.
 * @template T
 * @param {(attempt: number) => T | Promise<T>} fn
 * @param {{ retries?: number, delayMs?: number, signal?: AbortSignal }} [options] `delayMs` is the first wait, 1000 by default
 * @returns {Promise<T>}
 */
export async function retryOnLimit (fn, options = {}) {
  const { signal } = options
  const retries = Number.isInteger(options.retries) && /** @type {number} */ (options.retries) >= 0 ? Math.min(/** @type {number} */ (options.retries), MAX_RETRIES) : DEFAULT_RETRIES
  const delayMs = typeof options.delayMs === 'number' && options.delayMs >= 0 ? options.delayMs : DEFAULT_DELAY_MS
  for (let attempt = 0; ; attempt += 1) {
    signal?.throwIfAborted()
    try {
      return await fn(attempt)
    } catch (error) {
      if (field(error, 'code') !== 'limit' || field(error, 'platformCode') === BUDGET_REASON || attempt >= retries) throw error
    }
    await pause(Math.min(delayMs * 2 ** attempt, MAX_DELAY_MS), signal)
  }
}

/**
 * @param {unknown} value a JSON-shaped value, written with its keys in order, so that two equal lists give one text
 * @returns {string}
 */
function canonical (value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (typeof value === 'object' && value !== null) {
    const record = /** @type {Record<string, unknown>} */ (value)
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** @type {GrantsSnapshot} */
let snapshot = Object.freeze({ loaded: false, grants: Object.freeze(/** @type {Grant[]} */ ([])) })
let snapshotKey = ''
let reads = 0
/** @type {Set<{ listener: () => void }>} */
const subscribers = new Set()
/** @type {(() => void) | null} */
let stopWatching = null

/** Calls a listener the way the browser calls a page's: a listener that throws costs the others nothing. @param {() => void} listener */
function tell (listener) {
  try { listener() } catch (error) { console.error('[orivon/site] a listener threw', error) }
}

/** @param {readonly Grant[]} list what the browser holds now: a new snapshot, and the listeners told, only when it differs from the last */
function settle (list) {
  const key = canonical(list)
  if (snapshot.loaded && key === snapshotKey) return
  snapshotKey = key
  snapshot = Object.freeze({ loaded: true, grants: Object.freeze([...list]) })
  registerAgain()
  for (const entry of [...subscribers]) tell(entry.listener)
}

/**
 * Reads the grants again. Rejects when the browser rejects; the snapshot is then the one it was. A read that a newer one overtook
 * is dropped, so a slow answer never undoes a fresh one.
 * @returns {Promise<GrantsSnapshot>}
 */
async function refresh () {
  const orivon = getOrivon()
  if (orivon === null) return snapshot
  reads += 1
  const mine = reads
  const list = await retryOnLimit(() => orivon.app.grants())
  if (mine === reads) settle(Array.isArray(list) ? list : [])
  return snapshot
}

/** Starts following: the grants are read, and read again whenever the document becomes visible, since a grant can be changed in Settings. */
function follow () {
  const doc = /** @type {{ document?: Document }} */ (globalThis).document
  if (doc !== undefined && typeof doc.addEventListener === 'function') {
    const onVisible = () => { if (doc.visibilityState === 'visible') refresh().catch(ignore) }
    doc.addEventListener('visibilitychange', onVisible)
    stopWatching = () => { doc.removeEventListener('visibilitychange', onVisible) }
  }
  refresh().catch(ignore)
}

/**
 * What the browser has granted this site, as a store: `get` is the snapshot, whose identity changes only when its content does
 * (so `useSyncExternalStore` accepts it), `subscribe` follows it, `refresh` reads it again and `request` asks the browser to grant.
 */
export const grants = Object.freeze({
  /** @returns {GrantsSnapshot} `loaded` is false until the first read succeeds. */
  get () { return snapshot },
  /**
   * `listener` is called, with no argument, after each change. The first listener starts the following; the last one to leave stops it.
   * @param {() => void} listener
   * @returns {() => void} removes the listener
   */
  subscribe (listener) {
    if (typeof listener !== 'function') throw new TypeError('grants.subscribe needs a function')
    const entry = { listener }
    subscribers.add(entry)
    if (subscribers.size === 1) follow()
    return () => {
      if (!subscribers.delete(entry) || subscribers.size > 0) return
      stopWatching?.()
      stopWatching = null
    }
  },
  refresh,
  /**
   * Asks the browser for a capability, which may prompt the person, and then reads the grants again, whatever the answer was.
   * @param {CapabilityRequest} capability
   * @returns {Promise<boolean>} whether it is granted; false with no browser to ask
   */
  async request (capability) {
    const orivon = getOrivon()
    if (orivon === null) return false
    try {
      return await orivon.app.requestGrant(capability)
    } finally {
      await refresh().catch(ignore)
    }
  }
})

/** @type {string[]} */
const links = []
/** @type {Set<{ listener: (url: string) => void }>} */
const linkListeners = new Set()
/** @type {(() => void) | null} */
let stopBrowser = null

/** @param {string} url @param {{ listener: (url: string) => void }} entry */
function deliver (url, entry) {
  try { entry.listener(url) } catch (error) { console.error('[orivon/site] an onOpenUrl listener threw', error) }
}

/** @param {string} url a link the browser handed over: given to the listeners registered now, or, with none, kept for the first one added */
function arrive (url) {
  if (linkListeners.size === 0) {
    links.push(url)
    while (links.length > KEEP_LINKS) links.shift()
    return
  }
  for (const entry of [...linkListeners]) deliver(url, entry)
}

/**
 * Registers one listener of ours with the browser, or returns null when it refuses (the fail-closed surface throws, a document it
 * will not serve gets a rejected promise). Each is a new function: the browser holds its listeners in a set, so the same one twice is one.
 * @returns {(() => void) | null}
 */
function registerWithBrowser () {
  const orivon = getOrivon()
  if (orivon === null) return null
  try {
    const stop = /** @type {unknown} */ (orivon.app.onOpenUrl((url) => { arrive(url) }))
    if (typeof stop === 'function') return /** @type {() => void} */ (stop)
    Promise.resolve(stop).catch(ignore)
  } catch { /* the surface refuses: the next listener tries again */ }
  return null
}

/** The browser stops asking for links once it answers `denied`, which it does to a site that holds no grant, and starts again at the next listener: so a change of grants registers a new one. */
function registerAgain () {
  if (stopBrowser === null) return
  const next = registerWithBrowser()
  if (next === null) return
  const previous = stopBrowser
  stopBrowser = next
  try { previous() } catch { /* already gone */ }
}

/**
 * Hears each link the person sends to this site, once, as the browser's own listener does. A link that arrives while listeners are
 * registered goes to those and is not kept. One that arrives while none is registered (a page that is not listening yet, a component
 * that is unmounted) is kept, the last sixteen, and given to the first listener added, oldest first, and then dropped: a component
 * that mounts again does not hear it again. This registers with the browser once, since the browser gives its queued links to the
 * first listener only. With no browser to register with, the listener hears nothing and the returned function does nothing.
 * @param {(url: string) => void} listener
 * @returns {() => void} removes the listener
 */
export function onOpenUrl (listener) {
  if (typeof listener !== 'function') throw new TypeError('onOpenUrl needs a function')
  const entry = { listener }
  linkListeners.add(entry)
  for (const url of links.splice(0)) deliver(url, entry)
  stopBrowser ??= registerWithBrowser()
  return () => { linkListeners.delete(entry) }
}

// The objects of `orivon` and the functions each holds, as `orivon-contracts` declares them; tests/orivon-export.test.ts holds this list to its types.
const OBJECTS = {
  app: ['manifest', 'grants', 'requestGrant', 'onOpenUrl', 'requestSchemeHandler', 'isSchemeHandler', 'clientId', 'setProgress', 'openDevTools'],
  net: ['connect', 'connectSecure', 'listen', 'listenSecure', 'udpBind', 'lookup', 'resolve', 'localAddresses'],
  fs: ['readFile', 'writeFile', 'readFileSync', 'open', 'mkdir', 'readdir', 'stat', 'rm', 'rename', 'rmdir', 'chmod', 'utimes', 'userSelected'],
  id: ['publicKey', 'sign', 'requestIdentity'],
  web: ['openContext', 'setEmbedScript'],
  secrets: ['available', 'encrypt', 'decrypt'],
  trust: ['websiteScore', 'mark'],
  integrations: ['installed', 'install']
}
/** The functions of `orivon` itself. */
const FUNCTIONS = ['use', 'pay', 'fetch', 'getStandards', 'resolve', 'askCrypto', 'askAddress', 'askAddresses']
/** The functions that answer at once, where the others return a promise: outside Orivon they throw, and the others reject. */
const AT_ONCE = new Set(['app.onOpenUrl', 'fs.readFileSync'])

/**
 * The member at `path` of the browser's object when it is there by now, and otherwise the failure: a page that read the module before the
 * browser put `orivon` in it still reaches the browser, and a page outside Orivon is told in one sentence.
 * @param {string[]} path
 * @returns {(...args: unknown[]) => unknown}
 */
function member (path) {
  const last = /** @type {string} */ (path.at(-1))
  return (...args) => {
    const here = getOrivon()
    if (here !== null) {
      const holder = /** @type {Record<string, unknown>} */ (path.slice(0, -1).reduce((object, step) => /** @type {Record<string, unknown>} */ (object)[step], /** @type {unknown} */ (here)))
      return Reflect.apply(/** @type {Function} */ (holder[last]), holder, args)
    }
    const error = absent(path)
    if (AT_ONCE.has(path.join('.'))) throw error
    return Promise.reject(error)
  }
}

/** @param {string[]} path @returns {Error} what a member of `orivon` fails with in a page that is not in Orivon */
function absent (path) {
  return new Error(`orivon.${path.join('.')} needs Orivon, and this page is not running in it: isOrivon() tells whether it is.`)
}

/** @returns {Orivon} an object with the members `orivon` has, none of which can do anything: each says the page is not running in Orivon */
function standIn () {
  const stand = /** @type {Record<string, unknown>} */ ({})
  for (const name of FUNCTIONS) stand[name] = member([name])
  for (const [object, names] of Object.entries(OBJECTS)) {
    stand[object] = Object.fromEntries(names.map((name) => [name, member([object, name])]))
  }
  // The one member of an object that is a value, as `version` is of `orivon`: it answers from the browser or throws.
  Object.defineProperty(/** @type {object} */ (stand['app']), 'undeclaredResources', {
    get () {
      const here = getOrivon()
      if (here === null) throw absent(['app', 'undeclaredResources'])
      return here.app.undeclaredResources
    }
  })
  stand['site'] = stand['app']
  Object.defineProperty(stand, 'version', {
    get () {
      const here = getOrivon()
      if (here === null) throw absent(['version'])
      return here.version
    }
  })
  return /** @type {Orivon} */ (/** @type {unknown} */ (stand))
}

/** @returns {Orivon} the browser's object when it is in the page as the module is read, and otherwise the stand-in */
function orivonOrStandIn () {
  return getOrivon() ?? standIn()
}

/**
 * The `orivon` of this page: `window.orivon` itself, when Orivon has put it there before this module is read, which it does before the
 * page's own scripts run; `orivon.site === orivon.app` and every other identity is the browser's. In any other place, in another browser, a
 * server render, a test with no fake, the main process of an Electron app, it is an object with the same members: each function rejects
 * (a function that answers at once throws) with one sentence that says the page is not running in Orivon and names `isOrivon()`, and `version`
 * throws it. A module read before Orivon put its object in the page gives the page that object's answer at each call instead.
 * @type {Orivon}
 */
export const orivon = /* @__PURE__ */ orivonOrStandIn()
