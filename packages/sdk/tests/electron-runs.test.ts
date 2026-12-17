// The Web3site a build of the toy app writes, run, and the same app as `start` serves it with a dev server of its own. Its page is
// opened in the DOM the shim tests its own boot in, the boot file the page names is evaluated as the page's first script is, and
// every file the boot then asks for is the file the build wrote, or the one the proxy of `start` answers (`electron-held-support.ts`
// says how the test stands in for the tab). The page must record what it records in Electron. The visitor page's two scripts,
// ahead of the boot in the built page, and the reload script of `start` are held by specs of their own and are not run here.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BootConfig } from '../src/electron/boot-config.ts'
import { run } from './bundle-support.ts'
import { ask, page } from './dev-proxy-support.ts'
import { SERVED_BY, bootOf, configOf, startDevToy } from './electron-dev-support.ts'
import { HELD_PAGE, runPage, unable } from './electron-held-support.ts'
import type { Held, OpenPage } from './electron-held-support.ts'
import { TOY_ORDER, bootConfig, filesIn, named, toyProject } from './electron-support.ts'
import { SHIM } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

interface Role { type?: string, versions: Record<string, string | undefined> }

/** Opens the toy's page and runs its boot, and answers what the page recorded once its script has said it is done. */
async function runToy (openPage: OpenPage, opened: Held[], given: Parameters<typeof runPage>[2]): Promise<{ held: Held, order: string[] }> {
  const held = await runPage(openPage, opened, given, (page) => page.view.done !== undefined)
  return { held, order: await (held.view.done as Promise<string[]>) }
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
    const { held, order } = await runToy(openPage, opened, { html: page, files, boot: read(boot), manifest: JSON.parse(read('.well-known/orivon.json')), runtime: config.runtime })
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
    const { held, order } = await runToy(openPage, opened, { html: served, files, boot, manifest, runtime: config.runtime })
    expect(order).toEqual(TOY_ORDER)
    expect(held.requested, 'every script came through the proxy, the runtime first').toEqual(wanted)
    expect(held.document.querySelector('#note')?.textContent).toBe('note: note kept by main')
  })
})
