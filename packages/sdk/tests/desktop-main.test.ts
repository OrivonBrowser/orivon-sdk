// The main file `init --desktop` writes (`templates/web3site-<framework>/desktop/main.cjs`), run against a stand-in for `electron`
// in every template: the window loads the built page through a scheme of the app's own that is registered before the app is ready,
// that scheme answers the files of `dist/` and nothing outside it, the window keeps web security on, and the app works in a folder
// of its own once it is ready, with no file-system call of the file's own. What only a real Electron can show (that a module script runs from the scheme, where the process of the page is
// working) is left to a run on a desktop; here the calls the file makes, their order and their arguments are held. The folder it
// works in is the one Electron names after the project's package.json, which `init --desktop` gives a name.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { main } from '../src/main.ts'
import { TEMPLATES_ROOT } from '../src/scaffold.ts'
import { temporary } from './bundle-support.ts'

const TEMPLATES = ['react', 'react-js', 'vue', 'vue-js', 'svelte', 'svelte-js']
const BUILT = 'app://dist/index.html'

interface Win {
  options: { webPreferences?: Record<string, unknown> }
  loaded: string[]
  files: string[]
  openHandler?: (details: { url: string }) => { action: string }
  navigate?: (event: { preventDefault: () => void }, url: string) => void
}

type Handler = (request: Request) => Promise<Response> | Response

interface Ran {
  /** What the file did, in order: `scheme`, `ready`, `chdir`, `handle`, `window`. */
  steps: string[]
  schemes: Array<{ scheme: string, privileges: Record<string, boolean> }>
  handled: Map<string, Handler>
  windows: Win[]
  chdirs: string[]
  opened: string[]
  /** Every address the file asked `net.fetch` to read. */
  fetched: string[]
}

interface Setup {
  /** The folder that holds `dist/`, which the file sees as `__dirname`. */
  folder?: string
  userData?: string
  /** The folder Electron keeps the folders of its apps in, with the one of this app, named as Electron names it, in place of `userData`. */
  config?: string
  env?: Record<string, string>
  /** A process that can change its folder, as the main process of Electron can; Orivon's page has no `chdir`. */
  chdir?: boolean
  /** A folder Electron has not made: `chdir` to it throws, as Node's does. */
  absent?: boolean
}

/** `net.fetch` of a file: address, answering what Chromium does: the bytes of a file, and a failure for a folder or a file that is not there. */
async function fetchFile (url: string): Promise<Response> {
  const text = await readFile(fileURLToPath(url))
  return new Response(text, { status: 200, headers: { 'content-type': url.endsWith('.js') ? 'text/javascript' : 'text/html' } })
}

/** The name Electron gives the app whose main file is in `folder`: the `productName` or else the `name` of the package.json beside it, and `Electron` where it holds neither. */
function appNameOf (folder: string): string {
  const pkg = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { productName?: string, name?: string }
  return pkg.productName ?? pkg.name ?? 'Electron'
}

/** Runs the main file of `template` once the stand-in app is ready; the calls it made. */
async function run (template: string, setup: Setup = {}): Promise<Ran> {
  const file = join(TEMPLATES_ROOT, `web3site-${template}`, 'desktop/main.cjs')
  const ran: Ran = { steps: [], schemes: [], handled: new Map(), windows: [], chdirs: [], opened: [], fetched: [] }
  const userData = setup.userData ?? (setup.config === undefined ? join(temporary(), 'user-data') : join(setup.config, appNameOf(setup.folder ?? '/app')))
  let ready: () => void = () => undefined
  const whenReady = new Promise<void>((resolve) => { ready = resolve })
  class BrowserWindow {
    static getAllWindows (): Win[] { return ran.windows }
    readonly win: Win
    webContents: object
    constructor (options: Win['options']) {
      ran.steps.push('window')
      this.win = { options, loaded: [], files: [] }
      ran.windows.push(this.win)
      this.webContents = {
        setWindowOpenHandler: (handler: NonNullable<Win['openHandler']>) => { this.win.openHandler = handler },
        on: (event: string, handler: NonNullable<Win['navigate']>) => { if (event === 'will-navigate') this.win.navigate = handler }
      }
    }

    loadURL (url: string): void { this.win.loaded.push(url) }
    loadFile (path: string): void { this.win.files.push(path) }
  }
  const electron = {
    app: {
      getName: () => appNameOf(setup.folder ?? '/app'),
      getPath: (name: string) => (name === 'userData' ? userData : '/nowhere'),
      whenReady: () => whenReady,
      on: () => undefined,
      quit: () => undefined
    },
    BrowserWindow,
    net: { fetch: (url: string) => { ran.fetched.push(url); return fetchFile(url) } },
    protocol: {
      registerSchemesAsPrivileged: (schemes: Ran['schemes']) => { ran.steps.push('scheme'); ran.schemes.push(...schemes) },
      handle: (scheme: string, handler: Handler) => { ran.steps.push('handle'); ran.handled.set(scheme, handler) }
    },
    shell: { openExternal: (url: string) => { ran.opened.push(url) } }
  }
  const remote = { initialize: () => undefined, enable: () => undefined }
  const node = (name: string): unknown => (name === 'electron' ? electron : name === '@electron/remote/main' ? remote : name.startsWith('node:') ? createNode(name) : undefined)
  const process = {
    env: setup.env ?? {},
    platform: 'linux',
    ...(setup.chdir === false ? {} : { chdir: (folder: string) => {
      ran.steps.push('chdir')
      if (setup.absent === true) throw Object.assign(new Error(`ENOENT: no such file or directory, chdir '${folder}'`), { code: 'ENOENT' })
      ran.chdirs.push(folder)
    } })
  }
  const module = { exports: {} }
  new Function('require', 'module', 'exports', '__dirname', 'process', readFileSync(file, 'utf8'))(node, module, module.exports, setup.folder ?? '/app', process)
  ran.steps.push('ready')
  ready()
  await whenReady
  // The callbacks of `then` run after this turn.
  await new Promise<void>((resolve) => { setTimeout(resolve, 0) })
  return ran
}

const createNode = (name: string): unknown => (globalThis as unknown as { process: { getBuiltinModule: (name: string) => unknown } }).process.getBuiltinModule(name)

/** A folder holding `dist/` with a page and a script, and a file beside `dist/` that must never be served. */
function built (): string {
  const folder = temporary()
  mkdirSync(join(folder, 'dist/assets'), { recursive: true })
  mkdirSync(join(folder, 'dist-old'), { recursive: true })
  writeFileSync(join(folder, 'dist/index.html'), '<!doctype html><title>page</title>')
  writeFileSync(join(folder, 'dist/assets/index-abc.js'), 'export default 1')
  writeFileSync(join(folder, 'dist-old/index.html'), 'an older build')
  writeFileSync(join(folder, 'secret.txt'), 'outside dist')
  return folder
}

describe.each(TEMPLATES)('the main file of the %s template', (template) => {
  it('registers a standard, secure scheme of the app\'s own before the app is ready, and answers it once ready', async () => {
    const ran = await run(template)
    expect(ran.schemes).toHaveLength(1)
    expect(ran.schemes[0]).toMatchObject({ scheme: 'app', privileges: { standard: true, secure: true } })
    expect(ran.schemes[0]?.privileges, 'a module script is fetched with CORS, and the page may fetch').toMatchObject({ corsEnabled: true, supportFetchAPI: true })
    expect(ran.schemes[0]?.privileges, 'the scheme is given no more than a page needs').not.toHaveProperty('bypassCSP')
    expect(ran.steps.indexOf('scheme'), 'registered before the window and before the app answers it').toBeLessThan(ran.steps.indexOf('handle'))
    expect([...ran.handled.keys()]).toEqual(['app'])
  })

  it('opens one window on the scheme, not on a file, with web security on and the page given Node', async () => {
    const ran = await run(template)
    expect(ran.windows).toHaveLength(1)
    const [win] = ran.windows as [Win]
    expect(win.loaded).toEqual([BUILT])
    expect(win.files, 'a page loaded from a file cannot run a module script').toEqual([])
    expect(win.options.webPreferences).toMatchObject({ nodeIntegration: true, contextIsolation: false })
    expect(win.options.webPreferences, 'web security stays on').not.toHaveProperty('webSecurity')
    expect(ran.steps.indexOf('handle'), 'the scheme is answered before the window asks it').toBeLessThan(ran.steps.indexOf('window'))
  })

  it('loads the dev server\'s address in place of the scheme while ELECTRON_RENDERER_URL names one, and keeps it as inside', async () => {
    const ran = await run(template, { env: { ELECTRON_RENDERER_URL: 'http://localhost:5173' } })
    const [win] = ran.windows as [Win]
    expect(win.loaded).toEqual(['http://localhost:5173'])
    expect(win.openHandler?.({ url: 'http://localhost:5173/about' })).toEqual({ action: 'deny' })
    expect(ran.opened).toEqual([])
  })

  it('answers the files of dist/, and a path that leaves it with 404, asking for no file outside dist/', async () => {
    const folder = built()
    const ran = await run(template, { folder })
    const handle = ran.handled.get('app') as Handler
    const answer = async (path: string): Promise<{ status: number, text: string }> => {
      const response = await handle(new Request(`app://dist${path}`))
      return { status: response.status, text: await response.text() }
    }
    expect(await answer('/index.html')).toEqual({ status: 200, text: '<!doctype html><title>page</title>' })
    expect(await answer('/assets/index-abc.js')).toEqual({ status: 200, text: 'export default 1' })
    for (const path of ['/missing.js', '/assets', '/assets/', '/../secret.txt', '/..%2Fsecret.txt', '/..%2f..%2fsecret.txt', '/%2e%2e/secret.txt', '/assets/..%2f..%2fsecret.txt', '/..%2Fdist-old/index.html', '/%2E%2E%2Fsecret.txt', '/%', '/%E0%A4%A', '/assets/index-abc.js%00']) {
      const refused = await answer(path)
      expect(refused.status, path).toBe(404)
      expect(refused.text, path).not.toContain('outside dist')
      expect(refused.text, path).not.toContain('older build')
    }
    expect(ran.fetched.length).toBeGreaterThan(0)
    for (const url of ran.fetched) expect(fileURLToPath(url).startsWith(`${join(folder, 'dist')}${sep}`), url).toBe(true)
  })

  it('answers the page at the root of the scheme, the address a person types', async () => {
    const ran = await run(template, { folder: built() })
    const handle = ran.handled.get('app') as Handler
    expect(await (await handle(new Request('app://dist/'))).text()).toBe('<!doctype html><title>page</title>')
  })

  it('treats its own scheme as inside, and sends a link to another site to the person\'s browser', async () => {
    const ran = await run(template)
    const [win] = ran.windows as [Win]
    let stopped = 0
    const event = { preventDefault: () => { stopped += 1 } }
    win.navigate?.(event, 'app://dist/index.html#/about')
    expect(stopped).toBe(0)
    expect(win.openHandler?.({ url: 'app://dist/index.html' })).toEqual({ action: 'deny' })
    expect(ran.opened).toEqual([])
    win.navigate?.(event, 'https://example.com/docs')
    expect(stopped).toBe(1)
    expect(win.openHandler?.({ url: 'https://example.com/docs' })).toEqual({ action: 'deny' })
    expect(ran.opened).toEqual(['https://example.com/docs', 'https://example.com/docs'])
  })

  it('works in the folder the app keeps for itself once the app is ready, before the page is served and the window opens', async () => {
    const userData = join(temporary(), 'config', 'my-app')
    const ran = await run(template, { userData })
    expect(ran.chdirs).toEqual([userData])
    expect(ran.steps.indexOf('ready'), 'the folder is Electron\'s, which it has made once the app is ready').toBeLessThan(ran.steps.indexOf('chdir'))
    expect(ran.steps.indexOf('chdir'), 'a relative path resolves there from the first line the page runs').toBeLessThan(ran.steps.indexOf('window'))
    expect(ran.steps.indexOf('chdir'), 'the process the window starts is made after it').toBeLessThan(ran.steps.indexOf('handle'))
    expect(existsSync(userData), 'the file makes no folder of its own').toBe(false)
  })

  it('opens its window where the folder is not there, and stays where the app was started', async () => {
    const ran = await run(template, { userData: join(temporary(), 'config', 'my-app'), absent: true })
    expect(ran.chdirs).toEqual([])
    expect(ran.windows.map((win) => win.loaded)).toEqual([[BUILT]])
  })

  it('opens its window where the process cannot change its folder, as in Orivon\'s page, where a relative path is the site\'s own already', async () => {
    const userData = join(temporary(), 'config', 'my-app')
    const ran = await run(template, { userData, chdir: false })
    expect(ran.chdirs).toEqual([])
    expect(ran.steps).not.toContain('chdir')
    expect(existsSync(userData), 'nothing is made in a folder it does not use').toBe(false)
    expect(ran.windows.map((win) => win.loaded)).toEqual([[BUILT]])
  })

  it('makes no file-system call of its own, so a project that has it declares no fs for it', () => {
    const text = readFileSync(join(TEMPLATES_ROOT, `web3site-${template}`, 'desktop/main.cjs'), 'utf8')
    expect(text).not.toMatch(/require\(\s*['"](?:node:)?fs(?:\/promises)?['"]\s*\)/)
    expect(text).not.toMatch(/\bfrom\s+['"](?:node:)?fs/)
  })
})

/** `init --desktop --yes` in a new folder called `name`, with a package manager that installs nothing: the project's folder. */
async function desktopProject (name: string): Promise<string> {
  const bin = temporary()
  writeFileSync(join(bin, 'npm'), '#!/bin/sh\nexit 0\n')
  chmodSync(join(bin, 'npm'), 0o755)
  const folder = join(temporary(), name)
  mkdirSync(folder)
  const code = await main(['init', '--desktop', '--yes'], { cwd: folder, env: { PATH: `${bin}:${dirname(process.execPath)}` }, out: () => undefined, err: () => undefined })
  expect(code).toBe(0)
  return folder
}

describe('the folder the main file works in, for a project init --desktop wrote', () => {
  it('is named after the project, its folder\'s name, and is not the Electron that every app without a name shares', async () => {
    const project = await desktopProject('Notes App')
    const config = join(temporary(), 'config')
    const ran = await run('react', { folder: project, config })
    expect(ran.chdirs).toEqual([join(config, 'notes-app')])
  })

  it('is the Electron of every app without a name for a project whose package.json names none, which is why init writes one', async () => {
    const project = await desktopProject('Notes App')
    const { name: _name, ...unnamed } = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8')) as Record<string, unknown>
    writeFileSync(join(project, 'package.json'), JSON.stringify(unnamed))
    const config = join(temporary(), 'config')
    const ran = await run('react', { folder: project, config })
    expect(ran.chdirs).toEqual([join(config, 'Electron')])
  })
})

describe('the six main files', () => {
  it('are one file', () => {
    const files = TEMPLATES.map((template) => readFileSync(join(TEMPLATES_ROOT, `web3site-${template}`, 'desktop/main.cjs'), 'utf8'))
    for (const text of files) expect(text).toBe(files[0])
  })
})
