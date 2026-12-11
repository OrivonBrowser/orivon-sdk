// The rows of the Permissions block as the manifest holds them. A row detection found stays, at the line of the code that asks
// for it, while orivon.json writes nothing at the capability that holds it. Where the file writes there, its value is the one the
// manifest holds (`composeManifest`), so the block prints the file's row instead, at the line of orivon.json that writes it. With
// `detectPermissions` off the manifest holds the file's capabilities alone, and so does the block.
import { readFileSync } from 'node:fs'
import { relative, sep } from 'node:path'
import { PERMISSION_RULES, READS } from '../detect/permissions.ts'
import type { Detection, PermissionRow } from '../detect/types.ts'
import { isFields } from '../findings.ts'
import { valueLines } from '../json-position.ts'
import type { JsonPath } from '../json-position.ts'
import type { Project } from '../project.ts'
import { capabilitiesOf } from './compose.ts'

/** The key of orivon.json that holds the permissions, as the manifest's does. */
const CAPABILITIES = 'capabilities'

/** A value orivon.json writes under `capabilities`, as one row: its path there, the value the row prints, and where in the file it is. */
interface Written { path: string[], value: string | null, list: boolean, at: JsonPath }

/** The path of the capability that holds `row`, as the rule that found it declares it: the origins of `web.embed` are at `web.embed.origins`. */
function heldAt (row: PermissionRow): string[] {
  const rule = PERMISSION_RULES.find((one) => row.permission === one.permission || row.permission.startsWith(`${one.permission}.`))
  const path: string[] = []
  let tree: unknown = rule?.declare([{ permission: row.permission, value: row.value }])
  while (isFields(tree) && Object.keys(tree).length === 1) {
    const key = Object.keys(tree)[0] as string
    path.push(key)
    tree = tree[key]
  }
  return path.length > 0 ? path : row.permission.split('.')
}

/** Whether what the file writes decides the value at `path`: it writes there, or writes a value that is not an object on the way, which replaces all below it. */
function decides (written: unknown, path: readonly string[]): boolean {
  let node = written
  for (const key of path) {
    if (node === undefined) return false
    if (!isFields(node)) return true
    node = node[key]
  }
  return node !== undefined
}

const printed = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value))

/** Each value `capabilities` writes, a row each: a list's items one by one, `true` and an empty object as the permission alone, any other value beside it. */
function writtenRows (value: unknown, path: string[] = []): Written[] {
  const at = [CAPABILITIES, ...path]
  if (Array.isArray(value)) return value.map((item: unknown, index) => ({ path, value: printed(item), list: true, at: [...at, index] }))
  if (isFields(value) && Object.keys(value).length > 0) return Object.entries(value).flatMap(([key, inside]) => writtenRows(inside, [...path, key]))
  if (path.length === 0) return []
  return [{ path, value: value === true || isFields(value) ? null : printed(value), list: false, at }]
}

/** The permission a row of `written` prints: its path, and for a list kept under a permission's own key (`web.embed.origins`), the permission, as detection prints it. */
function permissionOf (written: Written): string {
  const name = written.path.join('.')
  const parent = written.path.slice(0, -1).join('.')
  return written.list && READS[name] === undefined && READS[parent] !== undefined ? parent : name
}

/** The value at `path` of `tree`, undefined where nothing is. */
const valueAt = (tree: unknown, path: readonly string[]): unknown => path.reduce<unknown>((node, key) => (isFields(node) ? node[key] : undefined), tree)

/** The text of the file at `path`, empty where it cannot be read. */
function textOf (path: string): string {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return ''
  }
}

/** The rows of the Permissions block of `project`: each permission its manifest holds, detection's at the line that asks for it and the file's at its own. */
export function manifestRows (project: Project, detected: Detection): PermissionRow[] {
  const written: unknown = project.manifestSource.capabilities
  const kept = project.settings.detectPermissions ? detected.rows.filter((row) => !decides(written, heldAt(row))) : []
  if (written === undefined || project.file === null) return kept
  const file = relative(project.dir, project.file).split(sep).join('/')
  const lineOf = valueLines(textOf(project.file))
  const held = capabilitiesOf(project, detected)
  // An empty object the file writes is a row only where the manifest holds nothing more under it: detection's rows there say the rest.
  const own = writtenRows(written).filter((row) => {
    const value = valueAt(held, row.path)
    return !isFields(value) || Object.keys(value).length === 0
  })
  return [...kept, ...own.map((row) => {
    const permission = permissionOf(row)
    return { permission, value: row.value, reads: READS[permission] ?? '', file, line: lineOf(row.at) ?? 1 }
  })]
}
