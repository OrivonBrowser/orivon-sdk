// The IPNS keys on this computer, outside every project: `<folder>/<name>.key` (the key file) and beside it
// `<name>.json` (what the last record said). The folder is `~/.orivon/ipns`, or the one `ORIVON_KEYS_DIR` names.
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { isFields } from '../findings.ts'
import { decodeKeyFile, encodeKeyFile, nameOf, newKey } from './ipns.ts'
import type { IpnsKey } from './ipns.ts'

export interface LastRecord {
  sequence: number
  cid: string
  validUntil: string
}

export const keysFolder = (cwd: string, env: NodeJS.ProcessEnv): string => {
  const named = env['ORIVON_KEYS_DIR']
  return named === undefined || named === '' ? join(homedir(), '.orivon', 'ipns') : resolve(cwd, named)
}

export const keyPath = (folder: string, name: string): string => join(folder, `${name}.key`)
const statePath = (folder: string, name: string): string => join(folder, `${name}.json`)

/** Written whole beside `path` and renamed over it, readable by its owner alone. */
export function writeAtomic (path: string, bytes: Buffer | string): void {
  const temporary = `${path}.${String(process.pid)}.tmp`
  writeFileSync(temporary, bytes, { mode: 0o600, flag: 'wx' })
  renameSync(temporary, path)
}

/** A new key written to `folder`, under the name it gives. A key file that is there is never overwritten. */
export function createKey (folder: string): { name: string, key: IpnsKey } {
  if (mkdirSync(folder, { recursive: true, mode: 0o700 }) !== undefined) chmodSync(folder, 0o700)
  const key = newKey()
  const name = nameOf(key.publicKey)
  if (existsSync(keyPath(folder, name))) throw new Error(`${keyPath(folder, name)} is there already`)
  writeAtomic(keyPath(folder, name), encodeKeyFile(key))
  return { name, key }
}

/** The key of `name`: `missing` when this computer holds no file for it, `damaged` when the file is not that name's key. */
export function loadKey (folder: string, name: string): IpnsKey | 'missing' | 'damaged' {
  let bytes: Buffer
  try {
    bytes = readFileSync(keyPath(folder, name))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'missing'
    throw error
  }
  const key = decodeKeyFile(bytes)
  return key !== undefined && nameOf(key.publicKey) === name ? key : 'damaged'
}

/** What the last record of `name` said, or undefined when there is no file that says it. */
export function lastRecord (folder: string, name: string): LastRecord | undefined {
  try {
    const read: unknown = JSON.parse(readFileSync(statePath(folder, name), 'utf8'))
    if (!isFields(read)) return undefined
    const { sequence, cid, validUntil } = read
    return Number.isSafeInteger(sequence) && (sequence as number) >= 0 && typeof cid === 'string' && typeof validUntil === 'string'
      ? { sequence: sequence as number, cid, validUntil }
      : undefined
  } catch {
    return undefined
  }
}

export function writeLastRecord (folder: string, name: string, record: LastRecord): void {
  writeAtomic(statePath(folder, name), `${JSON.stringify(record, null, 2)}\n`)
}
