// `init` in a project that is a program of the terminal: what it takes, what it writes and says, and its one question.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { main } from '../src/main.ts'
import type { Io } from '../src/main.ts'
import * as words from '../src/words.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { packageOf, terminalProject, withTerminal } from './terminal-support.ts'

async function init (cwd: string, argv: string[] = [], answers?: string[]): Promise<{ code: number, out: string, err: string, questions: string[] }> {
  const out: string[] = []
  const err: string[] = []
  const questions: string[] = []
  const queue = [...(answers ?? [])]
  const io: Io = { cwd, env: { PATH: '/nonexistent' }, out: (line) => out.push(line), err: (line) => err.push(line) }
  if (answers !== undefined) {
    io.scripted = true
    io.ask = async (question) => { questions.push(question); return queue.shift() }
  }
  const code = await main(['init', ...argv], io)
  return { code, out: out.join('\n'), err: err.join('\n'), questions }
}

const written = (dir: string): Record<string, unknown> => JSON.parse(readFileSync(join(dir, 'orivon.json'), 'utf8')) as Record<string, unknown>

describe('init in a terminal project', () => {
  it('writes the terminal block with the arguments of start, and says what it found and that it ends with the tab', async () => {
    const dir = terminalProject({ '.gitignore': 'node_modules/\n' })
    const ran = await init(dir)
    expect(ran.err).toBe('')
    expect(ran.code).toBe(0)
    expect(written(dir)['terminal']).toEqual({ run: 'bin.mjs', with: 'bare', kind: 'command', args: ['--no-updates'] })
    expect(written(dir)['capabilities']).toBeUndefined()
    expect(ran.out).toContain(words.initTerminalFound('bin.mjs', 'bare', words.INIT_FROM_START, 'command'))
    expect(ran.out).toContain(words.initTerminalArgs(['--no-updates']))
    expect(ran.out).toContain(words.initTerminalEnds)
    expect(ran.out).toContain(words.terminalNoRunner('bare'))
    expect(ran.out).toContain('npm install -D orivon-bare-wasm@latest')
    expect(readFileSync(join(dir, '.gitignore'), 'utf8')).toContain('dist-orivon/')
  })

  it('asks one question, what the program is, with its guess as the answer', async () => {
    const guessed = terminalProject({ 'app.js': "require('bare-tui')\n" })
    const ran = await init(guessed, [], ['', 'never asked'])
    expect(ran.questions).toHaveLength(1)
    expect(ran.questions[0]).toContain('screen')
    expect(written(guessed)['terminal']).toMatchObject({ kind: 'screen' })
    const said = terminalProject()
    await init(said, [], ['service'])
    expect(written(said)['terminal']).toMatchObject({ kind: 'service' })
  })

  it('takes --kind, past a port its README names and a build of its own, and refuses another word', async () => {
    const dir = terminalProject({ 'README.md': 'http://localhost:3000', 'package.json': packageOf({ scripts: { start: 'bare bin.mjs', build: 'bare-make' } }) })
    expect((await init(dir, ['--kind', 'service'])).code).toBe(0)
    expect(written(dir)['terminal']).toEqual({ run: 'bin.mjs', with: 'bare', kind: 'service' })
    const wrong = terminalProject()
    const ran = await init(wrong, ['--kind', 'daemon'])
    expect(ran.code).toBe(2)
    expect(ran.err).toContain('"command", "screen" or "service"')
    expect(existsSync(join(wrong, 'orivon.json'))).toBe(false)
  })

  it('leaves a program that serves pages to the server, and one with a port in its README', async () => {
    const serves = terminalProject({ 'app.js': "const http = require('bare-http1')\nhttp.createServer().listen(8123)\n" })
    const ran = await init(serves)
    expect(ran.code).toBe(2)
    expect(ran.err).toContain('--port')
    expect(ran.err).toContain('--kind service')
    const named = terminalProject({ 'README.md': 'Open http://localhost:3000' })
    await init(named)
    expect(written(named)['server']).toMatchObject({ port: 3000 })
  })

  it('a service on no port of the web is one of the terminal, and what it connects to is left to the plugin', async () => {
    const dir = terminalProject({ 'app.js': "const net = require('bare-net')\nconst dht = new DHT()\ndht.createServer().listen()\n" })
    expect((await init(dir)).code).toBe(0)
    expect(written(dir)).toMatchObject({ terminal: { kind: 'service' } })
    expect(written(dir)['capabilities']).toBeUndefined()
  })

  it('says of a daemon, and of other programs of "bin", what a site has not', async () => {
    const dir = terminalProject({ 'app.js': "require('bare-daemon')\n", 'other.js': '#!/usr/bin/env bare\n', 'package.json': packageOf({ bin: { 'notes-cli': 'bin.mjs', other: 'other.js' } }) })
    const ran = await init(dir)
    expect(ran.out).toContain(words.initTerminalDaemon)
    expect(ran.out).toContain(words.initTerminalOtherBins(['other']))
  })

  it('stops at a program that `pear run` starts, and says what to do', async () => {
    const dir = terminalProject({ 'package.json': JSON.stringify({ name: 'x', main: 'index.js', pear: { type: 'terminal' }, scripts: { dev: 'pear run --dev .' } }) })
    const ran = await init(dir)
    expect(ran.code).toBe(1)
    expect(ran.out).toContain(words.initTerminalPear('dev', 'pear run --dev .'))
    expect(existsSync(join(dir, 'orivon.json'))).toBe(false)
  })

  it('refuses --framework, and --kind in a project that is no such program', async () => {
    expect((await init(terminalProject(), ['--framework', 'react'])).code).toBe(2)
    const page = writeFiles(terminalProject(), { 'index.html': '<p></p>' })
    const ran = await init(page, ['--kind', 'command'])
    expect(ran.code).toBe(2)
    expect(ran.err).toContain('--kind is only for')
  })

  it('names the installed plugin and asks for no other', async () => {
    const ran = await init(withTerminal(terminalProject()))
    expect(ran.out).toContain('plugins: orivon-bare-wasm 1.0.0')
    expect(ran.out).not.toContain('npm install -D')
  })
})
