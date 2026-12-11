// One build of a page, run in both places it is made for. The project is what `init --desktop` writes, with an example of the
// Web3sites page as its component, and `orivon-sdk build` builds it once: `dist/` for the desktop app, and from the same script
// the Web3site in `dist-orivon/`. In Orivon the page is opened in the DOM the shim tests its own boot in, behind the boot, as
// `electron-runs.test.ts` opens the toy app: the main file of the shell runs first and its window is the tab. On the desktop the
// page is opened from its file in a Node process of its own (`desktop-window.ts`), with a `require` that answers Node's own
// modules. No Electron is started: what only Electron can show is left to a run on a desktop.
//
// It runs where the environment names a built shim with its packages installed (`ORIVON_SHIM_ROOT`) and a `node_modules` that
// holds Vite and the framework (`ORIVON_SDK_FIXTURE_MODULES`), and is skipped elsewhere. The entry of each project mounts the
// component with no router, which those modules do not hold, and marks what `isOrivon()` answers.
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readPageFrom } from '../../../scripts/docs-page-extract.ts'
import { FIXTURE_MODULES_VARIABLE, withNodeEnv } from './adapter-support.ts'
import { run, temporary } from './bundle-support.ts'
import { start } from './dev-site-support.ts'
import { SHIM_BOOTS, bootConfig, filesIn, named, unhashed } from './electron-support.ts'
import { SHIM } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 })

const HELD_PAGE = join(SHIM, 'src/shim-electron/tests/support/held-page.ts')
const SYNCED_DOCS = fileURLToPath(new URL('./synced-docs', import.meta.url))
const ORIVON_SDK = fileURLToPath(new URL('../../orivon-sdk', import.meta.url))
const WINDOW = fileURLToPath(new URL('./desktop-window.ts', import.meta.url))
const MARK = "import { isOrivon } from 'orivon-sdk'\n\ndocument.documentElement.dataset.orivon = String(isOrivon())\n"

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
  writeFileSync(join(bin, 'npm'), '#!/bin/sh\nexit 0\n')
  chmodSync(join(bin, 'npm'), 0o755)
  const written = await run(dir, { PATH: `${bin}:${dirname(process.execPath)}` }, 'init', '--desktop', '--yes', '--framework', name)
  expect(written.code, [...written.out, ...written.err].join('\n')).toBe(0)
  writeFileSync(join(dir, framework.main), framework.entry)
  writeFileSync(join(dir, framework.page), component)
  const modules = modulesOf(framework) as string
  for (const [as, target] of [...['vite', ...framework.packages].map((one) => [one, join(modules, one)]), ['orivon-sdk', ORIVON_SDK], ['.bin/vite', join(modules, 'vite/bin/vite.js')]] as const) {
    mkdirSync(dirname(join(dir, 'node_modules', as)), { recursive: true })
    symlinkSync(target, join(dir, 'node_modules', as))
  }
  return dir
}

/** `orivon-sdk build` in `dir`, as a developer runs it: the script of the page it wrote, which is one file in both folders. */
async function build (dir: string): Promise<string> {
  // A test runner sets NODE_ENV, which Vite reads before its own mode and the project's command inherits: a developer's shell has none.
  const built = await withNodeEnv(undefined, () => run(dir, { PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, ORIVON_SHIM_ROOT: SHIM }, 'build'))
  expect(built.code, [...built.out, ...built.err].join('\n')).toBe(0)
  const scripts = filesIn(join(dir, 'dist')).filter((file) => file.endsWith('.js'))
  expect(scripts, 'the page is one script').toHaveLength(1)
  const script = scripts[0] as string
  expect(readFileSync(join(dir, 'dist/index.html'), 'utf8'), 'a page loaded from a file names its script beside it').toContain(`src="./${script}"`)
  // Built once: the Web3site holds the script the desktop app loads, byte for byte, and its page starts the script the SDK made
  // of that one, which gives it the page's `process` where Electron's window has one already.
  expect(readFileSync(join(dir, 'dist-orivon', script)).equals(readFileSync(join(dir, 'dist', script)))).toBe(true)
  const held = /<script type="orivon\/held"[^>]* src="\.\/([^"]+)"/.exec(readFileSync(join(dir, 'dist-orivon/index.html'), 'utf8'))?.[1]
  expect(unhashed(held ?? ''), 'the page of the Web3site starts a script made of the one script').toBe(script.replace(/\.js$/, '.<hash>.js'))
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

  it('starts as a Web3site too: start builds the page with the same settings and serves it behind the boot', async (context) => {
    const why = unable(FRAMEWORKS.react)
    if (why !== undefined) context.skip(why)
    const dir = await projectOf('react', await exampleOf('NodeModules', 'react'))
    const started = await withNodeEnv(undefined, async () => {
      const running = await start(dir, [], { quietMs: 50 }, { env: { PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, ORIVON_SHIM_ROOT: SHIM } })
      await running.line((line) => line.startsWith('Web3site ready') || line.includes('problem'))
      return running
    })
    expect(started.out.find((line) => line.startsWith('Web3site ready')), started.out.join('\n')).toBe(`Web3site ready: open http://127.0.0.1:${String(started.port)} in Orivon`)
    const at = `http://127.0.0.1:${String(started.port)}`
    const page = await (await fetch(`${at}/`)).text()
    expect(page).toMatch(/<script src="orivon-electron\/boot\.[0-9a-f]{8}\.js"><\/script>/)
    const held = /<script type="orivon\/held"[^>]* src="\.\/([^"]+)"/.exec(page)?.[1]
    expect(held, 'the page waits for the main file, its one script held').toBeDefined()
    const script = await (await fetch(`${at}/${held as string}`)).text()
    expect(script.includes('__orivonElectron?.runtime ?? globalThis).require('), 'the script asks for its modules when the page runs').toBe(true)
    expect(await started.stop()).toBe(0)
  })
})
