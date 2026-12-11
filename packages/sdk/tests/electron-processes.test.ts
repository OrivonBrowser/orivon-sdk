// The processes of an Electron app, bundled for the Worker the shim starts each in. Each fact the shim's Worker stands on is held
// here: an `iife` bundle leaves its exports at the global the Worker reads, an `import()` whose path the build cannot read becomes
// a call of the Worker's `require`, a process that awaits outside every function or holds the SQLite engine is an ES module and
// then every listed process is one, each is keyed by its path as orivon.json writes it, and a process with the engine in an app
// that is not cross-origin isolated is a warning that says what to set. Last, a built process runs through the shim's own
// `utilityProcess.fork` in the Worker the shim's own tests use (`src/shim/child-process/tests/support/in-process-utility.ts`),
// imported by path from the shim the specs build with; a shim without it skips that spec by name.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TestContext } from 'vitest'
import { PROCESS_EXPORTS, ownBundler } from '../src/bundle/own-bundler.ts'
import { APP_PATH } from '../src/electron/app.ts'
import { assemblePort } from '../src/electron/assemble.ts'
import type { BootConfig, FilesIndex } from '../src/electron/boot-config.ts'
import { problem, warning } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import { composeManifest } from '../src/manifest/compose.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { bootConfig, bootShim, copied, filesIn, named, needsBoot, recordingBundler, toyProject, unhashed } from './electron-support.ts'
import { SHIM, folder } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const PAGE_FILES = ['index.html', 'classic.js', 'module.js']
const NO_DETECTION = { uses: [], rows: [], capabilities: {}, warnings: [] }

/** The toy app with an `electron` block of `electron` beside main, preload and page, `manifest` keys at the top, and `extra` written in its folder. */
const app = (electron: Readonly<Record<string, unknown>>, extra: Readonly<Record<string, string>> = {}, manifest: Readonly<Record<string, unknown>> = {}): Project =>
  toyProject({ 'orivon.json': JSON.stringify({ ...manifest, electron: { main: 'main.js', preload: 'preload.js', page: 'index.html', ...electron } }), ...extra })

const processesAsked = (asked: readonly { role: string, format: string, entries: Record<string, string> }[]): string[] =>
  asked.filter((input) => input.role === 'process').map((input) => `${(Object.keys(input.entries)[0] ?? '').replace('orivon-electron/', '')} ${input.format}`)

describe('the processes of an Electron app', () => {
  it('are ES modules, each of them, once one awaits outside every function: a process built as one loads only listed files built as ones', async () => {
    const project = app({ processes: ['server.js', './lib/helper.js'] }, { 'server.js': '\n', 'lib/helper.js': '\n' })
    const rawDir = copied(project.dir, folder(), PAGE_FILES)
    const said = warning('server.js:1', 'what the bundler said of server.js')
    const bundle = recordingBundler({
      'process-0 iife': { writes: true, problems: [said] },
      'process-0 esm': { writes: true, problems: [said] },
      'process-1 iife': { topLevelAwait: true, problems: [problem('lib/helper.js:3', words.bundleAwaitInScript)] }
    })
    const made = await assemblePort({ project, rawDir, bundle, shim: bootShim() })
    expect(made.problems, 'what a bundle asked twice said is said once').toEqual([said])
    expect(processesAsked(bundle.asked)).toEqual(['process-0 iife', 'process-1 iife', 'process-1 esm', 'process-0 esm'])
    expect(bootConfig(rawDir).processes, 'each keyed by its path as orivon.json writes it').toEqual({
      'server.js': { url: named(rawDir, 'orivon-electron/process-0.<hash>.js'), format: 'esm' },
      './lib/helper.js': { url: named(rawDir, 'orivon-electron/process-1.<hash>.js'), format: 'esm' }
    })
    expect(filesIn(rawDir).map(unhashed).filter((file) => file.includes('process-0')), 'the script asked first is not left behind').toEqual(['orivon-electron/process-0.<hash>.js'])
  })

  it('stay classic scripts where none needs a module, as the main process and the preload do whatever the processes are', async () => {
    const project = app({ processes: ['server.js', 'db.js'] }, { 'server.js': '\n', 'db.js': '\n' })
    const rawDir = copied(project.dir, folder(), PAGE_FILES)
    const bundle = recordingBundler()
    await assemblePort({ project, rawDir, bundle, shim: bootShim() })
    expect(processesAsked(bundle.asked)).toEqual(['process-0 iife', 'process-1 iife'])

    const engine = app({ processes: ['server.js', 'db.js'] }, { 'server.js': '\n', 'db.js': '\n' })
    const asked = recordingBundler({ 'process-1 iife': { writes: true, problems: [warning('db.js', words.bundleSqliteInScript)] } })
    await assemblePort({ project: engine, rawDir: copied(engine.dir, folder(), PAGE_FILES), bundle: asked, shim: bootShim() })
    expect(asked.asked.map((input) => `${input.role} ${input.format}`)).toEqual(['main iife', 'preload iife', 'process iife', 'process iife', 'process esm', 'process esm'])
  })

  it('warn of a process that holds the SQLite engine where orivon.json does not set crossOriginIsolated, which the build never sets', async () => {
    const holding = { 'process-0 iife': { writes: true, problems: [warning('db.js', words.bundleSqliteInScript)] } }
    const project = app({ processes: ['db.js'] }, { 'db.js': '\n' })
    const made = await assemblePort({ project, rawDir: copied(project.dir, folder(), PAGE_FILES), bundle: recordingBundler(holding), shim: bootShim() })
    expect(made.problems).toEqual([warning(words.PROJECT_FILE, words.electronProcessIsolation('db.js'))])
    expect(composeManifest(project, NO_DETECTION).manifest.crossOriginIsolated).toBeUndefined()

    const isolated = app({ processes: ['db.js'] }, { 'db.js': '\n' }, { crossOriginIsolated: true })
    const quiet = await assemblePort({ project: isolated, rawDir: copied(isolated.dir, folder(), PAGE_FILES), bundle: recordingBundler(holding), shim: bootShim() })
    expect(quiet.problems).toEqual([])
    expect(composeManifest(isolated, NO_DETECTION).manifest.crossOriginIsolated).toBe(true)
  })
})

/** An app shaped as the port page's Actual Budget row: a server forked from main, which imports the backend by a path main hands it, and the backend reads its migrations from its own folder. */
const ACTUAL = {
  'packages/desktop-electron/server.js': `process.parentPort.on('message', ({ data }) => {
  if (data === 'bye') process.exit(0)
  import(process.env.lootCoreScript).then((core) => {
    process.parentPort.postMessage({ said: core.shout(data), migrations: core.migrationsPath(), type: process.type })
  })
})
`,
  'packages/loot-core/bundle.js': `const path = require('node:path')
exports.shout = (text) => String(text).toUpperCase() + '!'
exports.migrationsPath = () => path.join(__dirname, 'migrations')
`,
  'packages/loot-core/migrations/001.sql': 'create table accounts (id text);\n'
}
const ACTUAL_BLOCK = { processes: ['packages/desktop-electron/server.js', 'packages/loot-core/bundle.js'], files: ['packages/loot-core/migrations'] }

/** The toy app with `electron` and `extra`, built through the real bundler and shim; its folder and its boot config. */
async function built (context: TestContext, electron: Readonly<Record<string, unknown>>, extra: Readonly<Record<string, string>>): Promise<{ rawDir: string, config: BootConfig, problems: Finding[] }> {
  needsBoot(context)
  const project = app(electron, extra)
  const rawDir = copied(project.dir, folder(), PAGE_FILES)
  const bundle = await ownBundler(project, SHIM)
  try {
    const made = await assemblePort({ project, rawDir, bundle, shim: SHIM })
    return { rawDir, config: bootConfig(rawDir), problems: made.problems }
  } finally {
    await bundle.close()
  }
}

describe('the processes of an Electron app, bundled by the real bundler', () => {
  it('leave a classic script\'s exports at the global the Worker reads, and turn an import() of a path the build cannot read into a call of require', async (context) => {
    const { rawDir, config, problems } = await built(context, ACTUAL_BLOCK, ACTUAL)
    expect(problems.filter((finding) => finding.level !== 'hint')).toEqual([])
    const server = config.processes['packages/desktop-electron/server.js']
    const core = config.processes['packages/loot-core/bundle.js']
    expect([server?.format, core?.format]).toEqual(['iife', 'iife'])
    const text = (url: string | undefined): string => readFileSync(join(rawDir, url ?? 'none'), 'utf8')
    for (const bundle of [server, core]) expect(text(bundle?.url)).toMatch(new RegExp(`^var ${PROCESS_EXPORTS} = `, 'm'))
    expect(text(server?.url)).not.toMatch(/\bimport\(/)
    expect(text(server?.url)).toMatch(/require\(process\.env\.lootCoreScript\)/)
  })

  it('make a process that imports node:sqlite an ES module, and say what orivon.json must set for its database', async (context) => {
    const { config, problems } = await built(context, { processes: ['db.js'] }, { 'db.js': "import { DatabaseSync } from 'node:sqlite'\nexport const open = (file) => new DatabaseSync(file)\n" })
    expect(config.processes['db.js']?.format).toBe('esm')
    expect(problems).toEqual([warning(words.PROJECT_FILE, words.electronProcessIsolation('db.js'))])
  })
})

const UTILITY_PAGE = 'src/shim/child-process/tests/utility-page.ts'
const IN_PROCESS = 'src/shim/child-process/tests/support/in-process-utility.ts'
const LAUNCH = 'src/shim/child-process/utility.ts'
const FORK = 'src/shim-electron/utility-process.ts'
const DISK = 'src/shim/tests/support/real-disk-fs.ts'

interface Emitting { once: (event: string, listener: (...args: unknown[]) => void) => void, postMessage: (message: unknown) => void, kill: () => boolean, pid: number | undefined }
interface ShimProcesses {
  utilityPage: (config: BootConfig, href: string, orivon: unknown) => Promise<{ utilityProcess: { fork: (path: string, args?: unknown, options?: unknown) => Emitting } }>
  endAll: (page: unknown) => Promise<void>
  InProcessUtilityWorker: new (url: string, options: unknown) => unknown
  scripts: Map<string, (scope: Record<string, unknown>) => unknown>
  utilityWorkers: unknown[]
  createUtilityLaunch: (create: (url: string, options: unknown) => unknown) => unknown
  registerUtilityLaunch: (launch: unknown) => void
  PROCESS_EXPORTS_GLOBAL: string
  createRealDiskFs: () => Promise<{ orivon: unknown, cleanup: () => Promise<void> }>
}

async function shimProcesses (context: TestContext): Promise<ShimProcesses> {
  const absent = [UTILITY_PAGE, IN_PROCESS, LAUNCH, FORK, DISK].find((file) => !existsSync(join(SHIM, file)))
  if (absent !== undefined) context.skip(`the shim at ${SHIM} has no ${absent}: set ORIVON_SHIM_ROOT to a checkout of the shim that has it`)
  const modules = await Promise.all([UTILITY_PAGE, IN_PROCESS, LAUNCH, FORK, DISK].map(async (file) => await import(pathToFileURL(join(SHIM, file)).href) as Record<string, unknown>))
  return Object.assign({}, ...modules) as ShimProcesses
}

/** As `importScripts` runs a script in a classic Worker: in the Worker's global scope, where a `var` at its top is a global of the scope. */
function runClassic (text: string, scope: Record<string, unknown>): void {
  const run = new Function('globalThis', 'self', 'require', `${text}\nreturn typeof ${PROCESS_EXPORTS} === 'undefined' ? undefined : ${PROCESS_EXPORTS}`) as (...given: unknown[]) => unknown
  const exported = run(scope, scope, scope['require'])
  if (exported !== undefined) scope[PROCESS_EXPORTS] = exported
}

describe('a process the build bundled, forked through the shim', () => {
  const ended: (() => Promise<void> | void)[] = []
  afterEach(async () => {
    for (const end of ended.splice(0).reverse()) await end()
    vi.unstubAllGlobals()
  })

  it('answers a message, reaching a listed file by the path main hands it and the files of electron.files where its own folder says, and exits when told', async (context) => {
    const { rawDir, config } = await built(context, ACTUAL_BLOCK, ACTUAL)
    const shim = await shimProcesses(context)
    expect(PROCESS_EXPORTS).toBe(shim.PROCESS_EXPORTS_GLOBAL)

    const disk = await shim.createRealDiskFs()
    ended.push(() => disk.cleanup())
    vi.stubGlobal('orivon', disk.orivon)
    shim.registerUtilityLaunch(shim.createUtilityLaunch((url, options) => new shim.InProcessUtilityWorker(url, options)))
    ended.push(() => { shim.registerUtilityLaunch(null); shim.scripts.clear(); shim.utilityWorkers.length = 0 })
    const site = 'https://site.test/'
    for (const bundle of Object.values(config.processes)) {
      const text = readFileSync(join(rawDir, bundle.url), 'utf8')
      shim.scripts.set(new URL(bundle.url, site).href, (scope) => { runClassic(text, scope) })
    }

    const page = await shim.utilityPage(config, `${site}index.html`, disk.orivon)
    ended.push(() => shim.endAll(page))
    const child = page.utilityProcess.fork(`${config.mainDirname}/packages/desktop-electron/server.js`, [], { env: { lootCoreScript: `${APP_PATH}/packages/loot-core/bundle.js` } })
    const answered = new Promise((resolve) => { child.once('message', resolve) })
    const exited = new Promise((resolve) => { child.once('exit', resolve) })
    child.postMessage('hello')
    const index = JSON.parse(readFileSync(join(rawDir, config.files?.index ?? 'none'), 'utf8')) as FilesIndex
    expect(await answered).toEqual({ said: 'HELLO!', migrations: `${config.appPath}/${index.files[0]?.path.replace(/\/001\.sql$/, '') ?? 'none'}`, type: 'utility' })
    // `process.exit` in a listener of the process: an exit from a promise's callback would reach the scope of a real Worker, which
    // this Worker run in the test's own process has not.
    child.postMessage('bye')
    expect(await exited).toBe(0)
  })
})
