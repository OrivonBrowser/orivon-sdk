// `ws` gives a browser a build with no server. A page's code that asks for the server gets the package's Node build, by a Vite
// build and by the SDK's own; code that only connects keeps the browser build. A small package stands for `ws`, shaped as it is.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { asksServerHalf } from '../src/detect/ws-server.ts'
import { plainSite, runCli, writeFolder, writeFolderWithVite } from './docs-pages-support.ts'
import { withShim } from './docs-pages-checks.ts'

vi.setConfig({ testTimeout: 180_000 })

describe('which half of ws a file asks for', () => {
  it('is the server, by name or through what the package was bound to', () => {
    for (const code of [
      "import { WebSocketServer } from 'ws'",
      "import WebSocket, { createWebSocketStream } from 'ws'",
      "const { Server } = require('ws')",
      "const s = new (require('ws').Server)({ port: 1 })",
      "import WebSocket from 'ws'\nnew WebSocket.Server({ noServer: true })",
      "import * as ws from 'ws'\nnew ws.WebSocketServer({})",
      "const W = require('ws')\nnew W.Server({})"
    ]) expect(asksServerHalf(code), code).toBe(true)
  })

  it('is read quickly in a file with a long run of letters and digits', () => {
    const started = Date.now()
    expect(asksServerHalf(`import x from 'ws'\nconst key = '${'0a1b2c3d'.repeat(40_000)}'`)).toBe(false)
    expect(Date.now() - started).toBeLessThan(2000)
  })

  it('is the client for code that only connects, whatever else is named Server', () => {
    for (const code of [
      "import WebSocket from 'ws'\nnew WebSocket('wss://a.example')",
      "import WebSocket from 'ws'\nimport http from 'node:http'\nnew http.Server()",
      "const Server = 1"
    ]) expect(asksServerHalf(code), code).toBe(false)
  })
})

const WS = {
  'node_modules/ws/package.json': JSON.stringify({ name: 'ws', version: '8.0.0', main: 'index.js', browser: 'browser.js', exports: { '.': { browser: './browser.js', import: './wrapper.mjs', require: './index.js' } } }),
  'node_modules/ws/browser.js': "module.exports = function () { throw new Error('THE-BROWSER-HALF') }\n",
  'node_modules/ws/index.js': "class WebSocketServer { half () { return 'THE-NODE-HALF' } }\nmodule.exports = { WebSocketServer }\n",
  'node_modules/ws/wrapper.mjs': "import ws from './index.js'\nexport const WebSocketServer = ws.WebSocketServer\n"
}
const SERVER = "import { WebSocketServer } from 'ws'\ndocument.title = new WebSocketServer().half()\n"
const CLIENT = "import WebSocket from 'ws'\nnew WebSocket('wss://a.example')\n"

const scripts = (dir: string): string => readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.js') && !name.startsWith('orivon-gate')).map((name) => readFileSync(join(dir, name), 'utf8')).join('\n')

async function builtBy (kind: 'plain' | 'vite', main: string): Promise<string> {
  const dir = kind === 'plain'
    ? writeFolder({ ...plainSite(main), ...WS, 'package.json': '{ "name": "acme-ws", "version": "1.0.0", "dependencies": { "ws": "8" } }' })
    : writeFolderWithVite({ ...WS, 'orivon.json': '{ "framework": "vite" }', 'package.json': '{ "name": "acme-ws", "version": "1.0.0", "dependencies": { "ws": "8" } }', 'index.html': '<!doctype html><title>t</title><script type="module" src="/src/main.js"></script>\n', 'src/main.js': main })
  const run = await runCli(dir, ['build'], undefined, 150_000)
  expect(run.code, run.text).toBe(0)
  return scripts(join(dir, 'dist'))
}

describe('build of a page that listens with ws', () => {
  it('takes the Node build, by the SDK\'s own bundler', withShim('aliases', async () => {
    const built = await builtBy('plain', SERVER)
    expect(built).toContain('THE-NODE-HALF')
    expect(built).not.toContain('THE-BROWSER-HALF')
  }))

  it('takes the Node build, by Vite', withShim('aliases', async () => {
    const built = await builtBy('vite', SERVER)
    expect(built).toContain('THE-NODE-HALF')
    expect(built).not.toContain('THE-BROWSER-HALF')
  }))

  it('keeps the browser build for a page that only connects', withShim('aliases', async () => {
    const built = await builtBy('vite', CLIENT)
    expect(built).toContain('THE-BROWSER-HALF')
    expect(built).not.toContain('THE-NODE-HALF')
  }))
})
