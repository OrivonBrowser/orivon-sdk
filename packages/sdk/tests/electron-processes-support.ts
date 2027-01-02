// What the specs of an Electron app's processes share: the toy app with processes listed, built through the real bundler and the
// real shim, and a page of the shim's own tests to fork a built process from. The Worker is the one the shim's tests use
// (`src/shim/child-process/tests/support/in-process-utility.ts`), imported by path from the shim the specs build with; a shim
// without it skips the spec by name. A classic bundle runs as `importScripts` runs one; a module is Node's own import of the
// built file.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { vi } from 'vitest'
import type { TestContext } from 'vitest'
import { PROCESS_EXPORTS, ownBundler } from '../src/bundle/own-bundler.ts'
import { assemblePort } from '../src/electron/assemble.ts'
import type { BootConfig } from '../src/electron/boot-config.ts'
import type { Finding } from '../src/findings.ts'
import type { Project } from '../src/project.ts'
import { bootConfig, copied, needsBoot, toyProject } from './electron-support.ts'
import { SHIM, folder, importBuilt } from './own-bundler-support.ts'

export const PAGE_FILES = ['index.html', 'classic.js', 'module.js']

/** The toy app with an `electron` block of `electron` beside main, preload and page, `manifest` keys at the top, and `extra` written in its folder. */
export const app = (electron: Readonly<Record<string, unknown>>, extra: Readonly<Record<string, string>> = {}, manifest: Readonly<Record<string, unknown>> = {}): Project =>
  toyProject({ 'orivon.json': JSON.stringify({ capabilities: {}, detectPermissions: false, ...manifest, electron: { main: 'main.js', preload: 'preload.js', page: 'index.html', ...electron } }), ...extra })

export interface Built { rawDir: string, config: BootConfig, problems: Finding[] }

/** The toy app with `electron` and `extra`, built through the real bundler and shim; its folder and its boot config. */
export async function built (context: TestContext, electron: Readonly<Record<string, unknown>>, extra: Readonly<Record<string, string>>, manifest: Readonly<Record<string, unknown>> = {}): Promise<Built> {
  needsBoot(context)
  const project = app(electron, extra, manifest)
  const rawDir = copied(project.dir, folder(), PAGE_FILES)
  const bundle = await ownBundler(project, SHIM)
  try {
    const made = await assemblePort({ project, rawDir, bundle, shim: SHIM })
    return { rawDir, config: bootConfig(rawDir), problems: made.problems }
  } finally {
    await bundle.close()
  }
}

const UTILITY_PAGE = 'src/shim/child-process/tests/utility-page.ts'
const IN_PROCESS = 'src/shim/child-process/tests/support/in-process-utility.ts'
const LAUNCH = 'src/shim/child-process/utility.ts'
const FORK = 'src/shim-electron/utility-process.ts'
const DISK = 'src/shim/tests/support/real-disk-fs.ts'

export interface Forked {
  once: (event: string, listener: (...args: unknown[]) => void) => void
  postMessage: (message: unknown) => void
  kill: () => boolean
  pid: number | undefined
}
type Scope = Record<string, unknown>
export interface ShimProcesses {
  utilityPage: (config: BootConfig, href: string, orivon: unknown) => Promise<{ utilityProcess: { fork: (path: string, args?: unknown, options?: unknown) => Forked } }>
  endAll: (page: unknown) => Promise<void>
  InProcessUtilityWorker: new (url: string, options: unknown) => unknown
  scripts: Map<string, (scope: Scope) => unknown>
  utilityWorkers: unknown[]
  createUtilityLaunch: (create: (url: string, options: unknown) => unknown) => unknown
  registerUtilityLaunch: (launch: unknown) => void
  PROCESS_EXPORTS_GLOBAL: string
  createRealDiskFs: () => Promise<{ orivon: unknown, cleanup: () => Promise<void> }>
}

export async function shimProcesses (context: TestContext): Promise<ShimProcesses> {
  const absent = [UTILITY_PAGE, IN_PROCESS, LAUNCH, FORK, DISK].find((file) => !existsSync(join(SHIM, file)))
  if (absent !== undefined) context.skip(`the shim at ${SHIM} has no ${absent}: set ORIVON_SHIM_ROOT to a checkout of the shim that has it`)
  const modules = await Promise.all([UTILITY_PAGE, IN_PROCESS, LAUNCH, FORK, DISK].map(async (file) => await import(pathToFileURL(join(SHIM, file)).href) as Record<string, unknown>))
  return Object.assign({}, ...modules) as ShimProcesses
}

/** As `importScripts` runs a script in a classic Worker: in the Worker's global scope, where a `var` at its top is a global of the scope. */
function runClassic (text: string, scope: Scope): void {
  const run = new Function('globalThis', 'self', 'require', `${text}\nreturn typeof ${PROCESS_EXPORTS} === 'undefined' ? undefined : ${PROCESS_EXPORTS}`) as (...given: unknown[]) => unknown
  const exported = run(scope, scope, scope['require'])
  if (exported !== undefined) scope[PROCESS_EXPORTS] = exported
}

/** As a module Worker's `import(url)` loads a module: the built file, with what the Worker's scope gives a bundle set as globals, where a module finds the names it reads bare. */
async function runModule (file: string, scope: Scope): Promise<unknown> {
  for (const name of ['__orivonElectron', 'require']) vi.stubGlobal(name, scope[name])
  return await importBuilt(file)
}

export interface ForkingPage {
  fork: (path: string, options: Readonly<Record<string, unknown>>) => Forked
  /** What each module that did not load threw, as its message. */
  failures: string[]
}

/**
 * A page of the app `made` is, as the shim's own tests make one, whose `utilityProcess.fork` starts each process in the test's own
 * process: every process bundle of the build is served at the address the boot config gives it. `ended` takes what undoes it,
 * for the spec to run last first, then `vi.unstubAllGlobals()`.
 */
export async function forkingPage (shim: ShimProcesses, made: Built, ended: (() => Promise<void> | void)[]): Promise<ForkingPage> {
  const disk = await shim.createRealDiskFs()
  ended.push(() => disk.cleanup())
  vi.stubGlobal('orivon', disk.orivon)
  shim.registerUtilityLaunch(shim.createUtilityLaunch((url, options) => new shim.InProcessUtilityWorker(url, options)))
  ended.push(() => { shim.registerUtilityLaunch(null); shim.scripts.clear(); shim.utilityWorkers.length = 0 })
  const site = 'https://site.test/'
  const failures: string[] = []
  const failed = (error: unknown): never => {
    failures.push(error instanceof Error ? error.message : String(error))
    throw error
  }
  // A module Worker reads a script as a module whatever it holds; Node does in a folder whose package.json says so.
  writeFileSync(join(made.rawDir, 'package.json'), '{ "type": "module" }\n')
  for (const bundle of Object.values(made.config.processes)) {
    const file = join(made.rawDir, bundle.url)
    shim.scripts.set(new URL(bundle.url, site).href, bundle.format === 'esm' ? (scope) => runModule(file, scope).catch(failed) : (scope) => { runClassic(readFileSync(file, 'utf8'), scope) })
  }
  const page = await shim.utilityPage(made.config, `${site}index.html`, disk.orivon)
  ended.push(() => shim.endAll(page))
  return { fork: (path, options) => page.utilityProcess.fork(path, [], options), failures }
}
