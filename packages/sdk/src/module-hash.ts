// The hash an integration's module is held to: the SHA-256 of its file, which `check` compares and `hash` writes, so both read one answer.
import { createHash } from 'node:crypto'

/** The member of an entry that names the file its `hash` is of: `crx` for an extension, `module` for every other type. */
export function hashedFileKey (type: unknown): 'crx' | 'module' {
  return type === 'extension' ? 'crx' : 'module'
}

/** The SHA-256 of `bytes` in lower-case hexadecimal, the form the browser holds a module's `hash` to. */
export function moduleHash (bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}
