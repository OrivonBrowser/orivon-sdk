// A socket or a server the code keeps on a property and opens later: the scanner follows a made object through the property
// it is assigned to, within one file, when the object the property is read from is the one it was assigned on and the path
// is the same. The shapes are those of a torrent client's packages, written here: a class that makes a datagram socket in its
// constructor and binds a port in a method, a function constructor whose prototype binds the socket a caller may pass in,
// and a class that makes a TCP server and listens in its constructor.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { detect } from '../src/detect/index.ts'
import { scanSource } from '../src/detect/scan.ts'
import { FREE_PORTS } from '../src/detect/rules-net.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'

/** The calls of `text` that open a port, as `<module> <member> <args> <line>`. */
const opened = (text: string): string[] =>
  scanSource(text, 'index.js').uses.filter((use) => use.member === 'Socket.bind' || use.member === 'Server.listen')
    .map((use) => `${use.module} ${use.member ?? ''} ${JSON.stringify(use.args)} ${String(use.line)}`)

/** A class that makes its socket in the constructor, keeps it on `this`, and binds a port of the module in a method. */
const ANNOUNCER = [
  "const dgram = require('dgram')",
  "const { EventEmitter } = require('events')",
  '',
  'const DISCOVERY_PORT = 6771',
  '',
  'class Announcer extends EventEmitter {',
  '  constructor () {',
  '    super()',
  "    this.socket = dgram.createSocket({ type: 'udp4', reuseAddr: true })",
  "    this.socket.on('message', (message) => this.emit('peer', message))",
  '  }',
  '',
  '  open () {',
  '    this.socket.bind(DISCOVERY_PORT)',
  '  }',
  '',
  '  close () {',
  '    this.socket.close()',
  '    this.socket = null',
  '  }',
  '}',
  '',
  'module.exports = Announcer',
  ''
].join('\n')

/** A function constructor that keeps a socket the caller passes or one it makes, and whose prototype binds it with the caller's arguments. */
const ROUTER = [
  "var dgram = require('dgram')",
  '',
  'function Router (opts) {',
  '  if (!(this instanceof Router)) return new Router(opts)',
  '  opts = opts || {}',
  "  this.socket = opts.socket || dgram.createSocket('udp4')",
  "  this.socket.on('error', function (error) { console.warn(error) })",
  '}',
  '',
  'Router.prototype.bind = function () {',
  '  this.socket.bind.apply(this.socket, arguments)',
  '}',
  '',
  'Router.prototype.ask = function (node, message) {',
  '  this.socket.send(message, 0, message.length, node.port, node.host)',
  '}',
  '',
  'module.exports = Router',
  ''
].join('\n')

/** A class that makes a TCP server, keeps it on `this`, and listens on the port its owner holds. */
const POOL = [
  "const net = require('net')",
  '',
  'class Pool {',
  '  constructor (owner) {',
  '    this.owner = owner',
  '    this.server = net.createServer()',
  "    this.server.on('connection', (socket) => owner.add(socket))",
  '    this.server.listen(owner.port, () => {',
  '      owner.ready(this.server.address().port)',
  '    })',
  '  }',
  '',
  '  destroy () {',
  '    this.server.close()',
  '    this.server = null',
  '  }',
  '}',
  '',
  'module.exports = Pool',
  ''
].join('\n')

describe('a made object kept on a property', () => {
  it('is read back through this in a method of the same class', () => {
    expect(opened(ANNOUNCER)).toEqual(['dgram Socket.bind [6771] 14'])
  })

  it('is read back through this in a function of the constructor\'s prototype, made where no socket is passed in', () => {
    expect(opened(ROUTER)).toEqual(['dgram Socket.bind [null,null] 11'])
    expect(scanSource(ROUTER, 'index.js').uses.filter((use) => use.member === 'Socket.send').map((use) => use.line)).toEqual([15])
  })

  it('is read back in the constructor that made it', () => {
    expect(opened(POOL)).toEqual(['net Server.listen [null,null] 8'])
  })

  it('is read back through a name that holds this, through another object a name holds, from an object written with it, and where the code makes it unless given one', () => {
    const text = [
      "import dgram from 'node:dgram'",
      "import http from 'node:http'",
      'function Finder () {',
      '  const self = this',
      "  self.socket = dgram.createSocket('udp4')",
      '  setTimeout(function () { self.socket.bind(5353) })',
      '}',
      'const state = {}',
      "state.socket = dgram.createSocket('udp4')",
      'state.socket.bind(6881)',
      "const peers = { inbox: { socket: dgram.createSocket('udp4') } }",
      'peers.inbox.socket.bind(6882)',
      'class Site {',
      '  server = http.createServer()',
      "  start () { this.server.listen(8080, '127.0.0.1') }",
      '}',
      "function open (opts) { const socket = opts.socket ?? dgram.createSocket('udp4'); socket.bind(7000) }",
      'export { Finder, Site, open }'
    ].join('\n')
    expect(opened(text)).toEqual([
      'dgram Socket.bind [5353] 6',
      'dgram Socket.bind [6881] 10',
      'dgram Socket.bind [6882] 12',
      'http Server.listen [8080,"127.0.0.1"] 15',
      'dgram Socket.bind [7000] 17'
    ])
  })

  it('is not followed where the reader cannot be sure the object is the one assigned', () => {
    const text = [
      "import dgram from 'node:dgram'",
      'class Base {',
      "  constructor (opts) { this.socket = dgram.createSocket('udp4'); this.other = opts.socket || dgram.createSocket('udp4'); if (opts.reuse) this.other = opts.socket }",
      '  open () {',
      '    setTimeout(function () { this.socket.bind(1) })',
      '    this.other.bind(2)',
      '  }',
      '  static open () { this.socket.bind(3) }',
      '}',
      'class Child extends Base { open () { this.socket.bind(4) } }',
      'function elsewhere (base) { base.socket.bind(5) }',
      'let state = {}',
      "state.socket = dgram.createSocket('udp4')",
      'state = {}',
      'state.socket.bind(6)',
      "const tools = {}\ntools.fs = require('node:fs')\ntools.fs.readFileSync('a')",
      'export { Child, elsewhere }'
    ].join('\n')
    expect(opened(text)).toEqual([])
    expect(scanSource(text, 'index.js').uses.filter((use) => use.module === 'fs' && use.member !== null)).toEqual([])
  })
})

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** An Electron app whose main loads the three packages, each with one of the shapes above. */
function torrentApp (): Project {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orivon-detect-held-')))
  folders.push(dir)
  const files: Record<string, string> = {
    'package.json': JSON.stringify({ name: 'held-app', version: '1.0.0', main: 'main.js' }),
    'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html' } }),
    'index.html': '<!doctype html>\n<html><body></body></html>\n',
    'main.js': "const { app } = require('electron')\nconst Announcer = require('announcer')\nconst Router = require('router')\nconst Pool = require('pool')\napp.whenReady().then(() => { new Announcer().open(); Router().bind(0); new Pool({ port: 0 }) })\n",
    'node_modules/announcer/package.json': JSON.stringify({ name: 'announcer', version: '1.0.0', main: 'index.js' }),
    'node_modules/announcer/index.js': ANNOUNCER,
    'node_modules/router/package.json': JSON.stringify({ name: 'router', version: '1.0.0', main: 'index.js' }),
    'node_modules/router/index.js': ROUTER,
    'node_modules/pool/package.json': JSON.stringify({ name: 'pool', version: '1.0.0', main: 'index.js' }),
    'node_modules/pool/index.js': POOL
  }
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  const loaded = loadProject(dir)
  if (loaded.project === undefined) throw new Error(loaded.findings.map((finding) => finding.what).join('; '))
  return loaded.project
}

describe('detection of a torrent client\'s sockets', () => {
  it('declares the port a socket on a property binds, under the key of every interface, and warns, naming the line, of each port it cannot read', async () => {
    const found = await detect(torrentApp())
    expect(found.rows.filter((row) => row.permission.startsWith('net.')).map((row) => `${row.permission} ${row.value ?? ''} ${row.file}:${String(row.line)}`)).toEqual([
      'net.udp.bind.network 6771 node_modules/announcer/index.js:14'
    ])
    expect(found.warnings.map((warning) => `${warning.kind} ${warning.file}:${String(warning.line)} ${warning.text}`)).toEqual([
      `built-address node_modules/pool/index.js:8 ${words.warnBuiltAddress('net.tcp.listen.network')}`,
      `built-address node_modules/router/index.js:11 ${words.warnBuiltAddress('net.udp.bind.local')}`,
      `network-reach node_modules/router/index.js:11 ${words.warnNetworkReach('net.udp.bind', '<port>')}`,
      `built-address node_modules/router/index.js:15 ${words.warnBuiltAddress('net.udp.send')}`
    ])
    expect(found.capabilities).toMatchObject({ net: { udp: { bind: { network: ['6771'] } } } })
    expect(FREE_PORTS).toBe('49152-65535')
  })
})
