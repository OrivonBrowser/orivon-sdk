// What `init` reads of a terminal project: the file Bare runs, and what kind of program its own code shows.
import { describe, expect, it } from 'vitest'
import { pearScript, readTerminalCode, terminalStart } from '../src/terminal/detect.ts'
import type { Fields } from '../src/findings.ts'
import { PACKAGE, terminalProject } from './terminal-support.ts'

const startOf = (pkg: object, files: Record<string, string> = {}): ReturnType<typeof terminalStart> => terminalStart(terminalProject(files), pkg as Fields)

describe('the program of the terminal', () => {
  it('is the file "start" runs with bare, with its arguments and variables', () => {
    expect(startOf(PACKAGE)).toEqual({ run: 'bin.mjs', args: ['--no-updates'], env: {}, from: 'start', others: [] })
    expect(startOf({ scripts: { start: 'DEBUG=1 ./node_modules/.bin/bare ./bin.mjs --message "two words"' } })).toMatchObject({ args: ['--message', 'two words'], env: { DEBUG: '1' } })
  })

  it('is else the program of "bin" that bare runs: its first line says so, or the project has Bare and it says nothing', () => {
    const other = { name: '@me/notes', bin: { other: './other.js', notes: './cli.js' } }
    const files = { 'other.js': '#!/usr/bin/env bare\n', 'cli.js': '#!/usr/bin/env bare\n' }
    expect(startOf(other, files)).toEqual({ run: 'cli.js', args: [], env: {}, from: 'bin', others: ['other'] })
    expect(startOf({ ...other, name: 'x' }, files)).toMatchObject({ run: 'other.js', others: ['notes'] })
    expect(startOf({ bin: 'bin.mjs', dependencies: { bare: '1' } })).toMatchObject({ run: 'bin.mjs', from: 'bin' })
  })

  it.each([
    ['a bin that node runs', { bin: 'cli.js', devDependencies: { bare: '1' } }, { 'cli.js': '#!/usr/bin/env node\n' }],
    ['a bin that says nothing in a project without Bare', { bin: 'bin.mjs' }, {}],
    ['a bin beside a start that node runs', { bin: 'cli.js', scripts: { start: 'node app.js' } }, { 'cli.js': '#!/usr/bin/env bare\n' }],
    ['a bin that is not there, or outside', { bin: { a: 'none.js', b: '../x.js' }, devDependencies: { bare: '1' } }, {}],
    ['a runtime of another name', { bin: 'cli.js' }, { 'cli.js': '#!/usr/bin/env bareword\n' }]
  ])('is not %s', (_name, pkg, files) => {
    expect(startOf(pkg, files)).toBeUndefined()
  })

  it('a start by `pear run` is told apart', () => {
    expect(pearScript({ scripts: { dev: 'pear run --dev .' } })).toEqual({ script: 'dev', command: 'pear run --dev .' })
    expect(pearScript({ scripts: { start: 'bare bin.mjs', dev: 'vite' } })).toBeUndefined()
  })
})

describe('the kind of the program', () => {
  const kindOf = (files: Record<string, string>): unknown => readTerminalCode(terminalProject(files), 'bin.mjs')

  it('a command, though its worker joins a swarm to look for others', () => {
    expect(kindOf({})).toEqual({ kind: 'command', daemon: false })
    expect(kindOf({ 'app.js': "require('bare-daemon').spawn(process, [])\n" })).toEqual({ kind: 'command', daemon: true })
  })

  it.each([
    ['bare-tui', "const { Program } = require('bare-tui')\n"],
    ['the second screen', "stream.write('\\x1b[?1049h')\n"]
  ])('a full-screen program, by %s', (_name, code) => {
    expect(kindOf({ 'app.js': code })).toMatchObject({ kind: 'screen' })
  })

  it.each([
    ['a server it makes', 'const server = dht.createServer()\nserver.listen(keys)\n'],
    ['a topic it serves, in a worker', "swarm.join(topic, { server: true, client: false })\n"]
  ])('a service, by %s', (_name, code) => {
    expect(kindOf({ 'workers/main.js': code })).toMatchObject({ kind: 'service' })
  })
})
