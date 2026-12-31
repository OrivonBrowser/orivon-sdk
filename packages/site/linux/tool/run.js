// @ts-check
// Runs a build tool, its output handed on line by line and kept, so that a failure can say what was missing.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { LinuxError } from './errors.js'
import { explain, TOOLS } from './missing.js'
import { PROVIDES } from './sets.js'

/** @typedef {(line: string) => void} Say */

const MOST_KEPT = 1 << 20

export const onPath = (/** @type {string} */ name, env = process.env) => (env.PATH ?? '').split(delimiter).some((dir) => dir !== '' && existsSync(join(dir, name)))

/** Fails with what to install where one of `tools` is not on this computer. */
export function need (/** @type {string[]} */ tools, env = process.env) {
  const gone = tools.filter((tool) => !onPath(tool, env))
  if (gone.length === 0) return
  const names = [...new Set(gone.map((tool) => /** @type {Record<string, string>} */ (TOOLS)[tool] ?? tool))].join(' ')
  throw new LinuxError(`this computer has no ${gone.join(', ')}: ${process.platform === 'darwin' ? `brew install ${names}` : `sudo apt install ${names}`}`)
}

/**
 * @param {string} command @param {string[]} args
 * @param {{ cwd?: string, env?: NodeJS.ProcessEnv, say: Say, log?: () => string, system?: 'meson' | 'cmake' | 'qmake' | 'configure' | 'make' }} options
 */
export function run (command, args, { cwd, env, say, log = () => '', system }) {
  const short = command.split('/').pop() ?? command
  say(`$ ${[short, ...args].join(' ')}`)
  return /** @type {Promise<string>} */ (new Promise((done, failed) => {
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
    let kept = ''
    for (const stream of [child.stdout, child.stderr]) {
      let rest = ''
      stream.setEncoding('utf8')
      stream.on('data', (chunk) => {
        kept = (kept + chunk).slice(-MOST_KEPT)
        const lines = (rest + chunk).split('\n')
        rest = lines.pop() ?? ''
        for (const line of lines) say(line)
      })
      stream.on('end', () => { if (rest !== '') say(rest) })
    }
    child.on('error', (error) => { failed(new LinuxError(`${command} does not start: ${error.message}`, { cause: error })) })
    child.on('close', (status) => {
      if (status === 0) { done(kept); return }
      const missing = explain(`${kept}\n${log()}`, PROVIDES, system)
      failed(new LinuxError(`${short} failed.${missing.length > 0 ? `\nMissing:\n${missing.map((line) => `  ${line}`).join('\n')}` : ' What it said is above.'}`))
    })
  }))
}
