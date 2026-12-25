// The finding lines of the plugins' `setup` that were printed already. A bundler the SDK starts, or one that reads its
// configuration more than once, runs `setup` again: the environment carries the lines to it, so each is printed once.
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'

const SAID = 'ORIVON_SDK_PLUGINS_SAID'

export const saidLines = (): ReadonlySet<string> => new Set((process.env[SAID] ?? '').split('\n').filter((line) => line !== ''))

export function markSaid (findings: readonly Finding[]): void {
  if (findings.length === 0) return
  process.env[SAID] = [...new Set([...saidLines(), ...findings.map(words.findingLine)])].join('\n')
}

/** The variable as it stands, for the environment of a command that is started with another one than this process's. */
export const saidEnv = (): NodeJS.ProcessEnv => (process.env[SAID] === undefined ? {} : { [SAID]: process.env[SAID] })
