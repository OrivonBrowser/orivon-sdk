// `init` in an Electron app whose main loads its page over a scheme it serves itself (`protocol.handle('app', ...)`, then
// `loadURL('app://...')`): a file main loads as well is a placeholder or a page of development, not the page. The `page` row
// says the page is served over the app's own scheme and is named by hand, with the file the handler names where its code
// writes one out; a page a bundler config writes is still taken, as for FreeTube.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { main } from '../src/main.ts'
import type { Io } from '../src/main.ts'
import * as words from '../src/words.ts'
import { writeFolder } from './docs-pages-support.ts'
import { withoutInvite } from './init-invite-support.ts'

const pkg = (fields: Record<string, unknown>): string => `${JSON.stringify({ name: 'app', version: '1.0.0', ...fields }, null, 2)}\n`
const lines = (...rows: string[]): string => `${rows.join('\n')}\n`

async function init (cwd: string): Promise<{ code: number, out: string[] }> {
  const out: string[] = []
  const io: Io = { cwd, env: { PATH: '/nonexistent' }, out: (line) => out.push(line), err: (line) => out.push(line) }
  return { code: await main(['init'], io), out }
}

const row = (out: readonly string[], label: string): string[] | undefined => out.find((line) => line.startsWith(`  ${label} `))?.trim().split(/ {3,}/)

/** A main that shows `loading.html` while it starts in development and serves its page over `app://` itself, with `handler` as the handler's body. */
const ownScheme = (handler: string): string => lines(
  "const { app, BrowserWindow, net, protocol } = require('electron')",
  "const path = require('node:path')",
  'const BUILD_ROOT = `${__dirname}/..`',
  "app.on('ready', () => {",
  `  protocol.handle('app', (request) => { ${handler} })`,
  '  const win = new BrowserWindow({})',
  "  if (process.env.DEV) win.loadURL(`file://${__dirname}/loading.html`)",
  "  else win.loadURL('app://actual/')",
  '})'
)

const APP = { 'package.json': pkg({ main: 'main/index.js', devDependencies: { electron: '43.4.0' } }), 'main/loading.html': '<!doctype html>\n' }

describe('init in an app whose main serves its page over a scheme of its own', () => {
  it('says so on the page row, with the page the handler names, and writes no page', async () => {
    const handler = "const file = path.normalize(`${BUILD_ROOT}/client-build/index.html`); return net.fetch(`file:///${file}`)"
    const root = writeFolder({ ...APP, 'main/index.js': ownScheme(handler) })
    const ran = await init(root)
    expect(row(ran.out, 'page')).toEqual(['page', words.electronNoneFound, words.electronPageOwnScheme('app', 'client-build/index.html')])
    expect(ran.code).toBe(1)
    expect(withoutInvite(JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as Record<string, unknown>)).toEqual({ electron: { main: 'main/index.js' } })
  })

  it('offers the index.html of the folder the handler names, and nothing where the handler names no folder of the project', async () => {
    const folder = "const at = path.resolve(BUILD_ROOT, 'client-build'); return net.fetch(`file:///${at}${new URL(request.url).pathname}`)"
    expect(row((await init(writeFolder({ ...APP, 'main/index.js': ownScheme(folder) }))).out, 'page')?.[2]).toBe(words.electronPageOwnScheme('app', 'client-build/index.html'))
    const computed = 'return net.fetch(`file:///${path.join(__dirname, new URL(request.url).pathname)}`)'
    expect(row((await init(writeFolder({ ...APP, 'main/index.js': ownScheme(computed) }))).out, 'page')?.[2]).toBe(words.electronPageOwnScheme('app', undefined))
  })

  it('takes the file main loads where the scheme it loads is not one main serves', async () => {
    const main = ownScheme("return net.fetch('file:///index.html')").replace("protocol.handle('app'", "protocol.handle('other'")
    const ran = await init(writeFolder({ ...APP, 'main/index.js': main }))
    expect(row(ran.out, 'page')).toEqual(['page', 'main/loading.html'])
  })

  it('takes the page a bundler config writes, which the address of its own scheme names, as for FreeTube', async () => {
    const root = writeFolder({
      'package.json': pkg({ main: './dist/main.js', devDependencies: { electron: '43.4.0' }, scripts: { pack: 'webpack --config webpack.renderer.config.js && webpack --config webpack.main.config.js' } }),
      'webpack.main.config.js': "module.exports = { name: 'main', entry: { main: path.join(__dirname, 'src/main/index.js') } }\n",
      'webpack.renderer.config.js': "module.exports = { name: 'renderer', output: { path: path.join(__dirname, 'dist') }, plugins: [new HtmlWebpackPlugin({ filename: 'index.html' })] }\n",
      'src/main/index.js': lines(
        "import { app, BrowserWindow, protocol } from 'electron'",
        "import path from 'node:path'",
        "import { readFile } from 'node:fs/promises'",
        "protocol.handle('app', async (request) => new Response(await readFile(path.join(__dirname, new URL(request.url).pathname))))",
        "const ROOT = process.env.NODE_ENV === 'development' ? 'http://localhost:9080' : 'app://bundle/index.html'",
        'app.whenReady().then(() => new BrowserWindow({}).loadURL(ROOT))'
      )
    })
    const ran = await init(root)
    expect(row(ran.out, 'page')).toEqual(['page', 'dist/index.html'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
  })
})
