// A text the manifest reader holds to a length and to what a person can see: `requiredText` of the browser's own manifest reader.
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import type { EntryContext } from './context.ts'

/**
 * What is wrong with `value` as the required text at `path`, in the order the reader refuses it: missing, not a string, not 1 to `max` characters,
 * a control, direction or zero-width character, only white space. The characters come from the compatibility table; an entry that predates it
 * leaves them unchecked.
 */
export function requiredTextRule (ec: EntryContext, path: string, value: unknown, max: number): Finding[] {
  if (value === undefined) return [problem(MANIFEST_PATH, words.required(path))]
  if (typeof value !== 'string') return [problem(MANIFEST_PATH, words.mustBeString(path, value))]
  if (value.length === 0 || value.length > max) return [problem(MANIFEST_PATH, words.textLength(path, max, value.length))]
  const unsafe = ec.ctx.target.unsafeTextPattern
  if (unsafe !== undefined && new RegExp(unsafe).test(value)) return [problem(MANIFEST_PATH, words.textUnsafe(path))]
  return value.trim().length === 0 ? [problem(MANIFEST_PATH, words.textBlank(path))] : []
}
