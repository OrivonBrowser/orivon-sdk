// The members of the fake host that answer for the integration itself rather than for a call: the reports of how it is doing
// (`condition`), the errors a function ends with (`refusal`, `limit`, `unavailable`, `unsent`), the retired spaces it is told of
// (`onForget`) and `secrets`, each held to the rules the contracts state for every browser.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { LIMITS } from '@orivon/contracts'
import type { Integration, OrivonIntegrationHost, OrivonSecrets } from '@orivon/contracts'

/** The name of a matter an integration reports on. */
const CONDITION_ID = /^[a-z][a-z0-9-]{0,31}$/
/** The longest words a person is shown for a report or an error. */
const MAX_WORDS = 80
/** The matters one integration may hold reports under at once. */
const MAX_CONDITIONS = 4
const STRIPPED = /[\p{Cc}\p{Cf}\p{Cs}]/gu
const STACKED_MARKS = /((?:^|\P{M})\p{M}{3})\p{M}+/gu

/** One line of plain text as a person is shown words from a provider: control, format and lone surrogate characters gone, whitespace collapsed, cut with an ellipsis. */
export function wordsOf (text: unknown, max = MAX_WORDS): string | undefined {
  if (typeof text !== 'string') return undefined
  const plain = text.replace(STRIPPED, (char) => (/\s/u.test(char) ? ' ' : '')).replace(/\s+/gu, ' ').trim().replace(STACKED_MARKS, '$1')
  if (plain === '') return undefined
  if (plain.length <= max) return plain
  const cut = plain.slice(0, max - 1)
  return `${(/[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut).trimEnd()}…`
}

export interface Condition {
  readonly words: string
  readonly standing: boolean
}

export type ForgetHandler = Parameters<OrivonIntegrationHost['onForget']>[0]

/** The integration's own members of the host, and what a test reads of them. */
export interface OwnMembers {
  readonly members: Pick<OrivonIntegrationHost, 'condition' | 'refusal' | 'limit' | 'unavailable' | 'unsent' | 'onForget' | 'secrets'>
  readonly conditions: Record<string, Condition>
  forget (partitions: readonly string[], cleared: boolean, siteIds: readonly string[]): Promise<void>
}

const failure = (code: string, message: string): Error => Object.assign(new Error(message), { name: 'OrivonError', code })

/** The error a function throws, answered `code`, with the words the asker reads under the integration's name when there are any. */
function ending (code: string, message: unknown, words: unknown, name: string): Error {
  const told = wordsOf(words)
  return Object.assign(failure(code, typeof message === 'string' ? message : ''), told === undefined ? {} : { words: `${name}: ${told}` })
}

const IV_BYTES = 12
const TAG_BYTES = 16

/** `secrets` sealed under a key of this host alone; with no `secrets` grant, which an entry holds by declaring the capability, it is unavailable and denies. */
function secretsOf (granted: boolean): OrivonSecrets {
  const key = randomBytes(32)
  const denied = (): Promise<never> => Promise.reject(failure('denied', 'the integration holds no secrets grant: declare capabilities.secrets'))
  return Object.freeze({
    available: async () => granted,
    encrypt: async (plaintext: Uint8Array) => {
      if (!granted) return await denied()
      if (!(plaintext instanceof Uint8Array)) throw failure('invalid', 'encrypt takes a Uint8Array')
      if (plaintext.byteLength > LIMITS.secretBytes) throw failure('limit', `encrypt takes at most ${String(LIMITS.secretBytes)} bytes`)
      const iv = randomBytes(IV_BYTES)
      const cipher = createCipheriv('aes-256-gcm', key, iv)
      return new Uint8Array(Buffer.concat([iv, cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]))
    },
    decrypt: async (ciphertext: Uint8Array) => {
      if (!granted) return await denied()
      if (!(ciphertext instanceof Uint8Array) || ciphertext.byteLength < IV_BYTES + TAG_BYTES) throw failure('invalid', 'these bytes were not sealed by this integration')
      const bytes = Buffer.from(ciphertext)
      try {
        const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, IV_BYTES))
        decipher.setAuthTag(bytes.subarray(bytes.length - TAG_BYTES))
        return new Uint8Array(Buffer.concat([decipher.update(bytes.subarray(IV_BYTES, bytes.length - TAG_BYTES)), decipher.final()]))
      } catch {
        throw failure('invalid', 'these bytes were not sealed by this integration')
      }
    }
  })
}

/** The members `entry`'s host answers for the integration itself. */
export function ownMembers (entry: Integration): OwnMembers {
  const conditions: Record<string, Condition> = {}
  const handlers: ForgetHandler[] = []
  const declared = entry.capabilities
  const members: OwnMembers['members'] = {
    condition (id, words, options) {
      if (typeof id !== 'string' || !CONDITION_ID.test(id)) return
      if (words === undefined) {
        Reflect.deleteProperty(conditions, id)
        return
      }
      const said = wordsOf(words)
      if (said === undefined || (!Object.hasOwn(conditions, id) && Object.keys(conditions).length >= MAX_CONDITIONS)) return
      conditions[id] = { words: said, standing: options?.standing === true }
    },
    refusal: (reason, words) => ending('invalid', reason, words, entry.name),
    limit: (reason, words) => ending('limit', reason, words, entry.name),
    unavailable: (words) => ending('unavailable', wordsOf(words) ?? '', words, entry.name),
    unsent: (words) => ending('unavailable', wordsOf(words) ?? '', words, entry.name),
    onForget (handler) {
      if (typeof handler === 'function') handlers.push(handler)
    },
    secrets: secretsOf(declared?.secrets !== undefined)
  }
  return {
    members,
    conditions,
    async forget (partitions, cleared, siteIds) {
      // A handler that reads no site id is not called for a Delete that names ids alone.
      const idsAlone = partitions.length === 0 && !cleared
      for (const handler of handlers) if (!idsAlone || handler.length >= 3) await handler(partitions, cleared, siteIds)
    }
  }
}
