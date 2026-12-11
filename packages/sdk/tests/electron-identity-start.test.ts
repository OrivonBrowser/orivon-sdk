// The identity script under `start`: a site with no main process whose own source imports `electron` reads as Electron under
// `start` as its built form does. The proxy's page hook places the script's tag in each page that runs a script, once, ahead of the
// first code, and the proxy answers the shim's script from memory under the name `build` gives it. A site that does not import
// `electron`, one that turns the identity off, and an app with a main process get none.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { Detection, Use } from '../src/detect/types.ts'
import { hashed } from '../src/electron/bundles.ts'
import { identityHook } from '../src/electron/identity-script.ts'
import { RELOAD_TAG } from '../src/dev/proxy-reload.ts'
import { warning } from '../src/findings.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { ENV, start } from './dev-site-support.ts'
import { ask, page } from './dev-proxy-support.ts'
import { bootShim } from './electron-support.ts'
import { SHIM, projectOf } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const IDENTITY = 'globalThis.__orivonElectronIdentity = () => undefined\n'
const SCRIPT = hashed('identity', IDENTITY)
const tag = (address: string, electron = '44.9.3'): string => `<script src="${address}" data-orivon-electron="${electron}" data-orivon-chrome=""></script>`
const PAGE = '<!doctype html>\n<html>\n<head>\n  <title>Notes</title>\n  <script src="renderer.js"></script>\n</head>\n<body></body>\n</html>\n'
const QUIET = '<!doctype html>\n<html>\n<head>\n  <title>About</title>\n</head>\n<body>about</body>\n</html>\n'

/** A stand-in for the shim's package that has the identity script beside the boot; `without` leaves it out. */
function identityShim (without = false): string {
  const shim = bootShim()
  if (without) return shim
  const manifest = JSON.parse(readFileSync(join(shim, 'package.json'), 'utf8')) as { exports: Record<string, string> }
  manifest.exports['./electron/identity'] = './dist/electron/identity.js'
  return writeFiles(shim, { 'package.json': JSON.stringify(manifest), 'dist/electron/identity.js': IDENTITY })
}

const use = (given: Partial<Use>): Use => ({ module: 'electron', member: 'ipcRenderer.send', args: [], file: 'renderer.js', line: 1, column: 1, own: true, package: null, role: 'page', ...given })
const detected = (...uses: Use[]): Detection => ({ uses, rows: [], capabilities: {}, warnings: [] })
const site = (file: Record<string, unknown> = {}): Project => projectOf({ 'package.json': '{ "name": "notes", "version": "1.0.0" }\n', 'orivon.json': JSON.stringify({ name: 'Notes', ...file }) })

describe('the identity hook of start', () => {
  it('places the tag in a page that runs a script, ahead of the first code, and names the shim\'s script under the name build gives it', () => {
    const hook = identityHook(() => ({ project: site(), detected: detected(use({})) }), identityShim())
    expect(hook.change(PAGE, 'index.html')).toEqual({
      text: PAGE.replace('  <script src="renderer.js">', `  ${tag(SCRIPT)}\n  <script src="renderer.js">`),
      files: [{ path: SCRIPT, text: IDENTITY }],
      findings: []
    })
    const placed = hook.change(PAGE, 'notes/index.html').text
    expect(placed).toContain(tag(`../${SCRIPT}`))
    expect(hook.change(placed, 'notes/index.html').text, 'once').toBe(placed)
  })

  it('leaves a page that runs no script of its own as it is: the reload script start adds is none of its own', () => {
    const hook = identityHook(() => ({ project: site(), detected: detected(use({})) }), identityShim())
    expect(hook.change(QUIET, 'about.html')).toEqual({ text: QUIET, files: [], findings: [] })
    const reloading = QUIET.replace('</head>', `${RELOAD_TAG}</head>`)
    expect(hook.change(reloading, 'about.html')).toEqual({ text: reloading, files: [], findings: [] })
  })

  it('places nothing for a site whose own source does not import electron, one that turns the identity off, and an app with a main process', () => {
    const shim = identityShim()
    const none = { text: PAGE, files: [], findings: [] }
    expect(identityHook(() => ({ project: site(), detected: detected(use({ own: false, package: 'some-package' })) }), shim).change(PAGE, 'index.html')).toEqual(none)
    expect(identityHook(() => ({ project: site(), detected: detected(use({ module: 'fs', member: 'readFileSync' })) }), shim).change(PAGE, 'index.html')).toEqual(none)
    expect(identityHook(() => ({ project: site({ identifyAsElectron: false }), detected: detected(use({})) }), shim).change(PAGE, 'index.html')).toEqual(none)
    const app = projectOf({ 'main.js': '', 'index.html': PAGE, 'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html' } }) })
    expect(identityHook(() => ({ project: app, detected: detected(use({})) }), shim).change(PAGE, 'index.html')).toEqual(none)
  })

  it('follows the project as it is now: an edit that imports electron places it from the next page on', () => {
    let now = detected()
    const hook = identityHook(() => ({ project: site(), detected: now }), identityShim())
    expect(hook.change(PAGE, 'index.html').text).toBe(PAGE)
    now = detected(use({}))
    expect(hook.change(PAGE, 'index.html').text).toContain(tag(SCRIPT))
  })

  it('leaves the page as it is, and says so for the page, where the shim has no identity script', () => {
    const shim = identityShim(true)
    expect(identityHook(() => ({ project: site(), detected: detected(use({})) }), shim).change(PAGE, 'index.html')).toEqual({ text: PAGE, files: [], findings: [warning('index.html', words.electronShimNoIdentity(shim))] })
  })
})

/** Whether the shim the specs build with has the identity script. */
function shimIdentifies (): boolean {
  try {
    createRequire(join(SHIM, 'package.json')).resolve('@orivon/shim/electron/identity')
    return true
  } catch {
    return false
  }
}

const HTML_SITE = {
  'package.json': '{ "name": "notes", "version": "1.0.0" }\n',
  'index.html': '<!doctype html>\n<html>\n<head>\n  <title>Notes</title>\n  <script type="module" src="app.js"></script>\n</head>\n<body></body>\n</html>\n',
  'about.html': QUIET
}
const IMPORTS = "import { ipcRenderer } from 'electron'\nwindow.send = (text) => ipcRenderer.send('note', text)\n"
const IDENTITY_TAG = /<script src="[^"]*orivon-electron\/identity\.[0-9a-f]{8}\.js" data-orivon-electron="[^"]+" data-orivon-chrome=""><\/script>/g

/** `start` in a folder of pages with `files`, and the two pages as the proxy answers them. */
async function startedSite (file: Record<string, unknown>, script: string): Promise<{ index: string, about: string, port: number }> {
  const project = projectOf({ ...HTML_SITE, 'orivon.json': JSON.stringify({ name: 'Notes', framework: 'html', ...file }), 'app.js': script })
  const run = await start(project.dir, [], {}, { env: { ...ENV, ORIVON_SHIM_ROOT: SHIM } })
  await Promise.race([run.line((line) => line.startsWith('Web3site ready')), run.done.then((code) => { throw new Error(`start ended with ${String(code)}: ${run.out.join(' | ')}`) })])
  const port = run.port ?? 0
  return { index: (await page(port, '/')).text(), about: (await page(port, '/about.html')).text(), port }
}

describe.skipIf(!shimIdentifies())('start in a site with no main process, with a shim that has the identity script', () => {
  it('places the tag once in each page that runs a script, ahead of the first code, and answers the shim\'s script', async () => {
    const { index, about, port } = await startedSite({}, IMPORTS)
    const tags = index.match(IDENTITY_TAG) ?? []
    expect(tags).toHaveLength(1)
    const scripts = [...index.matchAll(/<script\b[^>]*>/g)].map((found) => found[0])
    expect(scripts.slice(0, 3), 'a site that imports electron waits for its permissions: the visitor page\'s tags stand first, as build places them').toEqual(['<script src="/orivon-start/wait/reload.js">', '<script src="orivon-gate/core.js">', '<script src="orivon-gate/gate.js" data-wait="grant">'])
    expect(`${scripts[3] ?? ''}</script>`, 'the identity script is the first script behind the visitor page').toBe(tags[0])
    expect(about.match(IDENTITY_TAG), 'a page that runs no script of its own gets none').toBeNull()
    const address = /src="\/?([^"]+)"/.exec(tags[0] as string)?.[1] ?? ''
    const script = createRequire(join(SHIM, 'package.json')).resolve('@orivon/shim/electron/identity')
    expect(address).toBe(hashed('identity', readFileSync(script)))
    expect((await ask(port, `/${address}`)).text()).toBe(readFileSync(script, 'utf8'))
  })

  it('places none in a site that does not import electron, nor where the identity is turned off', async () => {
    expect((await startedSite({}, 'window.plain = true\n')).index.match(IDENTITY_TAG)).toBeNull()
    expect((await startedSite({ identifyAsElectron: false }, IMPORTS)).index.match(IDENTITY_TAG)).toBeNull()
  })
})
