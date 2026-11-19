// The strict reader of a listing, `orv.store.integration/1`: the JSON a publisher keeps behind an integration's `metadataUri`.
// Anyone can publish one, so every field is checked and a listing that fails any check is refused whole, never trimmed to what
// passes. The answer is the listing rebuilt from the fields this version knows, or a reason word and the field it is about.
// Pure: nothing is fetched, and the bundle's own manifest is compared in listing-load.js.

import { parseAddress, VERIFIABLE } from './address.js'
import { INTEGRATION_TYPES, isClaimablePackageName, isSemver } from './rules.js'

export const SCHEMA = 'orv.store.integration/1'
/** The most bytes of a listing, counted before it is parsed. */
export const MAX_LISTING_BYTES = 24_575

/** The checks a field can fail, as the words the debug panel shows. */
export const REASONS = Object.freeze([
  'too-large', 'not-text', 'not-json', 'not-an-object', 'wrong-schema', 'unknown-key', 'missing-key', 'bad-type', 'bad-length',
  'bad-text', 'bad-address', 'no-verifiable-source', 'mutable-download', 'bad-hash', 'bad-id', 'bad-package', 'bad-version',
  'bad-types', 'bad-grants', 'bad-members', 'few-members', 'too-many', 'bad-license'
])

const LIMITS = Object.freeze({ title: 80, description: 8000, git: 300, reproduce: 2000, changelog: 2000, screenshots: 8, members: 16, memberName: 60, grants: 64, grant: 40, license: 128 })
const KEYS = ['schema', 'title', 'description', 'picture', 'download', 'git', 'reproduce', 'pkg-hash', 'interactionsId', 'package', 'version', 'types', 'grants', 'members', 'screenshots', 'license', 'changelog']
const REQUIRED = ['schema', 'title', 'description', 'picture', 'download', 'git', 'reproduce', 'pkg-hash', 'interactionsId', 'package', 'version', 'types']
const PICTURE_PROTOCOLS = ['ipfs', 'bzz', 'ethfs', 'https']
const DOWNLOAD_PROTOCOLS = ['ipfs', 'bzz', 'https']

/** Control codes, bidi overrides and isolates, zero-width characters and the line and paragraph separators: the set a manifest's text refuses. */
const UNSAFE = /[\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/
/** The same without the line breaks and tab a paragraph may hold. */
const UNSAFE_BLOCK = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/
const UNPAIRED_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/
const PKG_HASH = /^sha256:[0-9a-f]{64}$/
/** A capability kind (`trust.score`) or a standard code (`ETH_NET_0_1_READONLY`, `TRADE_0_1@bisq.eth`). */
const GRANT = /^(?:[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)*|[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*(?:@[a-z0-9.-]+)?)$/
/** An SPDX licence expression by its shape: identifiers joined by AND, OR or WITH. The list of identifiers is not checked here. */
const LICENSE = /^[A-Za-z0-9.+-]+(?: (?:AND|OR|WITH) [A-Za-z0-9.+-]+)*$/

class Refusal extends Error {
  /** @param {string} reason @param {string} field */
  constructor (reason, field) {
    super(`${reason}: ${field}`)
    this.reason = reason
    this.field = field
  }
}

/** @param {string} reason @param {string} field @returns {never} */
function refuse (reason, field) { throw new Refusal(reason, field) }

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The length in characters a person sees. @param {string} text */
const length = (text) => { let count = 0; for (const _ of text) count++; return count }

/**
 * Why a text is not one the store shows, or null: not a string, too short or too long (in characters a person sees), blank, or holding
 * a control, direction or zero-width character. A paragraph may hold line breaks and tabs; a line may not start or end with a space.
 * @param {unknown} value @param {number} max
 * @param {{ block?: boolean, min?: number }} [options] `block`: a paragraph
 * @returns {'bad-type' | 'bad-length' | 'bad-text' | null}
 */
export function textProblem (value, max, options = {}) {
  if (typeof value !== 'string') return 'bad-type'
  const size = length(value)
  if (size < (options.min ?? 1) || size > max) return 'bad-length'
  if ((options.block === true ? UNSAFE_BLOCK : UNSAFE).test(value) || UNPAIRED_SURROGATE.test(value) || value.trim() === '') return 'bad-text'
  return options.block !== true && value.trim() !== value ? 'bad-text' : null
}

/**
 * @param {unknown} value @param {string} field @param {number} max
 * @param {{ block?: boolean, min?: number }} [options]
 * @returns {string}
 */
function text (value, field, max, options = {}) {
  const problem = textProblem(value, max, options)
  if (problem !== null) return refuse(problem, field)
  return /** @type {string} */ (value)
}

/**
 * The addresses of one picture, screenshot or download: protocol to address, each address of the protocol it is keyed by.
 * @param {unknown} value @param {string} field @param {readonly string[]} protocols @param {boolean} download an immutable bundle root, with no path
 */
function addresses (value, field, protocols, download) {
  if (!isObject(value)) return refuse('bad-type', field)
  /** @type {Record<string, string>} */
  const out = {}
  for (const key of Object.keys(value)) {
    if (download && key === 'ipns') refuse('mutable-download', `${field}.${key}`)
    if (!protocols.includes(key)) refuse('unknown-key', `${field}.${key}`)
    const parsed = parseAddress(value[key])
    if (parsed === null) refuse('bad-address', `${field}.${key}`)
    if (parsed.protocol === 'ipns' && download) refuse('mutable-download', `${field}.${key}`)
    if (parsed.protocol !== key || (download && parsed.path !== '')) refuse('bad-address', `${field}.${key}`)
    out[key] = parsed.text
  }
  if (!Object.keys(out).some((key) => VERIFIABLE.includes(key))) refuse('no-verifiable-source', field)
  return out
}

/** @param {unknown} value @param {string} field */
function screenshots (value, field) {
  if (!Array.isArray(value)) return refuse('bad-type', field)
  if (value.length > LIMITS.screenshots) return refuse('too-many', field)
  return value.map((one, index) => addresses(one, `${field}[${String(index)}]`, PICTURE_PROTOCOLS, false))
}

/** @param {unknown} value @param {string} field @returns {string[]} the types, distinct, each one the browser knows */
function types (value, field) {
  if (!Array.isArray(value) || value.length === 0) return refuse('bad-types', field)
  if (value.length > INTEGRATION_TYPES.length) return refuse('bad-types', field)
  if (!value.every((one) => typeof one === 'string' && INTEGRATION_TYPES.includes(one)) || new Set(value).size !== value.length) return refuse('bad-types', field)
  return [...value]
}

/** @param {unknown} value @param {string} field */
function grants (value, field) {
  if (!Array.isArray(value)) return refuse('bad-grants', field)
  if (value.length > LIMITS.grants) return refuse('too-many', field)
  if (!value.every((one) => typeof one === 'string' && one.length <= LIMITS.grant && GRANT.test(one)) || new Set(value).size !== value.length) return refuse('bad-grants', field)
  return [...value]
}

/**
 * The integrations of a pack. A listing that names members is a pack, and a pack has at least two; so does one that offers more
 * than one type, for it must hold more than one integration.
 * @param {unknown} value @param {string} field
 */
function members (value, field) {
  if (!Array.isArray(value)) return refuse('bad-members', field)
  if (value.length > LIMITS.members) return refuse('too-many', field)
  if (value.length < 2) return refuse('few-members', field)
  return value.map((one, index) => {
    const here = `${field}[${String(index)}]`
    if (!isObject(one)) return refuse('bad-members', here)
    for (const key of Object.keys(one)) if (key !== 'type' && key !== 'name') refuse('unknown-key', `${here}.${key}`)
    if (typeof one['type'] !== 'string' || !INTEGRATION_TYPES.includes(one['type'])) return refuse('bad-members', `${here}.type`)
    return { type: one['type'], name: text(one['name'], `${here}.name`, LIMITS.memberName) }
  })
}

/**
 * The listing a parsed value is, or why it is not one.
 * @param {unknown} value
 * @returns {{ ok: true, listing: Readonly<Record<string, any>> } | { ok: false, reason: string, field: string }}
 */
export function validateListing (value) {
  try {
    if (!isObject(value)) return refuse('not-an-object', '$')
    for (const key of Object.keys(value)) if (!KEYS.includes(key)) refuse('unknown-key', key)
    for (const key of REQUIRED) if (!Object.hasOwn(value, key)) refuse('missing-key', key)
    if (value['schema'] !== SCHEMA) refuse('wrong-schema', 'schema')
    /** @type {Record<string, unknown>} */
    const out = { schema: SCHEMA }
    out['title'] = text(value['title'], 'title', LIMITS.title)
    out['description'] = text(value['description'], 'description', LIMITS.description, { block: true })
    out['picture'] = Object.freeze(addresses(value['picture'], 'picture', PICTURE_PROTOCOLS, false))
    out['download'] = Object.freeze(addresses(value['download'], 'download', DOWNLOAD_PROTOCOLS, true))
    out['git'] = text(value['git'], 'git', LIMITS.git)
    out['reproduce'] = text(value['reproduce'], 'reproduce', LIMITS.reproduce, { block: true })
    if (typeof value['pkg-hash'] !== 'string' || !PKG_HASH.test(value['pkg-hash'])) refuse('bad-hash', 'pkg-hash')
    out['pkg-hash'] = value['pkg-hash']
    const id = value['interactionsId']
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) refuse('bad-id', 'interactionsId')
    out['interactionsId'] = id
    if (!isClaimablePackageName(value['package'])) refuse('bad-package', 'package')
    out['package'] = value['package']
    if (typeof value['version'] !== 'string' || !isSemver(value['version'])) refuse('bad-version', 'version')
    out['version'] = value['version']
    const kinds = types(value['types'], 'types')
    out['types'] = Object.freeze(kinds)
    if (Object.hasOwn(value, 'grants')) out['grants'] = Object.freeze(grants(value['grants'], 'grants'))
    if (Object.hasOwn(value, 'members')) out['members'] = Object.freeze(members(value['members'], 'members').map((one) => Object.freeze(one)))
    else if (kinds.length > 1) refuse('few-members', 'members')
    if (Object.hasOwn(value, 'screenshots')) out['screenshots'] = Object.freeze(screenshots(value['screenshots'], 'screenshots').map((one) => Object.freeze(one)))
    if (Object.hasOwn(value, 'license')) {
      const license = text(value['license'], 'license', LIMITS.license)
      if (!LICENSE.test(license)) refuse('bad-license', 'license')
      out['license'] = license
    }
    if (Object.hasOwn(value, 'changelog')) out['changelog'] = text(value['changelog'], 'changelog', LIMITS.changelog, { block: true })
    return { ok: true, listing: Object.freeze(out) }
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, reason: error.reason, field: error.field }
    throw error
  }
}

/**
 * A listing as the bytes a publisher kept: the size is judged before any parsing, then the text, then the JSON.
 * @param {Uint8Array | string} input
 * @returns {ReturnType<typeof validateListing>}
 */
export function checkListing (input) {
  const size = typeof input === 'string' ? new TextEncoder().encode(input).length : input.length
  if (size > MAX_LISTING_BYTES) return { ok: false, reason: 'too-large', field: '$' }
  let source
  try {
    source = typeof input === 'string' ? input : new TextDecoder('utf-8', { fatal: true }).decode(input)
  } catch {
    return { ok: false, reason: 'not-text', field: '$' }
  }
  let parsed
  try {
    parsed = JSON.parse(source)
  } catch {
    return { ok: false, reason: 'not-json', field: '$' }
  }
  return validateListing(parsed)
}
