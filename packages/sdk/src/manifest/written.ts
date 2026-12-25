// The values a `capabilities` object writes, each as one permission: what the Permissions block prints of orivon.json's, and
// what `build`, `check` and `start` print of each plugin's.
import { READS } from '../detect/permissions.ts'
import { isFields } from '../findings.ts'
import type { JsonPath } from '../json-position.ts'

/** The key of orivon.json that holds the permissions, as the manifest's does. */
const CAPABILITIES = 'capabilities'

/** A value written under `capabilities`: its path there, the value printed, the value itself, and where in the file it is. */
export interface Written { path: string[], value: string | null, raw: unknown, list: boolean, at: JsonPath }

const printed = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value))

/** Each value `capabilities` writes, a row each: a list's items one by one, `true` and an empty object as the permission alone, any other value beside it. */
export function writtenRows (value: unknown, path: string[] = []): Written[] {
  const at = [CAPABILITIES, ...path]
  if (Array.isArray(value)) return value.map((item: unknown, index) => ({ path, value: printed(item), raw: item, list: true, at: [...at, index] }))
  if (isFields(value) && Object.keys(value).length > 0) return Object.entries(value).flatMap(([key, inside]) => writtenRows(inside, [...path, key]))
  if (path.length === 0) return []
  return [{ path, value: value === true || isFields(value) ? null : printed(value), raw: value, list: false, at }]
}

/** The permission a row of `written` prints: its path, and for a list kept under a permission's own key (`web.embed.origins`), the permission, as detection prints it. */
export function permissionOf (written: Written): string {
  const name = written.path.join('.')
  const parent = written.path.slice(0, -1).join('.')
  return written.list && READS[name] === undefined && READS[parent] !== undefined ? parent : name
}
