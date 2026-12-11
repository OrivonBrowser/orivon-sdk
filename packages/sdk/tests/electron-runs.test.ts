// The Web3site a build of the toy app writes, run, and the same app as `start` serves it with a dev server of its own. Its page is
// opened in the DOM the shim tests its own boot in (`src/shim-electron/tests/support/held-page.ts` of the shim's source, which loads
// the scripts a script adds and leaves the page's own alone), the boot file the page names is evaluated as the page's first script
// is, and every file the boot then asks for is the file the build wrote, or the one the proxy of `start` answers. The page must
// record what it records in Electron. The test stands in for the tab: it gives `orivon` and `process`, which Orivon gives an app
// tab, and a small `fs` in memory, since this DOM has no files to grant. The visitor page's two scripts, ahead of the boot in the
// built page, and the reload script of `start` are held by specs of their own and are not run here.
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BootConfig } from '../src/electron/boot-config.ts'
import { run } from './bundle-support.ts'
import { ask, page } from './dev-proxy-support.ts'
import { SERVED_BY, bootOf, configOf, startDevToy } from './electron-dev-support.ts'
import { SHIM_BOOTS, TOY_ORDER, bootConfig, filesIn, named, toyProject } from './electron-support.ts'
import { SHIM } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const HELD_PAGE = join(SHIM, 'src/shim-electron/tests/support/held-page.ts')

interface Element { textContent: string | null }
/** As much of the shim's held page as this spec reads. */
interface Held {
  view: Record<string, unknown> & { eval: (source: string) => unknown }
  document: { querySelector: (selector: string) => Element | null, title: string, documentElement: { dataset: Record<string, string | undefined> } }
  global: Record<string, unknown>
  requested: string[]
  parsed: () => void
  loaded: () => void
  close: () => Promise<void>
}
type OpenPage = (options: { html: string, files: Record<string, string>, url: string }) => Promise<Held>
interface Role { type?: string, versions: Record<string, string | undefined> }

/** Why the shim in reach cannot open the page, or undefined when it can. */
function unable (): string | undefined {
  if (!SHIM_BOOTS) return `the shim at ${SHIM} has no electron/boot and electron/runtime`
  if (!existsSync(HELD_PAGE)) return `the shim at ${SHIM} has no src/shim-electron/tests/support/held-page.ts, the page its own boot is tested in`
  try {
    createRequire(HELD_PAGE).resolve('happy-dom')
    return undefined
  } catch {
    return `the shim at ${SHIM} has no happy-dom installed, which its held page is made of`
  }
}

/** `fs` as far as the toy's main process uses it, kept in a table the spec reads: added once the runtime script has run and before the main process does. */
const MEMORY_FS = `
;(() => {
  const kept = new Map()
  globalThis.keptFiles = kept
  globalThis.__orivonElectron.runtime.define('fs', {
    mkdirSync: () => undefined,
    writeFileSync: (file, text) => { kept.set(file, text) },
    readFileSync: (file) => kept.get(file)
  })
})()
`

/** As much of `orivon` as a start reads: the site's manifest, and the grant of its files the boot asks for. */
const tabOrivon = (manifest: unknown, origin: string): unknown => ({
  version: 0,
  app: {
    manifest: () => Promise.resolve(manifest),
    grants: () => Promise.resolve([{ id: '0', origin, capability: 'fs', patterns: [], grantedAt: 0 }]),
    requestGrant: () => Promise.resolve(false),
    onOpenUrl: () => () => undefined,
    requestSchemeHandler: () => Promise.resolve(false),
    isSchemeHandler: () => Promise.resolve(false)
  },
  fs: { mkdir: () => Promise.resolve(), readFile: (path: string) => Promise.reject(new Error(`no file at ${path}`)) }
})

/** `process` as far as a start and the modules of the runtime read it while they are evaluated. */
const tabProcess = (): unknown => ({
  version: 'v24.11.1', versions: { node: '24.11.1' }, argv: [], execPath: '/orivon/app/.orivon/toy', env: {}, platform: 'linux',
  nextTick: (call: (...given: unknown[]) => void, ...given: unknown[]) => { queueMicrotask(() => { call(...given) }) }
})

/** Opens `html` in the held page with `files`, as the tab gives it `orivon` and `process`, runs `boot`, and answers what the page recorded and which scripts it asked for. */
async function runPage (openPage: OpenPage, opened: Held[], given: { html: string, files: Record<string, string>, boot: string, manifest: unknown, runtime: string }): Promise<{ held: Held, order: string[] }> {
  const files = { ...given.files, [given.runtime]: `${given.files[given.runtime] ?? ''}\n${MEMORY_FS}` }
  const held = await openPage({ html: given.html, files, url: 'http://site.test/index.html' })
  opened.push(held)
  held.global.orivon = tabOrivon(given.manifest, 'http://site.test')
  held.global.process = tabProcess()
  // The packages the runtime's modules are made of read Node's name for the global object.
  held.view.global = held.view
  held.view.eval(given.boot)
  held.parsed()
  held.loaded()
  /** What the boot shows over the page when the app stops before its first window. */
  const stopped = (): string | undefined => held.document.querySelector('[data-orivon-electron-overlay]')?.textContent ?? undefined
  await until('the page to finish, or the boot to say why it stopped', () => held.view.done !== undefined || stopped() !== undefined)
  expect(stopped()).toBeUndefined()
  return { held, order: await (held.view.done as Promise<string[]>) }
}

async function until (what: string, ready: () => boolean): Promise<void> {
  for (let waited = 0; !ready(); waited += 5) {
    if (waited >= 10_000) throw new Error(`still waiting after ten seconds: ${what}`)
    await new Promise<void>((resolve) => { setTimeout(resolve, 5) })
  }
}

describe('the Web3site a build of the toy Electron app writes', () => {
  const opened: Held[] = []
  afterEach(async () => {
    for (const held of opened.splice(0)) await held.close()
  })

  it('runs: the main process first, then the preload, then the page, in the order they run in Electron', async (context) => {
    const why = unable()
    if (why !== undefined) context.skip(`${why}: set ORIVON_SHIM_ROOT to a checkout of the shim with its packages installed`)
    const { openPage } = await import(pathToFileURL(HELD_PAGE).href) as { openPage: OpenPage }

    const project = toyProject()
    const built = await run(project.dir, { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: SHIM }, 'build')
    expect(built.err).toEqual([])
    expect(built.code).toBe(0)
    const out = join(project.dir, 'dist-orivon')
    const read = (file: string): string => readFileSync(join(out, file), 'utf8')
    const config: BootConfig = bootConfig(out)
    const boot = named(out, 'orivon-electron/boot.<hash>.js')
    const page = read('index.html')
    expect(page).toContain(`<script src="${boot}"></script>`)

    const files = Object.fromEntries(filesIn(out).filter((file) => file.endsWith('.js')).map((file) => [file, read(file)]))
    const { held, order } = await runPage(openPage, opened, { html: page, files, boot: read(boot), manifest: JSON.parse(read('.well-known/orivon.json')), runtime: config.runtime })
    expect(order).toEqual(TOY_ORDER)

    expect(held.requested, 'every script came from the files of the build, the runtime first').toEqual([config.runtime, config.main.url, config.preload?.url, 'classic.js', 'module.js'])
    expect(held.document.title).toBe('Toy notes')
    expect(held.document.querySelector('#note')?.textContent).toBe('note: note kept by main')
    expect(held.document.documentElement.dataset.preload).toBe('dom-content-loaded')
    expect([...(held.view.keptFiles as Map<string, string>).entries()]).toEqual([[expect.stringMatching(/\/note\.txt$/), 'note kept by main']])

    // The identity the build wrote in the config is the one the app reads: the main process's `process`, and the page's.
    const runtime = (held.view.__orivonElectron as { runtime: { process: (role: string) => Role } }).runtime
    expect(config.identity.electron).toMatch(/^\d+\.\d+\.\d+/)
    expect([runtime.process('main').versions.electron, runtime.process('main').type, (held.global.process as Role).type]).toEqual([config.identity.electron, 'browser', 'renderer'])
    // No script of the page calls `require`, so the page was given none.
    expect(held.global.require).toBeUndefined()
  })

  it('runs as start serves it with the app\'s own dev server, in the same order: each page held by request, the bundles from memory', async (context) => {
    const why = unable()
    if (why !== undefined) context.skip(`${why}: set ORIVON_SHIM_ROOT to a checkout of the shim with its packages installed`)
    const { openPage } = await import(pathToFileURL(HELD_PAGE).href) as { openPage: OpenPage }

    const { port } = await startDevToy()
    const served = (await page(port, '/')).text()
    expect(served, 'the page is the one the dev server answers').toContain(SERVED_BY)
    const boot = (await ask(port, `/${bootOf(served)}`)).text()
    const config = configOf(boot)
    expect(config.dev).toBe(true)
    const wanted = [config.runtime, config.main.url, config.preload?.url ?? 'no preload', 'classic.js', 'module.js']
    const files = Object.fromEntries(await Promise.all(wanted.map(async (file) => [file, (await ask(port, `/${file}`)).text()] as const)))
    const manifest = JSON.parse((await ask(port, '/.well-known/orivon.json')).text()) as unknown
    const { held, order } = await runPage(openPage, opened, { html: served, files, boot, manifest, runtime: config.runtime })
    expect(order).toEqual(TOY_ORDER)
    expect(held.requested, 'every script came through the proxy, the runtime first').toEqual(wanted)
    expect(held.document.querySelector('#note')?.textContent).toBe('note: note kept by main')
  })
})
