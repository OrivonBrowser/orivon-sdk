// The scanner reads one file with TypeScript's parser: the import of each Node or Electron module where it is written,
// each member where it is used with its arguments folded to literals, and the other modules the file loads.
import { describe, expect, it } from 'vitest'
import { scanSource } from '../src/detect/scan.ts'
import type { ScannedUse } from '../src/detect/scan.ts'
import { exportedConstants } from '../src/detect/source.ts'
import type { Literal } from '../src/detect/types.ts'

/** The uses of `text` without the notes of their arguments, which the tests of notes read. */
const usesOf = (text: string, file = 'main.ts', packages: readonly string[] = []): ScannedUse[] =>
  scanSource(text, file, { packages: new Set(packages) }).uses.map(({ notes: _notes, ...use }) => use)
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
  it('names the main side of @electron/remote as a module of its own, and the rest of @electron/remote as electron', () => {
    const text = [
      "const remoteMain = require('@electron/remote/main')",
      "import { enable } from '@electron/remote/main'",
      "import { getCurrentWindow, dialog } from '@electron/remote'",
      "require('@electron/remote/main').initialize()",
      'remoteMain.enable(getCurrentWindow().webContents)',
      "dialog.showOpenDialog({ properties: ['openFile'] })",
      'enable(null)'
    ].join('\n')
    expect(usesOf(text).map((use) => `${use.module} ${use.member ?? ''} ${String(use.line)}`)).toEqual([
      '@electron/remote/main  1',
      '@electron/remote/main  2',
      'electron  3',
      '@electron/remote/main  4',
      '@electron/remote/main initialize 4',
      '@electron/remote/main enable 5',
      'electron getCurrentWindow 5',
      'electron dialog.showOpenDialog 6',
      '@electron/remote/main enable 7'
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
      'server.listen(changing, { ...{ port: 1 } }, `${changing}`, PORT + 1)',
      'changing += 1'
    ].join('\n')
    expect(listens(text).map((use) => use.args)).toEqual([
      [null, '127.0.0.1'],
      [9091, 'plain', '127.0.0.1:8080', [1, 'a', null], { port: 9091, host: '127.0.0.1', ready: null }, true, null, 8081, -1, 8080],
      [null, null, null, null]
    ])
  })

  it('stop at a constant that names itself, a destructured one, and a let the file assigns again', () => {
    const text = [
      "import net from 'node:net'",
      'const LOOP = LOOP',
      'const { port } = { port: 1 }',
      'let PORT = 8080',
      'net.createServer().listen(LOOP, port, PORT)',
      'PORT = 8081'
    ].join('\n')
    expect(listens(text).map((use) => use.args)).toEqual([[null, null, null]])
  })
})

describe('the page\'s own APIs', () => {
  it('are fetch, navigator\'s members and orivon\'s, as globals, through window, and through getOrivon(); a name declared again is not one', () => {
    const text = [
      "const page = await orivon.fetch('docs.orivonstack.eth')",
      'await window.orivon.getStandards()',
      "const feed = await fetch('https://example.com/feed.xml')",
      'await navigator.mediaDevices.getUserMedia({ video: true })',
      "if (typeof orivon === 'undefined' || 'hid' in navigator) throw new Error('no')",
      "function local (fetch) { return fetch('x') }",
      "import { getOrivon } from '@orivon/site'",
      "getOrivon()?.fetch('ipfs://bafy')"
    ].join('\n')
    expect(usesOf(text, 'main.js')).toEqual([
      { module: 'orivon', member: 'fetch', args: ['docs.orivonstack.eth'], line: 1, column: 27 },
      { module: 'orivon', member: 'getStandards', args: [], line: 2, column: 21 },
      { module: 'web', member: 'fetch', args: ['https://example.com/feed.xml'], line: 3, column: 20 },
      { module: 'web', member: 'navigator.mediaDevices.getUserMedia', args: [{ video: true }], line: 4, column: 30 },
      { module: 'orivon', member: 'fetch', args: ['ipfs://bafy'], line: 8, column: 14 }
    ])
  })

  it('are orivon\'s too where the page imports orivon from orivon-sdk or @orivon/site, by name, renamed or through the namespace; another package\'s orivon is not', () => {
    const text = [
      "import { orivon } from 'orivon-sdk'",
      "import { orivon as page } from '@orivon/site'",
      "import * as sdk from 'orivon-sdk'",
      "import { orivon as other } from 'another-package'",
      "await orivon.fetch('docs.orivonstack.eth')",
      'await page.getStandards()',
      "await sdk.orivon.resolve('example.com')",
      "await other.fetch('x')",
      "await sdk.isOrivon()"
    ].join('\n')
    expect(usesOf(text, 'main.js')).toEqual([
      { module: 'orivon', member: 'fetch', args: ['docs.orivonstack.eth'], line: 5, column: 14 },
      { module: 'orivon', member: 'getStandards', args: [], line: 6, column: 12 },
      { module: 'orivon', member: 'resolve', args: ['example.com'], line: 7, column: 18 }
    ])
  })

  it('read the sockets dgram and net make, and the methods called on them', () => {
    const text = [
      "import dgram from 'node:dgram'",
      "import net from 'node:net'",
      "const socket = dgram.createSocket('udp4')",
      'socket.bind(6881)',
      "socket.send('ping', 6881, 'router.example.com')",
      "new net.Socket().connect(6667, 'irc.libera.chat')"
    ].join('\n')
    expect(usesOf(text).filter((use) => use.member?.startsWith('Socket.') === true)).toEqual([
      { module: 'dgram', member: 'Socket.bind', args: [6881], line: 4, column: 8 },
      { module: 'dgram', member: 'Socket.send', args: ['ping', 6881, 'router.example.com'], line: 5, column: 8 },
      { module: 'net', member: 'Socket.connect', args: [6667, 'irc.libera.chat'], line: 6, column: 18 }
    ])
  })
})

describe('a <webview> tag', () => {
  const text = [
    'export const View = () => <webview src="https://example.com/watch" />',
    'export const Other = ({ url }) => <webview src={url}></webview>',
    "document.body.innerHTML = '<div><webview src=\"https://site.example\"></webview></div>'",
    "document.body.innerHTML = '<webview src=\"' + prompt('Which site?') + '\"></webview>'",
    'const page = `',
    "  <webview src=\"https://docs.example/${'path'}\">",
    '  <webview src="https://videos.example/${id}">`'
  ].join('\n')
  const tags = (): ScannedUse[] => scanSource(text, 'main.tsx').uses.filter((use) => use.member === 'webview')

  it('is a use of the web\'s webview at its <, in JSX and in a string of HTML, whole or made from parts, with the address it shows', () => {
    expect(tags().map(({ notes: _notes, ...use }) => use)).toEqual([
      { module: 'web', member: 'webview', args: ['https://example.com/watch'], line: 1, column: 27 },
      { module: 'web', member: 'webview', args: [null], line: 2, column: 35 },
      { module: 'web', member: 'webview', args: ['https://site.example'], line: 3, column: 33 },
      { module: 'web', member: 'webview', args: [null], line: 4, column: 28 },
      { module: 'web', member: 'webview', args: ['https://docs.example/path'], line: 6, column: 3 },
      { module: 'web', member: 'webview', args: [null], line: 7, column: 3 }
    ])
  })

  it('notes the text an address made from parts starts with', () => {
    expect(tags().map((use) => use.notes)).toEqual([undefined, undefined, undefined, [{ head: '', built: true }], undefined, [{ head: 'https://videos.example/', built: true }]])
  })

  it('is not a word in a comment or a tag of another name', () => {
    expect(scanSource("// <webview src=\"https://a.example\">\nconst a = '<webviews>'\nconst b = '<web-view src=\"x\">'", 'main.js').uses).toEqual([])
  })
})

describe('the notes of an argument that does not fold', () => {
  it('say what a rule needs: the text it starts with, made from parts, a path picked in a dialog, a size the code sets, a function', () => {
    const text = [
      "import { dialog } from 'electron'",
      "import { readFile } from 'node:fs/promises'",
      "import fs from 'node:fs'",
      "import net from 'node:net'",
      'const picked = await dialog.showOpenDialog({})',
      'readFile(picked.filePaths[0])',
      'const [first] = picked.filePaths',
      'readFile(first)',
      'const { filePath } = await dialog.showSaveDialog({})',
      'fs.writeFileSync(filePath, new Uint8Array(512 * 1024 * 1024))',
      'for (const path of dialog.showOpenDialogSync({})) readFile(path)',
      "const host = ['irc', 'libera', 'chat'].join('.')",
      'net.connect(6667, host, () => undefined)',
      'net.connect(6667, `${host}.example`)',
      'readFile(`/notes/${name}`, Buffer.alloc(2 * 1024))',
      'readFile(name)'
    ].join('\n')
    const noted = scanSource(text, 'main.ts').uses.filter((use) => use.member !== null && !use.member.startsWith('dialog')).map((use) => [use.member, use.line, use.notes])
    expect(noted).toEqual([
      ['readFile', 6, [{ picked: true }]],
      ['readFile', 8, [{ picked: true }]],
      ['writeFileSync', 10, [{ picked: true }, { size: 536870912 }]],
      ['readFile', 11, [{ picked: true }]],
      ['connect', 13, [null, { built: true }, { fn: true }]],
      ['connect', 14, [null, { head: '', built: true }]],
      ['readFile', 15, [{ head: '/notes/', built: true }, { size: 2048 }]],
      ['readFile', 16, undefined]
    ])
  })
})

describe('folding', () => {
  it('joins strings with +, reads new URL of strings, and takes a constant one module of the project exports', () => {
    const text = [
      "import net from 'node:net'",
      "import { HOST, PORT, MISSING } from './config.ts'",
      "import port from './port.ts'",
      "const BASE = 'https://api.example.com'",
      'net.connect(PORT, HOST)',
      "net.connect(port, BASE + '/v1', 'n' + 1)",
      "net.connect(new URL('/v1', BASE), new URL(`${BASE}/x`).href, MISSING, 1 + 1)"
    ].join('\n')
    const values: Record<string, Record<string, Literal>> = { './config.ts': { HOST: 'irc.libera.chat', PORT: 6667 }, './port.ts': { default: 8080 } }
    const imported = (specifier: string, name: string): Literal | undefined => values[specifier]?.[name]
    expect(scanSource(text, 'main.ts', { imported }).uses.filter((use) => use.member === 'connect').map((use) => use.args)).toEqual([
      [6667, 'irc.libera.chat'],
      [8080, 'https://api.example.com/v1', 'n1'],
      ['https://api.example.com/v1', null, null, null]
    ])
  })

  it('takes a let or a var no code of the file assigns again as the value its declaration gives it, as a bundler writes a constant', () => {
    const text = [
      "import net from 'node:net'",
      'var first = 1, ADDRESS = `https://feed.example.com/news.json`',
      'let PORT = 6667',
      'var COUNT = 1, TOTAL = 2, PAIR = 3, KEY = 4, EACH = 5, AGAIN = 6',
      'let host = "a"',
      'COUNT++',
      'TOTAL += 1;',
      '[PAIR] = [7];',
      '({ KEY } = { KEY: 8 })',
      'for (EACH of [9]) first',
      'var AGAIN = 7',
      'function later () { host = "b" }',
      'net.connect(PORT, ADDRESS, COUNT, TOTAL, PAIR, KEY, EACH, AGAIN, host, first)'
    ].join('\n')
    expect(usesOf(text).filter((use) => use.member === 'connect').map((use) => use.args)).toEqual([
      [6667, 'https://feed.example.com/news.json', null, null, null, null, null, null, null, 1]
    ])
  })

  it('reads what a module exports as a constant: export const, a const exported by name, and a default; not a let it assigns again, nor what it imports', () => {
    const text = [
      "export const HOST = 'irc.libera.chat'",
      'const PORT = 6667',
      'let LATER = 1',
      'LATER = 2',
      'export { PORT, LATER, PORT as ALSO }',
      'export default `${HOST}:${PORT}`',
      "import { OTHER } from './other.ts'",
      'export { OTHER }'
    ].join('\n')
    expect(Object.fromEntries(exportedConstants(text, 'config.ts'))).toEqual({ HOST: 'irc.libera.chat', PORT: 6667, ALSO: 6667, default: 'irc.libera.chat:6667' })
  })
})
