// Helpers and phrases more than one family of sentences uses. `words.ts` re-exports the three a caller may use
// (`shown`, `orList` and `counted`); `list` and `PACKAGE_NAME_RULE` stay between the files of this folder.

/** A value as a message shows it: a string quoted and cut at 100 characters, anything else by its kind. */
export function shown (value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value.length > 100 ? `${value.slice(0, 100)}...(${String(value.length)} chars)` : value)
  if (value === undefined) return 'undefined'
  if (typeof value === 'number' && !Number.isFinite(value)) return String(value)
  if (value === null || typeof value === 'number' || typeof value === 'boolean') return JSON.stringify(value)
  if (Array.isArray(value)) return `an array of length ${String(value.length)}`
  if (typeof value === 'object') return 'an object'
  return `a ${typeof value}`
}

/** `"a", "b" or "c"`. */
export function orList (items: readonly string[]): string {
  const quoted = items.map((item) => JSON.stringify(item))
  return quoted.length < 2 ? quoted.join('') : `${quoted.slice(0, -1).join(', ')} or ${quoted.at(-1) ?? ''}`
}

export const list = (items: readonly string[], none: string): string => (items.length === 0 ? none : items.join(', '))

/** The place a sentence about a page starts with, and the clause that bounds what it says: the policy is the one of a registered site in Orivon, not of any other host. */
export const atLine = (line: number): string => `line ${String(line)}`
export const NOT_IN_ORIVON = 'will not run in Orivon'

/**
 * The names a browser reaches `preview` and the proxy of `dev` by, since both listen on `127.0.0.1` only: they word what they refuse with them.
 * The guards also take `[::1]` as a name, which only a client that connects to `127.0.0.1` and writes it can send.
 */
export const LOOPBACK_NAMES = '127.0.0.1 or localhost'

/** `1 file`, `2 files`: the count and its noun, which takes an `s` for any count but one. */
export const counted = (count: number, noun: string): string => `${String(count)} ${noun}${count === 1 ? '' : 's'}`

/** `1.5 KiB`, `12.0 MiB`, or the bytes themselves under a KiB. */
export const sizeOf = (bytes: number): string => {
  if (bytes < 1024) return counted(bytes, 'byte')
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KiB` : `${(bytes / 1024 / 1024).toFixed(1)} MiB`
}

export const PACKAGE_NAME_RULE = '2 to 8 labels of lower-case letters, digits and hyphens, separated by dots, none starting or ending with a hyphen, such as com.example.names'
