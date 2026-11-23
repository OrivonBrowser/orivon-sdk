// @orivon/integration 0.0.0 (MIT): the page runtime of an Orivon integration.
// One plain file with no imports, copied into a site as vendor/orivon-integration.js. Never edit the copy:
// `orivon-sdk doctor` compares it with the SDK's. Everything here is sugar over `window.orivonIntegration`.

/** @typedef {import('@orivon/contracts').IntegrationCallContext} IntegrationCallContext */
/** @typedef {import('@orivon/contracts').OrivonIntegrationHost} OrivonIntegrationHost */
/** @typedef {import('@orivon/contracts').OrivonAgentHost} OrivonAgentHost */
/** @typedef {import('@orivon/contracts').TunnelOpener} TunnelOpener */
/** @typedef {import('@orivon/contracts').UseOptions} UseOptions */
/** @typedef {import('@orivon/contracts').CodeHandle} CodeHandle */
/** @typedef {'invalid' | 'unavailable' | 'limit' | 'denied' | 'timeout'} RefusalCode */
/** @typedef {Record<string, (context: IntegrationCallContext, ...args: any[]) => unknown>} CodeFunctions */

/** @type {readonly RefusalCode[]} */
const REFUSAL_CODES = ['invalid', 'unavailable', 'limit', 'denied', 'timeout']

// The next three mirror the browser's relay budget for a page's console.warn and console.error, and the loading screen's line.
const RELAY_LINES_PER_MINUTE = 20
const RELAY_LINE_CHARS = 500
const PROGRESS_CHARS = 100
const MINUTE_MS = 60_000

// How the browser tells a page served from a folder loaded for testing from any other: over https, at `<name>-<eight hex digits>.unpacked.invalid`
// (`isLoadedForTesting` and `isUnpackedHost` in Orivon's src/main/integration-host/channel-failure-log.ts and src/integrations/unpacked-origin.ts).
// The sync reads these three out of Orivon into `unpackedHostRule` of the standards' compat.json, and tests/helper.test.ts holds them equal to it.
const FOLDER_PROTOCOL = 'https:'
const FOLDER_HOST = 'unpacked.invalid'
const FOLDER_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,52}[a-z0-9])?-[0-9a-f]{8}$/
const CLASS_NAME = /^[A-Za-z_$][\w$]{0,63}$/

const settings = { prefix: '', debug: false }

/** The host the browser stands in this document, read at the call so a test host installed later is found. */
function hostOf () {
  const host = typeof window === 'undefined' ? undefined : window.orivonIntegration
  if (host === undefined) throw new Error('this page is run by the browser as an integration')
  return host
}

/**
 * Answers each code of `impls` with the functions it lists: `{ NAMES_0_3: { async resolve (context, name) { ... } } }`.
 * A function returns its result, or `throw refuse(code, message)`. Any other thrown value is logged and answered `unavailable`.
 * @param {Record<string, CodeFunctions>} impls the functions of each code, by the names the code's standard defines
 * @param {{ id?: string, debug?: boolean }} [options] `id` prefixes every log line; `debug` turns `log.debug` on
 * @returns {OrivonIntegrationHost} the host, for `host.use`, `host.net` and the rest
 */
export function defineIntegration (impls, options = {}) {
  const host = hostOf()
  settings.prefix = options.id === undefined ? '' : `[${options.id}] `
  settings.debug = options.debug === true
  for (const [code, impl] of Object.entries(impls)) {
    host.provide(code, /** @type {any} */ (typeof impl === 'object' && impl !== null ? bind(code, impl) : impl))
  }
  return host
}

/**
 * The functions of `impl` as the browser calls them: bound to their object, a refusal kept and every other failure made `unavailable`.
 * @param {string} code
 * @param {CodeFunctions} impl
 */
function bind (code, impl) {
  /** @type {Record<string, unknown>} */
  const bound = {}
  for (const [name, fn] of Object.entries(impl)) {
    bound[name] = typeof fn !== 'function' ? fn : async (/** @type {any[]} */ ...args) => {
      try {
        return await Reflect.apply(fn, impl, args)
      } catch (error) {
        throw refusalOf(error, `${code}.${name}`)
      }
    }
  }
  return bound
}

/** Whether this page is served from a folder loaded for testing, as the browser reads it: the only integration whose own words its log carries. */
function isLoadedForTesting () {
  const location = typeof window === 'undefined' ? undefined : window.location
  if (typeof location?.hostname !== 'string' || location.protocol !== FOLDER_PROTOCOL) return false
  const host = location.hostname.toLowerCase().replace(/\.$/, '')
  return host.endsWith(`.${FOLDER_HOST}`) && FOLDER_LABEL.test(host.slice(0, -(FOLDER_HOST.length + 1)))
}

/** What an installed integration's line says of a thrown value: its class, which holds no word of the person's, and never its message. @param {unknown} error */
function kindOf (error) {
  if (!(error instanceof Error)) return 'something that is not an Error'
  return CLASS_NAME.test(error.name) ? error.name : 'Error'
}

/**
 * The browser relays `console.error` to the report, and what a function threw may hold the name a person looked up: the line carries the
 * message only for a folder loaded for testing, and for an installed integration says what was thrown (`threw TypeError`).
 * @param {unknown} error what a function threw
 * @param {string} where `CODE.function`, for the log line
 */
function refusalOf (error, where) {
  if (typeof error === 'object' && error !== null && REFUSAL_CODES.includes(/** @type {any} */ (error).code)) return error
  const message = error instanceof Error ? error.message : String(error)
  log.error(`${where} failed: ${isLoadedForTesting() ? message : `threw ${kindOf(error)}`}`)
  return Object.assign(new Error(message, { cause: error }), { code: 'unavailable' })
}

/**
 * An error the browser answers with `code`: the one a function throws to refuse a call.
 * @param {RefusalCode} code `invalid`, `unavailable`, `limit`, `denied` or `timeout`; any other is a bug and throws here
 * @param {string} message what went wrong. The browser writes it to its log of this integration's calls (`orivon://report`) only while the
 *   integration is a folder loaded for testing; an installed integration's words never reach the report, since they may hold a name a person looked up
 * @returns {Error & { code: RefusalCode }}
 */
export function refuse (code, message) {
  if (!REFUSAL_CODES.includes(code)) throw new TypeError(`refuse: "${String(code)}" is not one of ${REFUSAL_CODES.join(', ')}`)
  return Object.assign(new Error(message), { code })
}

let minuteStart = 0
let written = 0
let dropped = 0
/** @type {ReturnType<typeof setTimeout> | undefined} */
let closing

/** @param {unknown} part */
function text (part) {
  if (typeof part === 'string') return part
  if (part instanceof Error) return `${part.name}: ${part.message}`
  try {
    return JSON.stringify(part) ?? String(part)
  } catch {
    return String(part)
  }
}

const line = (/** @type {unknown[]} */ parts) => `${settings.prefix}${parts.map(text).join(' ')}`.slice(0, RELAY_LINE_CHARS)

/** @param {number} now */
function endMinute (now) {
  clearTimeout(closing)
  closing = undefined
  written = 0
  if (dropped > 0) {
    console.warn(line([`... ${dropped} more lines dropped this minute`]))
    minuteStart = now
    written = 1
  }
  dropped = 0
}

/**
 * @param {'warn' | 'error'} level
 * @param {unknown[]} parts
 */
function say (level, parts) {
  const now = Date.now()
  if (written > 0 && now - minuteStart >= MINUTE_MS) endMinute(now)
  if (written === 0) minuteStart = now
  if (written >= RELAY_LINES_PER_MINUTE) {
    dropped += 1
    if (closing === undefined) {
      closing = setTimeout(() => { endMinute(Date.now()) }, minuteStart + MINUTE_MS - now)
      if (typeof closing === 'object' && 'unref' in closing) closing.unref()
    }
    return
  }
  written += 1
  if (level === 'error') console.error(line(parts))
  else console.warn(line(parts))
}

/**
 * Lines for `orivon://report`, within the budget the browser relays: 500 characters a line, 20 lines in a minute.
 * What is over the budget is dropped, and one line says how many when the minute ends. `debug` never reaches the report.
 */
export const log = {
  /** @param {...unknown} parts */
  warn: (...parts) => { say('warn', parts) },
  /** @param {...unknown} parts */
  error: (...parts) => { say('error', parts) },
  /** Writes to `console.log`, which the browser drops, only when `defineIntegration` was given `debug: true`. @param {...unknown} parts */
  debug: (...parts) => { if (settings.debug) console.log(line(parts)) }
}

/**
 * Says what the call is doing, for the loading screen: at most 100 characters, the latest line kept. Never throws.
 * @param {IntegrationCallContext} context what the browser handed the function
 * @param {string} detail
 * @param {number} [fraction] how far along the call is, from 0 to 1
 */
export function progress (context, detail, fraction) {
  try {
    if (typeof detail === 'string') context.progress(detail.slice(0, PROGRESS_CHARS), fraction)
  } catch { /* a line never fails the call */ }
}

/**
 * Asks the browser for a code on the integration's own grants, or for a call's own (`context`). The handle holds the code's
 * functions by name, or the result is `null` when the person granted none or nothing provides the code.
 * @param {{ use: import('@orivon/contracts').OrivonUse }} hostOrContext the host `defineIntegration` returned, or a call's `context`
 * @param {string} code
 * @param {UseOptions} [options]
 * @returns {Promise<CodeHandle | null>}
 */
export async function useCode (hostOrContext, code, options) {
  return await hostOrContext.use(code, options)
}

/**
 * Settles with `promise`, or rejects `timeout` when the call is no longer wanted: its deadline passed or the asker left.
 * @template T
 * @param {IntegrationCallContext} context
 * @param {PromiseLike<T> | T} promise
 * @returns {Promise<T>}
 */
export function withDeadline (context, promise) {
  const { signal } = context
  return new Promise((resolve, reject) => {
    const expire = () => { reject(refuse('timeout', 'the call ran out of time, or its asker left')) }
    const settle = (/** @type {(value: any) => void} */ finish) => (/** @type {unknown} */ value) => {
      signal.removeEventListener('abort', expire)
      finish(value)
    }
    if (signal.aborted) expire()
    else signal.addEventListener('abort', expire, { once: true })
    Promise.resolve(promise).then(settle(resolve), settle(reject))
  })
}

/**
 * Registers the function the browser calls to carry a connection through this tunnel. Only an integration of type `tunnel` has one.
 * @param {TunnelOpener} open
 */
export function provideTunnel (open) {
  const host = hostOf()
  if (typeof host.provideTunnel !== 'function') throw new Error('this host has no provideTunnel: only an integration of type "tunnel" is given one')
  host.provideTunnel(open)
}

/**
 * The plan and mode surface of an AI agent. Only an integration of type `ai-agent` has one.
 * @returns {OrivonAgentHost}
 */
export function agent () {
  const { agent: surface } = hostOf()
  if (surface === undefined) throw new Error('this host has no agent: only an integration of type "ai-agent" is given one')
  return surface
}
