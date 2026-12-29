// Where the last build of the program left it, in the project's state folder: `check`, `build --no-run` and `start` read it
// where orivon.json names no program.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isFields } from '../findings.ts'

const FILE = 'linux.json'

/** Where a build lays a program that orivon.json names no file for, while nothing has been built. */
export const USUAL_PROGRAM = 'program/app.wasm'

export interface LinuxRecord { program?: string, files?: string }

export function readLinuxRecord (stateDir: string): LinuxRecord {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(stateDir, FILE), 'utf8'))
    if (!isFields(parsed)) return {}
    return { ...(typeof parsed['program'] === 'string' ? { program: parsed['program'] } : {}), ...(typeof parsed['files'] === 'string' ? { files: parsed['files'] } : {}) }
  } catch {
    return {}
  }
}

export function writeLinuxRecord (stateDir: string, record: LinuxRecord): void {
  mkdirSync(stateDir, { recursive: true })
  writeFileSync(join(stateDir, FILE), `${JSON.stringify(record)}\n`)
}
