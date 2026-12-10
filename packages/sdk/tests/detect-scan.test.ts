// The scanner reads one file with TypeScript's parser: the import of each Node or Electron module where it is written,
// each member where it is used with its arguments folded to literals, and the other modules the file loads.
import { describe, expect, it } from 'vitest'
import { scanSource } from '../src/detect/scan.ts'
import type { ScannedUse } from '../src/detect/scan.ts'

const usesOf = (text: string, file = 'main.ts', packages: readonly string[] = []): ScannedUse[] => scanSource(text, file, { packages: new Set(packages) }).uses
const listens = (text: string): ScannedUse[] => usesOf(text).filter((use) => use.member === 'Server.listen')

describe('a use and where it is written', () => {
  it('puts the import of a module at its statement and each member at its name, with the arguments of the call', () => {
    const text = [
      "import http from 'node:http'",
      "import { readFile } from 'node:fs/promises'",
      '',
      'const server = http.createServer(async (_request, response) => {',
      "  response.end(await readFile('note.txt', 'utf8'))",
      '})',
      "server.listen(8080, '127.0.0.1')"
    ].join('\n')
    expect(usesOf(text)).toEqual([
      { module: 'http', member: null, args: [], line: 1, column: 1 },
      { module: 'fs/promises', member: null, args: [], line: 2, column: 1 },
      { module: 'http', member: 'createServer', args: [null], line: 4, column: 21 },
      { module: 'fs/promises', member: 'readFile', args: ['note.txt', 'utf8'], line: 5, column: 22 },
      { module: 'http', member: 'Server.listen', args: [8080, '127.0.0.1'], line: 7, column: 8 }
    ])
  })

  it('reads a server a call made, chained, assigned later or constructed, as the module\'s Server', () => {
    const text = [
      "import http from 'http'",
      "import * as net from 'net'",
      '',
      'http.createServer().listen(8080)',
      "new http.Server().listen({ port: 8081, host: 'localhost' })",
      'let later',
      'later = net.createServer()',
      'later.listen(8082)'
    ].join('\n')
    expect(listens(text)).toEqual([
      { module: 'http', member: 'Server.listen', args: [8080], line: 4, column: 21 },
      { module: 'http', member: 'Server.listen', args: [{ port: 8081, host: 'localhost' }], line: 5, column: 19 },
      { module: 'net', member: 'Server.listen', args: [8082], line: 8, column: 7 }
    ])
    expect(usesOf(text).filter((use) => use.member === 'Server')).toEqual([{ module: 'http', member: 'Server', args: [], line: 5, column: 10 }])
  })

  it('names a member of fs.promises as one of fs/promises, however the code reaches it', () => {
    const text = [
      "import * as fs from 'node:fs'",
      "const { promises } = require('fs')",
      "const { promises: { writeFile } } = require('fs')",
      "fs.promises.readFile('a')",
      "promises.readFile('b')",
      "writeFile('c', 'd')"
    ].join('\n')
    expect(usesOf(text).filter((use) => use.member !== null)).toEqual([
      { module: 'fs/promises', member: 'readFile', args: ['a'], line: 4, column: 13 },
      { module: 'fs/promises', member: 'readFile', args: ['b'], line: 5, column: 10 },
      { module: 'fs/promises', member: 'writeFile', args: ['c', 'd'], line: 6, column: 1 }
    ])
  })

  it('names Electron\'s members by their path in the module, whichever of its specifiers the code imports', () => {
    const text = [
      "import { app, BrowserWindow } from 'electron'",
      "import { dialog } from 'electron/main'",
      'app.whenReady().then(() => new BrowserWindow({ width: 800 }))',
      "dialog.showOpenDialog({ properties: ['openFile'] })"
    ].join('\n')
    expect(usesOf(text)).toEqual([
      { module: 'electron', member: null, args: [], line: 1, column: 1 },
      { module: 'electron', member: null, args: [], line: 2, column: 1 },
      { module: 'electron', member: 'app.whenReady', args: [], line: 3, column: 5 },
      { module: 'electron', member: 'BrowserWindow', args: [{ width: 800 }], line: 3, column: 32 },
      { module: 'electron', member: 'dialog.showOpenDialog', args: [{ properties: ['openFile'] }], line: 4, column: 8 }
    ])
  })
})

describe('every way code loads a module', () => {
  it('is an import of it: a require, a require of window, an import with =, a re-export, an awaited import() and an import for its effects', () => {
    const text = [
      "const fs = require('fs')",
      "const { promises } = require('node:fs')",
      "import os = require('os')",
      "export { join } from 'node:path'",
      "export * from 'node:url'",
      "const dns = await import('node:dns')",
      "const net = window.require('net')",
      "import 'node:child_process'"
    ].join('\n')
    expect(usesOf(text).map(({ module, member, line, column }) => [module, member, line, column])).toEqual([
      ['fs', null, 1, 12], ['fs', null, 2, 22], ['os', null, 3, 1], ['path', null, 4, 1],
      ['url', null, 5, 1], ['dns', null, 6, 19], ['net', null, 7, 13], ['child_process', null, 8, 1]
    ])
  })

  it('lists the other modules a file loads, for the crawl, and not Node\'s or Electron\'s', () => {
    const text = [
      "import App from './App.tsx'",
      "import { createRoot } from 'react-dom/client'",
      "import '@/styles.css'",
      "import fs from 'node:fs'",
      "import { ipcRenderer } from 'electron'",
      "const later = () => import('./Later.tsx')",
      "export { helper } from '../helper.js'"
    ].join('\n')
    expect(scanSource(text, 'src/main.tsx').imports).toEqual([
      { specifier: './App.tsx', line: 1, column: 1 },
      { specifier: 'react-dom/client', line: 2, column: 1 },
      { specifier: '@/styles.css', line: 3, column: 1 },
      { specifier: './Later.tsx', line: 6, column: 21 },
      { specifier: '../helper.js', line: 7, column: 1 }
    ])
  })

  it('takes a bare name the project depends on for that package, and node: for Node\'s module whatever it depends on', () => {
    const text = "import { Buffer } from 'buffer'\nimport { EventEmitter } from 'node:events'\nimport { inspect } from 'util'"
    expect(usesOf(text, 'main.ts', ['buffer', 'events']).map((use) => use.module)).toEqual(['events', 'util'])
    expect(scanSource(text, 'main.ts', { packages: new Set(['buffer']) }).imports.map((found) => found.specifier)).toEqual(['buffer'])
    expect(usesOf(text).map((use) => use.module)).toEqual(['buffer', 'events', 'util'])
  })
})

describe('what is not a use', () => {
  it('is a comment, a string, a type and an import of types alone', () => {
    const text = [
      "// import fs from 'fs'",
      "const text = \"require('fs')\"",
      "import type { Stats } from 'fs'",
      "import { type Dirent } from 'node:fs'",
      "export type { Stats as S } from 'fs'",
      "let size: typeof import('fs').statSync",
      "/* http.createServer().listen(8080) */"
    ].join('\n')
    expect(scanSource(text, 'main.ts')).toEqual({ uses: [], imports: [] })
  })

  it('is a name a nearer scope declares again, such as a parameter, and an import() nothing awaits is a load and no binding', () => {
    const text = [
      "import { readFile } from 'fs/promises'",
      "function local (readFile) { return readFile('x') }",
      "readFile('y')",
      "const later = import('node:net')",
      'later.createServer()'
    ].join('\n')
    expect(usesOf(text).filter((use) => use.member !== null)).toEqual([{ module: 'fs/promises', member: 'readFile', args: ['y'], line: 3, column: 1 }])
    expect(usesOf(text).filter((use) => use.member === null).map((use) => use.module)).toEqual(['fs/promises', 'net'])
  })
})

describe('the arguments of a call', () => {
  it('fold to literals: numbers, strings, templates, constants of the file in scope, arrays and option objects', () => {
    const text = [
      "import net from 'node:net'",
      'const server = net.createServer()',
      "const HOST = '127.0.0.1'",
      'const PORT = 8080',
      'const ADDRESS = `${HOST}:${PORT}`',
      'function start (PORT) { server.listen(PORT, HOST) }',
      '{',
      '  const PORT = 9091',
      "  server.listen(PORT, `plain`, ADDRESS, [1, 'a', start], { port: PORT, host: HOST, ready () {} }, true, null, 0x1F91, -1, (8080 as number))",
      '}',
      'let changing = 1',
      'server.listen(changing, { ...{ port: 1 } }, `${changing}`, PORT + 1)'
    ].join('\n')
    expect(listens(text).map((use) => use.args)).toEqual([
      [null, '127.0.0.1'],
      [9091, 'plain', '127.0.0.1:8080', [1, 'a', null], { port: 9091, host: '127.0.0.1', ready: null }, true, null, 8081, -1, 8080],
      [null, null, null, null]
    ])
  })

  it('stop at a constant that names itself, a destructured one, and one declared with let', () => {
    const text = [
      "import net from 'node:net'",
      'const LOOP = LOOP',
      'const { port } = { port: 1 }',
      'let PORT = 8080',
      'net.createServer().listen(LOOP, port, PORT)'
    ].join('\n')
    expect(listens(text).map((use) => use.args)).toEqual([[null, null, null]])
  })
})
