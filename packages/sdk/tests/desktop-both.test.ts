// One build of a page, run in both places it is made for. The project is what `init --desktop` writes, with an example of the
// Web3sites page as its component, and `orivon-sdk build` builds it once: `dist/` for the desktop app, and from the same script
// the Web3site in `dist-orivon/`. In Orivon the page is opened in the DOM the shim tests its own boot in, behind the boot, as
// `electron-runs.test.ts` opens the toy app: the main file of the shell runs first and its window is the tab. On the desktop the
// page's script is run from its file in a Node process of its own (`desktop-window.ts`), with a `require` that answers Node's own
// modules. Under `start` the page is served by its own dev server (`desktop:dev`, which `orivon.json` names as `electron.start`),
// held behind the boot, and an edit of a component reaches it by Vite's hot reload. No Electron is started: what only Electron can
// show is left to a run on a desktop.
//
// It runs where the environment names a built shim with its packages installed (`ORIVON_SHIM_ROOT`) and a `node_modules` that
// holds Vite and the framework (`ORIVON_SDK_FIXTURE_MODULES`), and is skipped elsewhere. The entry of each project mounts the
// component with no router, which those modules do not hold, and marks what `isOrivon()` answers.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readPageFrom } from '../../../scripts/docs-page-extract.ts'
import { HELD_TYPE } from '../src/electron/page-hold.ts'
import { TEMPLATES_ROOT } from '../src/scaffold.ts'
import * as words from '../src/words.ts'
import { FIXTURE_MODULES_VARIABLE, withNodeEnv } from './adapter-support.ts'
import { run, temporary } from './bundle-support.ts'
import { start } from './dev-site-support.ts'
import { SHIM_BOOTS, bootConfig, filesIn, named, unhashed } from './electron-support.ts'
import { SHIM } from './own-bundler-support.ts'
import { pathWith, writeLauncher, writeStandIn } from './stand-in.ts'

vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 })

const HELD_PAGE = join(SHIM, 'src/shim-electron/tests/support/held-page.ts')
const SYNCED_DOCS = fileURLToPath(new URL('./synced-docs', import.meta.url))
const ORIVON_SDK = fileURLToPath(new URL('../../orivon-sdk', import.meta.url))
const WINDOW = fileURLToPath(new URL('./desktop-window.ts', import.meta.url))
const MARK = "import { isOrivon } from 'orivon-sdk'\n\ndocument.documentElement.dataset.orivon = String(isOrivon())\n"
/** The PATH a build and a start run with: the folder of Node, and the system's programs on Linux and macOS. */
const RUN_PATH = [dirname(process.execPath), '/usr/bin', '/bin'].join(delimiter)

interface Framework { packages: string[], main: string, entry: string, page: string, chunk: RegExp }

const FRAMEWORKS: Readonly<Record<'react' | 'vue' | 'svelte', Framework>> = {
  react: {
    packages: ['react', 'react-dom', '@vitejs/plugin-react'],
    main: 'src/main.tsx',
    entry: `import { createRoot } from 'react-dom/client'\nimport App from './App.tsx'\n${MARK}\ncreateRoot(document.getElementById('root')!).render(<App />)\n`,
    page: 'src/App.tsx',
    chunk: /^assets\/index-[\w-]+\.js$/
  },
  vue: {
    packages: ['vue', '@vitejs/plugin-vue'],
    main: 'src/main.ts',
    entry: `import { createApp } from 'vue'\nimport App from './App.vue'\n${MARK}\ncreateApp(App).mount('#app')\n`,
    page: 'src/App.vue',
    chunk: /^assets\/index-[\w-]+\.js$/
  },
  svelte: {
    packages: ['svelte', '@sveltejs/vite-plugin-svelte'],
    main: 'src/main.ts',
    entry: `import { mount } from 'svelte'\nimport App from './App.svelte'\n${MARK}\nmount(App, { target: document.getElementById('app')! })\n`,
    page: 'src/App.svelte',
    chunk: /^assets\/index-[\w-]+\.js$/
  }
}

const namedModules = process.env[FIXTURE_MODULES_VARIABLE]
const modulesOf = (framework: Framework): string | undefined =>
  namedModules !== undefined && namedModules !== '' && ['vite', ...framework.packages].every((name) => existsSync(join(namedModules, name, 'package.json'))) ? realpathSync(namedModules) : undefined

/** Why the page cannot be built or opened here, or undefined when it can. */
function unable (framework: Framework): string | undefined {
  if (modulesOf(framework) === undefined) return `no ${['vite', ...framework.packages].join(', ')}: set ${FIXTURE_MODULES_VARIABLE}`
  if (!SHIM_BOOTS || !existsSync(HELD_PAGE)) return `the shim at ${SHIM} has no Electron boot or no held page: set ORIVON_SHIM_ROOT to a checkout of the shim that is built`
  try {
    createRequire(HELD_PAGE).resolve('happy-dom')
    return undefined
  } catch {
    return `the shim at ${SHIM} has no happy-dom installed, which its held page is made of`
  }
}

/** The page's example `example` as the synced page holds it for `framework`, in TypeScript. */
async function exampleOf (example: string, framework: string): Promise<string> {
  const page = await readPageFrom(SYNCED_DOCS, 'web3sites')
  const fences = page.fences.filter((fence) => fence.variant?.example === example && fence.variant.framework === framework)
  const found = fences.find((fence) => (fence.variant?.lang ?? 'ts') === 'ts')
  if (found === undefined) throw new Error(`the Web3sites page holds no ${example} example for ${framework}`)
  return `${found.body}\n`
}

/** The project `init --desktop --yes` writes for `name`, with `component` as its page, the packages it builds with linked in, and `orivon-sdk` this repository's. */
async function projectOf (name: 'react' | 'vue' | 'svelte', component: string): Promise<string> {
  const framework = FRAMEWORKS[name]
  const dir = temporary()
  const bin = temporary()
  writeStandIn(bin, 'npm', '')
  const written = await run(dir, { PATH: pathWith(bin) }, 'init', '--desktop', '--yes', '--framework', name)
  expect(written.code, [...written.out, ...written.err].join('\n')).toBe(0)
  writeFileSync(join(dir, framework.main), framework.entry)
  writeFileSync(join(dir, framework.page), component)
  const modules = modulesOf(framework) as string
  for (const [as, target] of [...['vite', ...framework.packages].map((one) => [one, join(modules, one)]), ['orivon-sdk', ORIVON_SDK]] as const) {
    mkdirSync(dirname(join(dir, 'node_modules', as)), { recursive: true })
    symlinkSync(target, join(dir, 'node_modules', as), 'junction')
  }
  mkdirSync(join(dir, 'node_modules/.bin'))
  writeLauncher(join(dir, 'node_modules/.bin'), 'vite', join(modules, 'vite/bin/vite.js'))
  return dir
}

/** `orivon-sdk build` in `dir`, as a developer runs it: the script of the page it wrote, which is one file in both folders. */
async function build (dir: string): Promise<string> {
  // A test runner sets NODE_ENV, which Vite reads before its own mode and the project's command inherits: a developer's shell has none.
  const built = await withNodeEnv(undefined, () => run(dir, { PATH: RUN_PATH, ORIVON_SHIM_ROOT: SHIM }, 'build'))
  expect(built.code, [...built.out, ...built.err].join('\n')).toBe(0)
  const scripts = filesIn(join(dir, 'dist')).filter((file) => file.endsWith('.js'))
  expect(scripts, 'the page is one script').toHaveLength(1)
  const script = scripts[0] as string
  expect(readFileSync(join(dir, 'dist/index.html'), 'utf8'), 'the page names its script beside it, so one file is served in both places').toContain(`src="./${script}"`)
  // Built once: the Web3site holds the script the desktop app loads, byte for byte, and its page starts that script as it is. The
  // script asks for each Node module by name when it runs (`vite-desktop.ts`), of the runtime the boot loads first, so the SDK
  // has nothing to bundle in it again.
  expect(readFileSync(join(dir, 'dist-orivon', script)).equals(readFileSync(join(dir, 'dist', script)))).toBe(true)
  const held = /<script type="orivon\/held"[^>]* src="\.\/([^"]+)"/.exec(readFileSync(join(dir, 'dist-orivon/index.html'), 'utf8'))?.[1]
  expect(held, 'the page of the Web3site starts the one script').toBe(script)
  expect(filesIn(join(dir, 'dist-orivon')).filter((file) => file.startsWith('assets/') && file.endsWith('.js')), 'no second script is made of it').toEqual([script])
  return held as string
}

interface Held {
  view: Record<string, unknown> & { eval: (source: string) => unknown, navigator: object }
  document: { querySelector: (selector: string) => any, querySelectorAll: (selector: string) => Iterable<any>, documentElement: { dataset: Record<string, string | undefined> } }
  global: Record<string, unknown>
  requested: string[]
  parsed: () => void
  loaded: () => void
  close: () => Promise<void>
}
type OpenPage = (options: { html: string, files: Record<string, string>, url: string }) => Promise<Held>

/** Node's `fs/promises` and `http` as far as the examples use them, kept in tables the spec reads: this DOM has no files to grant and no port to open. */
const IN_MEMORY = `
;(() => {
  const kept = new Map([['/picked/notes.txt', 'text of the picked file']])
  const listening = []
  globalThis.keptFiles = kept
  globalThis.listening = listening
  const runtime = globalThis.__orivonElectron.runtime
  runtime.define('fs/promises', {
    readFile: async (file) => { if (!kept.has(String(file))) throw new Error('no file at ' + file); return kept.get(String(file)) },
    writeFile: async (file, text) => { kept.set(String(file), text) }
  })
  runtime.define('http', {
    createServer: (handler) => ({ listen: (port, host, done) => { listening.push([port, host, typeof handler]); queueMicrotask(done) }, close: () => { listening.push(['closed']) } })
  })
})()
`

/** As much of `orivon` as a start reads, and the picker `dialog.showOpenDialog` opens: the person picks one file. */
const tabOrivon = (manifest: unknown, origin: string, asked: unknown[]): unknown => ({
  version: 0,
  app: {
    manifest: () => Promise.resolve(manifest),
    grants: () => Promise.resolve([{ id: '0', origin, capability: 'fs', patterns: [], grantedAt: 0 }]),
    requestGrant: () => Promise.resolve(false),
    onOpenUrl: () => () => undefined,
    requestSchemeHandler: () => Promise.resolve(false),
    isSchemeHandler: () => Promise.resolve(false)
  },
  fs: {
    mkdir: () => Promise.resolve(),
    readFile: (path: string) => Promise.reject(new Error(`no file at ${path}`)),
    userSelected: (options: unknown) => { asked.push(options); return Promise.resolve([{ kind: 'file', name: 'notes.txt' }]) }
  }
})

const tabProcess = (): unknown => ({
  version: 'v24.11.1', versions: { node: '24.11.1' }, argv: [], execPath: '/orivon/app/.orivon/site', env: {}, platform: 'linux',
  nextTick: (call: (...given: unknown[]) => void, ...given: unknown[]) => { queueMicrotask(() => { call(...given) }) }
})

async function until (what: string, ready: () => boolean): Promise<void> {
  for (let waited = 0; !ready(); waited += 5) {
    if (waited >= 10_000) throw new Error(`still waiting after ten seconds: ${what}`)
    await new Promise<void>((resolve) => { setTimeout(resolve, 5) })
  }
}

const opened: Held[] = []

/** The Web3site of `dir` opened in a tab: its page behind the boot, with the main file of the shell run first. */
async function inOrivon (dir: string): Promise<{ held: Held, picks: unknown[], copied: string[], stopped: () => string | undefined }> {
  const { openPage } = await import(pathToFileURL(HELD_PAGE).href) as { openPage: OpenPage }
  const out = join(dir, 'dist-orivon')
  const read = (file: string): string => readFileSync(join(out, file), 'utf8')
  const config = bootConfig(out)
  const boot = named(out, 'orivon-electron/boot.<hash>.js')
  expect(config.pages.map((page) => page.path)).toEqual(['index.html'])
  const files = Object.fromEntries(filesIn(out).filter((file) => file.endsWith('.js')).map((file) => [file, file === config.runtime ? `${read(file)}\n${IN_MEMORY}` : read(file)]))
  const held = await openPage({ html: read('index.html'), files, url: 'http://site.test/index.html' })
  opened.push(held)
  const picks: unknown[] = []
  const copied: string[] = []
  held.global.orivon = tabOrivon(JSON.parse(read('.well-known/orivon.json')), 'http://site.test', picks)
  held.global.process = tabProcess()
  held.view.global = held.view
  Object.defineProperty(held.view.navigator, 'clipboard', { configurable: true, value: { writeText: (text: string) => { copied.push(text); return Promise.resolve() } } })
  held.view.eval(read(boot))
  held.parsed()
  held.loaded()
  const stopped = (): string | undefined => held.document.querySelector('[data-orivon-electron-overlay]')?.textContent ?? undefined
  return { held, picks, copied, stopped }
}

/** What stands for Vite's client in a page run here: it opens no socket, and the modules it serves get no hot context. */
const NO_CLIENT = 'export const createHotContext = () => undefined\nexport const injectQuery = (url) => url\nexport const updateStyle = () => {}\nexport const removeStyle = () => {}\n'

/**
 * The module served at `entry` through `start` at `at`, with every module it imports as `start` serves it, joined into one script:
 * this DOM loads no module graph, and a browser would load the same modules one by one.
 */
async function servedScript (at: string, entry: string): Promise<string> {
  const esbuild = await import('esbuild-wasm')
  const served: import('esbuild-wasm').Plugin = {
    name: 'served-by-start',
    setup (build) {
      build.onResolve({ filter: /.*/ }, (args) => ({ path: new URL(args.path, args.importer === '' ? `${at}/` : args.importer).href, namespace: 'served' }))
      build.onLoad({ filter: /.*/, namespace: 'served' }, async (args) => {
        if (new URL(args.path).pathname === '/@vite/client') return { contents: NO_CLIENT, loader: 'js' }
        const answer = await fetch(args.path)
        if (!answer.ok) throw new Error(`${args.path} answered ${String(answer.status)}`)
        return { contents: await answer.text(), loader: 'js' }
      })
    }
  }
  const built = await esbuild.build({ entryPoints: [`${at}${entry}`], bundle: true, write: false, format: 'iife', logLevel: 'silent', plugins: [served] })
  return built.outputFiles[0]?.text ?? ''
}

/** The Web3site `start` serves at `at` opened in a tab, as `inOrivon` opens a built one: the page, the boot, and each held script as it serves them. */
async function inOrivonServed (at: string): Promise<{ held: Held, stopped: () => string | undefined, errors: string[] }> {
  const { openPage } = await import(pathToFileURL(HELD_PAGE).href) as { openPage: OpenPage }
  const text = async (path: string): Promise<string> => (await fetch(`${at}/${path}`)).text()
  const html = await text('')
  const boot = /<script src="(orivon-electron\/boot\.[0-9a-f]{8}\.js)"><\/script>/.exec(html)?.[1] ?? ''
  const bootText = await text(boot)
  const config = JSON.parse(/\n__orivonElectronBoot\((\{.*\})\)\n$/.exec(bootText)?.[1] ?? '{}') as { runtime: string, main: { url: string } }
  const files: Record<string, string> = { [config.runtime]: `${await text(config.runtime)}\n${IN_MEMORY}`, [config.main.url]: await text(config.main.url) }
  for (const [, src] of html.matchAll(/<script type="orivon\/held" data-orivon-type="module" src="([^"]+)"><\/script>/g)) {
    const path = new URL(src as string, 'http://site.test/index.html').pathname
    files[path.slice(1)] = path === '/@vite/client' ? '' : await servedScript(at, path)
  }
  const held = await openPage({ html, files, url: 'http://site.test/index.html' })
  opened.push(held)
  held.global.orivon = tabOrivon(JSON.parse(await text('.well-known/orivon.json')), 'http://site.test', [])
  held.global.process = tabProcess()
  held.view.global = held.view
  // The development build of React marks its renders with console.timeStamp, which a browser has and this DOM does not.
  Object.defineProperty(held.view.console, 'timeStamp', { configurable: true, value: () => undefined })
  // What a script of the page throws, as the window is told of it: the page stops there, and the test says why.
  const errors: string[] = []
  ;(held.view as unknown as EventTarget).addEventListener('error', (event) => { const { error, message } = event as ErrorEvent; errors.push(error instanceof Error ? error.stack ?? error.message : String(message)) })
  held.view.eval(bootText)
  held.parsed()
  held.loaded()
  return { held, errors, stopped: () => held.document.querySelector('[data-orivon-electron-overlay]')?.textContent ?? undefined }
}

/** The page of `dir` opened as the desktop app opens it, in a Node process whose folder is `cwd`; what it printed. */
function onDesktop (dir: string, example: 'node' | 'electron', cwd: string, picked = ''): Record<string, unknown> {
  const ran = spawnSync(process.execPath, [WINDOW, SHIM, join(dir, 'dist'), example, picked], { cwd, encoding: 'utf8', timeout: 60_000, env: { PATH: dirname(process.execPath) } })
  expect(ran.status, `${ran.stdout}${ran.stderr}`).toBe(0)
  return JSON.parse(ran.stdout.trim().split('\n').at(-1) ?? '{}') as Record<string, unknown>
}

const click = (held: Held, label: string): void => { [...held.document.querySelectorAll('button')].find((button) => button.textContent === label).click() }

describe('a project init --desktop wrote, built once', () => {
  afterEach(async () => {
    for (const held of opened.splice(0)) await held.close()
  })

  for (const name of ['react', 'vue', 'svelte'] as const) {
    it(`runs the page's Node example in ${name} in Orivon and on the desktop: the server listens and the note is kept`, async (context) => {
      const why = unable(FRAMEWORKS[name])
      if (why !== undefined) context.skip(why)
      const mount = name === 'react' ? '#root' : '#app'
      const dir = await projectOf(name, await exampleOf('NodeModules', name))
      const script = await build(dir)
      const chunk = readFileSync(join(dir, 'dist', filesIn(join(dir, 'dist')).find((file) => file.endsWith('.js')) as string), 'utf8')
      // The whole script is never the message of a failure: each line says what it looked for.
      const has = (text: RegExp | string): boolean => (typeof text === 'string' ? chunk.includes(text) : text.test(chunk))
      expect(has(/\(["'`]node:http["'`]\)/), 'node:http is asked for when the page runs, by the name the component wrote').toBe(true)
      expect(has(/\(["'`]node:fs\/promises["'`]\)/), 'node:fs/promises is asked for when the page runs').toBe(true)
      expect(has('Possible EventEmitter memory leak detected'), 'no module of the shim is in the script').toBe(false)
      expect(has('copyFile'), 'a name of fs/promises the component does not use is dropped').toBe(false)
      expect(has('jsxDEV'), 'the build is a production one').toBe(false)

      const { held, stopped } = await inOrivon(dir)
      await until('the page to show the address of its server, or the boot to say why it stopped', () => held.document.querySelector(`${mount} a`) !== null || stopped() !== undefined)
      expect(stopped()).toBeUndefined()
      // The main file of the shell ran first, in the page, and its one window is the tab: then the page's own script.
      expect(held.requested.map(unhashed)).toEqual(['orivon-electron/runtime.<hash>.js', 'orivon-electron/main.<hash>.js', unhashed(script)])
      expect(held.view.listening).toEqual([[8080, '127.0.0.1', 'function']])
      expect(held.document.querySelector(`${mount} a`).textContent).toBe('http://127.0.0.1:8080')
      expect(held.document.documentElement.dataset.orivon, 'isOrivon() in Orivon').toBe('true')
      const area = held.document.querySelector(`${mount} textarea`)
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(area), 'value')?.set?.call(area, 'a note from Orivon')
      area.dispatchEvent(new (held.view.Event as typeof Event)('input', { bubbles: true }))
      await new Promise<void>((resolve) => { setTimeout(resolve, 50) })
      click(held, 'Save')
      await until('the note to be kept', () => (held.view.keptFiles as Map<string, string>).has('note.txt'))
      expect((held.view.keptFiles as Map<string, string>).get('note.txt')).toBe('a note from Orivon')

      const cwd = temporary()
      const desktop = onDesktop(dir, 'node', cwd)
      expect(desktop).toMatchObject({ errors: [], address: 'http://127.0.0.1:8080', listened: [8080, '127.0.0.1'], before: 'Empty', file: 'a note from the desktop', after: 'a note from the desktop', orivon: 'false' })
      expect(desktop['asked']).toEqual(expect.arrayContaining(['node:http', 'node:fs/promises']))
      expect(readFileSync(join(cwd, 'note.txt'), 'utf8')).toBe('a note from the desktop')
    })
  }

  it('runs the page\'s Electron example in React in Orivon and on the desktop: the picked file is read and its text copied', async (context) => {
    const why = unable(FRAMEWORKS.react)
    if (why !== undefined) context.skip(why)
    const dir = await projectOf('react', await exampleOf('ElectronModules', 'react'))
    await build(dir)

    const { held, picks, copied, stopped } = await inOrivon(dir)
    await until('the page to show its buttons, or the boot to say why it stopped', () => [...held.document.querySelectorAll('#root button')].length === 2 || stopped() !== undefined)
    expect(stopped()).toBeUndefined()
    expect(held.document.documentElement.dataset.orivon).toBe('true')
    // The path the dialog answers stands for the pick: the in-memory `fs/promises` of this spec reads any such path as the one file it holds.
    const kept = held.view.keptFiles as Map<string, string>
    const read = kept.get.bind(kept)
    kept.has = () => true
    kept.get = (file) => read(file) ?? read('/picked/notes.txt')
    click(held, 'Open a file')
    await until('the page to show the picked file', () => (held.document.querySelector('#root pre').textContent ?? '') !== '')
    expect(picks).toEqual([{ multiple: false }])
    expect(held.document.querySelector('#root pre').textContent).toBe('text of the picked file')
    click(held, 'Copy')
    expect(copied).toEqual(['text of the picked file'])

    const cwd = temporary()
    writeFileSync(join(cwd, 'picked.txt'), 'text of a file on the desktop')
    const desktop = onDesktop(dir, 'electron', cwd, join(cwd, 'picked.txt'))
    expect(desktop).toMatchObject({ errors: [], shown: 'text of a file on the desktop', copied: ['text of a file on the desktop'], orivon: 'false' })
    // A page of Electron has no dialog and no clipboard of its own: they came through @electron/remote, which main enabled.
    expect(desktop['asked']).toEqual(expect.arrayContaining(['electron', '@electron/remote', 'node:fs/promises']))
  })

  it('starts as a Web3site through the page\'s own dev server: held behind the boot, its Node modules asked of the runtime, and an edit of a component reaching the page by Vite\'s hot reload', async (context) => {
    const why = unable(FRAMEWORKS.react)
    if (why !== undefined) context.skip(why)
    const dir = await projectOf('react', await exampleOf('NodeModules', 'react'))
    const started = await withNodeEnv(undefined, async () => {
      const running = await start(dir, [], { quietMs: 50 }, { env: { PATH: RUN_PATH, ORIVON_SHIM_ROOT: SHIM } })
      await running.line((line) => line.startsWith('Web3site ready') || line.includes('problem'))
      return running
    })
    expect(started.out.find((line) => line.startsWith('Web3site ready')), started.out.join('\n')).toBe(`Web3site ready: open http://127.0.0.1:${String(started.port)} in Orivon`)
    expect(started.out, 'start runs the dev server orivon.json names, and no build of the page').toContain(words.buildRunning('npm run desktop:dev'))
    const at = `http://127.0.0.1:${String(started.port)}`
    const text = async (path: string): Promise<string> => (await fetch(`${at}${path}`)).text()
    const page = await text('/')
    const boot = /<script src="(orivon-electron\/boot\.[0-9a-f]{8}\.js)"><\/script>/.exec(page)?.[1]
    expect(boot, page).toBeDefined()
    // The page Vite serves waits behind the boot, its client and its entry held until the main file has run.
    for (const held of ['/@vite/client', '/src/main.tsx']) {
      const tag = `<script type="${HELD_TYPE}" data-orivon-type="module" src="${held}"></script>`
      expect(page, held).toContain(tag)
      expect(page.indexOf(boot as string), held).toBeLessThan(page.indexOf(tag))
    }
    // What the component imports of Node is the module the built page bundles: it asks the runtime the boot loads, by the name the component wrote.
    const component = await text('/src/App.tsx')
    const http = /from "(\/@id\/__x00__orivon-desktop:node:http)"/.exec(component)?.[1]
    expect(http, 'node:http is the module that asks for it when the page runs').toBeDefined()
    expect(component).toMatch(/from "\/@id\/__x00__orivon-desktop:node:fs\/promises"/)
    expect(await text(http as string)).toContain('load("node:http")')
    expect(await text('/@id/__x00__orivon-desktop')).toContain('(globalThis.__orivonElectron?.runtime ?? globalThis).require(name)')
    expect(JSON.parse(await text('/.well-known/orivon.json')).capabilities?.net, 'the port of the example is declared, read from the source').toEqual({ tcp: { listen: { local: ['8080'] } } })
    // The page as start serves it, run behind the boot: the main file first, then the example, whose server listens.
    const { held, stopped, errors } = await inOrivonServed(at)
    await until('the page to show the address of its server, or the boot to say why it stopped', () => held.document.querySelector('#root a') !== null || stopped() !== undefined || errors.length > 0)
    expect([stopped(), errors], held.requested.join(' ')).toEqual([undefined, []])
    expect(held.view.listening).toEqual([[8080, '127.0.0.1', 'function']])
    expect(held.document.querySelector('#root a').textContent).toBe('http://127.0.0.1:8080')
    expect(held.document.documentElement.dataset.orivon, 'isOrivon() in Orivon').toBe('true')

    const socket = new WebSocket(`ws://127.0.0.1:${String(started.port)}/`, 'vite-hmr')
    const messages: string[] = []
    socket.addEventListener('message', (event) => { messages.push(String(event.data)) })
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('open', () => { resolve() })
      socket.addEventListener('error', () => { reject(new Error('the hot reload socket did not open through start')) })
    })
    try {
      const said = started.out.length
      writeFileSync(join(dir, 'src/App.tsx'), readFileSync(join(dir, 'src/App.tsx'), 'utf8').replace('to read your note.', 'to read your note, edited.'))
      await until('Vite to send the edit through start', () => messages.some((message) => /"type":"(?:update|full-reload)"/.test(message)))
      const sent = messages.map((message) => JSON.parse(message) as { type: string, updates?: { type: string, path: string }[] })
      expect(sent.filter((message) => message.type === 'full-reload'), 'the page is not reloaded').toEqual([])
      expect(sent.find((message) => message.type === 'update')?.updates).toEqual([expect.objectContaining({ type: 'js-update', path: '/src/App.tsx' })])
      expect(await text('/src/App.tsx')).toContain('to read your note, edited.')
      expect(started.out.slice(said).filter((line) => line === words.electronStartChanged || line === words.electronChanged), 'nothing of the app is made again').toEqual([])
    } finally {
      socket.close()
    }
    expect(existsSync(join(dir, 'dist')), 'the desktop build is not run under start').toBe(false)
    // The desktop app starts as before: from the main file init wrote, which loads the page desktop:build writes.
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { main: string, scripts: Record<string, string> }
    expect([pkg.main, pkg.scripts['desktop'], pkg.scripts['desktop:build']]).toEqual(['main.cjs', 'electron .', 'vite build --config vite.desktop.config.ts'])
    expect(readFileSync(join(dir, 'main.cjs'), 'utf8')).toBe(readFileSync(join(TEMPLATES_ROOT, 'web3site-react/desktop/main.cjs'), 'utf8'))
    expect(await started.stop()).toBe(0)
  })
})
