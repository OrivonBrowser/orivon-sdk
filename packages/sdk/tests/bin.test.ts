// The file `orivon-sdk` runs first: plain JavaScript, so a Node too old to read the TypeScript command line can still say what it needs.
import { spawnSync } from 'node:child_process'
import type { SpawnSyncReturns } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { refusal } from '../bin/node-version.js'
import * as words from '../src/words.ts'
import { FIXTURES } from './support.ts'

const PACKAGE = fileURLToPath(new URL('..', import.meta.url))
const BIN = join(PACKAGE, 'bin', 'orivon-sdk.js')

const made: string[] = []
afterEach(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }) })

/** A copy of the two files of `bin/` beside a `package.json` that asks for `node`, with no command line to load. */
function copyWanting (node: string): string {
  const root = mkdtempSync(join(tmpdir(), 'orivon-sdk-bin-'))
  made.push(root)
  mkdirSync(join(root, 'bin'))
  for (const file of ['orivon-sdk.js', 'node-version.js']) cpSync(join(PACKAGE, 'bin', file), join(root, 'bin', file))
  writeFileSync(join(root, 'package.json'), JSON.stringify({ type: 'module', engines: { node } }))
  return join(root, 'bin', 'orivon-sdk.js')
}

describe('refusal', () => {
  it('says in one line the version needed and the version found when Node is older', () => {
    expect(refusal('20.20.2', '>=22.18.0')).toBe('orivon-sdk needs Node 22.18.0 or newer; this is Node 20.20.2.')
    expect(refusal('v22.12.0', '>=22.18.0')).toBe('orivon-sdk needs Node 22.18.0 or newer; this is Node 22.12.0.')
    expect(refusal('22.17.9', '>= 22.18.0')).toBe('orivon-sdk needs Node 22.18.0 or newer; this is Node 22.17.9.')
    expect(refusal('18.19.0', '>=22.18.0')).toBe('orivon-sdk needs Node 22.18.0 or newer; this is Node 18.19.0.')
  })

  it('says nothing for the version needed, a later patch, minor or major', () => {
    for (const found of ['22.18.0', 'v22.18.1', '22.19.0', '23.0.0', '24.11.1']) expect(refusal(found, '>=22.18.0'), found).toBeUndefined()
  })

  it('says nothing when either side is not a version, rather than refuse a Node it cannot read', () => {
    expect(refusal('canary', '>=22.18.0')).toBeUndefined()
    expect(refusal('20.0.0', '')).toBeUndefined()
    expect(refusal('20.0.0', '^22')).toBeUndefined()
  })
})

describe('the orivon-sdk file', () => {
  it('is the command the package names, an executable script that starts with a shebang for node', () => {
    const own = JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')) as { bin: Record<string, string>, files: string[] }
    expect(own.bin).toEqual({ 'orivon-sdk': './bin/orivon-sdk.js' })
    expect(own.files).toContain('bin')
    expect(readFileSync(BIN, 'utf8').startsWith('#!/usr/bin/env node\n')).toBe(true)
    if (process.platform !== 'win32') expect(statSync(BIN).mode & 0o111).not.toBe(0)
  })

  it('imports no TypeScript statically, so any Node can read it and the files beside it', () => {
    for (const file of ['orivon-sdk.js', 'node-version.js']) {
      const imports = [...readFileSync(join(PACKAGE, 'bin', file), 'utf8').matchAll(/^import .* from '([^']+)'/gm)].map((found) => found[1])
      expect(imports.filter((from) => !from?.startsWith('node:') && from !== './node-version.js'), file).toEqual([])
    }
  })

  it('prints the one line and exits 1 when the package asks for a Node newer than this one, and loads nothing', () => {
    const ran = spawnSync(process.execPath, [copyWanting('>=999.0.0'), 'doctor'], { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } })
    expect(ran.stdout).toBe('')
    expect(ran.stderr).toBe(`orivon-sdk needs Node 999.0.0 or newer; this is Node ${process.versions.node}.\n`)
    expect(ran.status).toBe(1)
  })

  it('loads the command line from source when this Node is new enough, and ends with the code of the command', () => {
    const run = (...argv: string[]): SpawnSyncReturns<string> => spawnSync(process.execPath, [BIN, ...argv], { cwd: FIXTURES, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } })
    const help = run('--help')
    expect(help.stdout).toBe(`${words.HELP}\n`)
    expect(help.status).toBe(0)
    expect(run('check', '--config', 'good/orivon-sdk.json').status).toBe(0)
    expect(run('check', '--config', 'bad/orivon-sdk.json').status).toBe(1)
    expect(run('nonsense').status).toBe(2)
  })
})
