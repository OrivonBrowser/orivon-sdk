import { spawnSync } from 'node:child_process'
import type { SpawnSyncReturns } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { main } from '../src/main.ts'
import { SDK_VERSION } from '../src/version.ts'
import * as words from '../src/words.ts'
import { FIXTURES, REAL } from './support.ts'

const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url))

async function run (...argv: string[]): Promise<{ code: number, out: string[], err: string[] }> {
  const out: string[] = []
  const err: string[] = []
  const code = await main(argv, { cwd: FIXTURES, env: {}, out: (line) => out.push(line), err: (line) => err.push(line) })
  return { code, out, err }
}

describe('main', () => {
  it('prints the help and exits 0 for help, --help and -h, before and after a command', async () => {
    for (const argv of [['help'], ['--help'], ['-h'], ['check', '--help'], ['doctor', '-h']]) {
      expect(await run(...argv), argv.join(' ')).toEqual({ code: 0, out: [words.HELP], err: [] })
    }
  })

  it('prints the SDK version and the newest Orivon it is synced to, exit 0, for --version and -v', async () => {
    const line = words.versionLine(SDK_VERSION, words.doctorSyncedAt(REAL.commit, REAL.orivonVersion))
    expect(await run('--version')).toEqual({ code: 0, out: [line], err: [] })
    expect(await run('-v')).toEqual({ code: 0, out: [line], err: [] })
    expect(line).toBe(`orivon-sdk ${SDK_VERSION} · ${words.doctorSyncedAt(REAL.commit, REAL.orivonVersion)}`)
    expect(line).toContain(REAL.commit.slice(0, 9))
    expect(words.HELP).toContain('--version, -v')
  })

  it('takes --version for a command only at the front, and -h before it', async () => {
    expect(await run('check', '--version')).toEqual({ code: 2, out: [], err: [words.usageError(words.unknownOption('check', '--version'))] })
    expect(await run('--version', '--help')).toEqual({ code: 0, out: [words.HELP], err: [] })
  })

  it('names init --desktop and its --dry-run in the help that help and init --help print', async () => {
    const lines = words.HELP.split('\n').filter((line) => line.startsWith('  init --desktop '))
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/\[--dry-run\]/)
    expect((await run('init', '--help')).out).toEqual([words.HELP])
  })

  it('lists a line for each command in the help (two for init), and the exit codes', () => {
    expect([...new Set(words.HELP.split('\n').filter((line) => /^ {2}\w/.test(line)).map((line) => line.trim().split(' ')[0]))]).toEqual(['init', 'build', 'check', 'doctor', 'hash', 'pack', 'release', 'listing', 'test', 'start', 'dev', 'linux', 'preview'])
    expect(words.HELP).toContain('exit codes: 0 nothing found, 1 problems found, 2 the command line was wrong')
  })

  it('exits 2 with the help on stderr for no command and for an unknown one', async () => {
    expect(await run()).toEqual({ code: 2, out: [], err: [words.usageError(words.noCommand), words.HELP] })
    expect(await run('deploy')).toEqual({ code: 2, out: [], err: [words.usageError(words.unknownCommand('deploy')), words.HELP] })
    expect((await run('toString')).code).toBe(2)
  })

  it('exits 2 for an option the command does not take', async () => {
    expect(await run('check', '--nope')).toEqual({ code: 2, out: [], err: [words.usageError(words.unknownOption('check', '--nope'))] })
    expect(await run('doctor', '--score-hints')).toMatchObject({ code: 2 })
  })

  it('runs start as dev: one module behind both names, so the same options and the same answers', async () => {
    expect(await run('start', '--nope')).toEqual({ code: 2, out: [], err: [words.usageError(words.unknownOption('start', '--nope'))] })
    expect(await run('dev', '--nope')).toEqual({ code: 2, out: [], err: [words.usageError(words.unknownOption('dev', '--nope'))] })
    const started = await run('start', '--config', 'nothing-here.json')
    expect(started.code).toBe(1)
    expect(started).toEqual(await run('dev', '--config', 'nothing-here.json'))
  })

  it('opens a command with the update line on standard error, and help, the version and a wrong command line ask nothing', async () => {
    const line = words.updateAvailable('9.0.0', SDK_VERSION, words.updateByRunning('npm install --global orivon-sdk@latest'))
    let asked = 0
    const run = async (...argv: string[]): Promise<{ code: number, out: string[], err: string[] }> => {
      const out: string[] = []
      const err: string[] = []
      const updateNotice = (): Promise<string> => { asked += 1; return Promise.resolve(line) }
      const code = await main(argv, { cwd: FIXTURES, env: {}, out: (said) => out.push(said), err: (said) => err.push(said), updateNotice })
      return { code, out, err }
    }
    const checked = await run('check', '--config', 'bad/orivon-sdk.json')
    expect(checked.code).toBe(1)
    expect(checked.err[0]).toBe(line)
    expect(checked.err.filter((said) => said === line)).toHaveLength(1)
    expect(asked).toBe(1)
    for (const argv of [['help'], ['--version'], [], ['deploy'], ['check', '--nope']]) await run(...argv)
    expect(asked).toBe(1)
  })

  it('prints nothing more when there is no newer version', async () => {
    const err: string[] = []
    await main(['check', '--config', 'good/orivon-sdk.json'], { cwd: FIXTURES, env: {}, out: () => undefined, err: (said) => err.push(said), updateNotice: () => Promise.resolve(undefined) })
    expect(err).toEqual([])
  })

  it('runs a command and gives back its exit code: 0 for the good site, 1 for the bad one', async () => {
    expect((await run('check', '--config', 'good/orivon.json')).code).toBe(0)
    expect((await run('check', '--config=bad/orivon.json')).code).toBe(1)
  })
})

describe('the orivon-sdk file', () => {
  const node = (...argv: string[]): SpawnSyncReturns<string> =>
    spawnSync(process.execPath, ['--no-experimental-transform-types', CLI, ...argv], { cwd: FIXTURES, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } })

  it('runs under Node as it is, by stripping types with the transform off, and ends with the code of the command', () => {
    const good = node('check', '--config', 'good/orivon.json')
    expect(good.stderr).toBe('')
    expect(good.stdout).toContain(words.closing(REAL.developerMode === true))
    expect(good.status).toBe(0)
    expect(node('check', '--config', 'bad/orivon.json').status).toBe(1)
    expect(node('nonsense').status).toBe(2)
    expect(node('--version')).toMatchObject({ status: 0, stdout: `${words.versionLine(SDK_VERSION, words.doctorSyncedAt(REAL.commit, REAL.orivonVersion))}\n`, stderr: '' })
  })

  it('is an executable script that starts with a shebang for node', () => {
    expect(readFileSync(CLI, 'utf8').startsWith('#!/usr/bin/env node\n')).toBe(true)
    if (process.platform !== 'win32') expect(statSync(CLI).mode & 0o111).not.toBe(0)
  })
})
