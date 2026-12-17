// The Next.js adapter: starts and builds a project through its own Next.js, the one installed in the project and never the
// SDK's, run as a process the way `next dev` and `next build` are. Before Next.js runs, the project is checked (`next-check.ts`):
// each setting it lacks is one problem, and Next.js does not run. The project's configuration carries `withOrivon`
// (`next-config.ts`), which sends a page's built-ins to the shim under either of Next's bundlers and says, in a file this
// adapter names through the environment, that it ran and where the configuration writes a static export: what the check could
// not read in the file is found missing there, after Next.js ran. The dev server listens on this computer alone, on a free port;
// a build's static export is moved to `.orivon/raw`. Next's own bundler is never chosen here: the project's Next.js runs with
// the one it runs with by default.
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { commandEnv } from '../command-env.ts'
import { startServer } from '../dev/server-process.ts'
import type { Ended } from '../dev/server-process.ts'
import { waitForAddress } from '../dev/wait.ts'
import { isFields, problem } from '../findings.ts'
import type { Project } from '../project.ts'
import { STATE_FOLDER } from '../project-settings.ts'
import { SHIM_ROOT_VARIABLE } from '../shim-location.ts'
import * as words from '../words.ts'
import { AdapterFailure, failureFindings } from './failure.ts'
import { NO_CONFIG, WRAPPER, configOf, nextSettingsMissing } from './next-check.ts'
import { APPLIED_VARIABLE } from './next-config.ts'
import { RAW, rawDirOf } from './raw.ts'
import { shimModules } from './shim-modules.ts'
import type { Adapter, AdapterContext } from './types.ts'

export { withOrivon } from './next-config.ts'
export type { WithOrivonOptions } from './next-config.ts'

const TOOL = 'Next.js'
const PACKAGE = 'next'
const PACKAGE_FILE = 'package.json'
const LOOPBACK = '127.0.0.1'
/** Where `withOrivon` says it ran, under the project's `.orivon`. */
const APPLIED = 'next-applied.json'
const EXPORT = 'export'
/** Where Next writes a static export, unless the configuration names another folder than Next's own for what it builds. */
const EXPORT_FOLDER = 'out'
const OWN_FOLDER = '.next'
/** A path no page has: any answer to it says the server has read its configuration, and nothing is compiled for it. */
const PROBE = '/_next/static/orivon-sdk-ready'
const RETRY_MS = 100
// The colours a terminal is sent and the showing of its cursor, which a line of a finding does not carry.
// eslint-disable-next-line no-control-regex
const COLOURS = /\u001B\[[0-9;?]*[A-Za-z]/g
/** What Next says of its own address, which is not the one to open: the SDK's proxy says its own. */
const OWN_ADDRESS = /^\s*- (?:Local|Network):/
const REASON = /^\s*\w*Error: (.+)$/
const SAID = /^> (.+)$/
const NO_REASON = 'Build error occurred'
/** How Turbopack reports a module it has no file for in a page, a built-in among them. */
const EXTERNAL = /does not support external modules \(request: ([^)]+)\)/
const AT_FILE = /^\.\/(.+?)(?::\d+:\d+)?$/
const COMMIT = 'git rev-parse'
/** How many lines after a reason that ends with a colon are its own. */
const CARRIED = 2
const PLACE = '\u0000'

/** The Next.js installed in a project: its version and the program its package names. */
interface Installed {
  version: string
  program: string
}

/** What `withOrivon` said of the configuration it was handed. */
interface Applied {
  output?: string
  distDir?: string
  /** Set when the configuration sets `trailingSlash: false`, which `withOrivon` keeps. */
  trailingSlash?: false
}

function nextOf (project: Project): Installed {
  try {
    const manifest = createRequire(join(project.dir, PACKAGE_FILE)).resolve(`${PACKAGE}/${PACKAGE_FILE}`)
    const own: unknown = JSON.parse(readFileSync(manifest, 'utf8'))
    const bin = isFields(own) ? own['bin'] : undefined
    const program = typeof bin === 'string' ? bin : isFields(bin) ? bin[PACKAGE] : undefined
    if (!isFields(own) || typeof own['version'] !== 'string' || typeof program !== 'string') throw new Error(PACKAGE)
    return { version: own['version'], program: join(dirname(manifest), program) }
  } catch {
    throw new AdapterFailure([problem(PACKAGE_FILE, words.adaptersNoNext)])
  }
}

/** The Next.js of a project that lacks no setting the SDK's build needs; otherwise rejects with each setting it lacks, after the Next.js it lacks too. */
async function checked (project: Project): Promise<Installed> {
  const missing = await nextSettingsMissing(project)
  try {
    const next = nextOf(project)
    if (missing.length === 0) return next
  } catch (error) {
    if (missing.length === 0) throw error
    missing.unshift(...failureFindings(error))
  }
  throw new AdapterFailure(missing)
}

/** Whether the project's configuration names `withOrivon` at all: one that does and stopped before it ran failed for a reason of its own. */
function namesWrapper (project: Project): boolean {
  const config = configOf(project)
  return config !== undefined && readFileSync(join(project.dir, config), 'utf8').includes(WRAPPER)
}

const notWrapped = (project: Project): AdapterFailure => new AdapterFailure([problem(configOf(project) ?? NO_CONFIG, words.adaptersNextNotWrapped)])

function isFolder (path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/** The file `withOrivon` is to write, with none there yet. */
function appliedFile (project: Project): string {
  const file = join(project.stateDir, APPLIED)
  mkdirSync(project.stateDir, { recursive: true })
  rmSync(file, { force: true })
  return file
}

function appliedOf (file: string): Applied | undefined {
  try {
    const read: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (!isFields(read)) return undefined
    return { ...(typeof read['output'] === 'string' ? { output: read['output'] } : {}), ...(typeof read['distDir'] === 'string' ? { distDir: read['distDir'] } : {}), ...(read['trailingSlash'] === false ? { trailingSlash: false as const } : {}) }
  } catch {
    return undefined
  }
}

/** What Next's process is given beyond what this one has: the shim the SDK runs with, the mode Next expects for the command, and the file to say it ran in. */
const envOf = (ctx: AdapterContext, mode: 'development' | 'production', applied: string): NodeJS.ProcessEnv => ({ ...process.env, [SHIM_ROOT_VARIABLE]: ctx.shim, NODE_ENV: mode, [APPLIED_VARIABLE]: applied })

/** Every line `child` writes, without its colours, kept in `said` and passed to `log`; settles when both of its streams have closed. */
async function passOn (child: ChildProcess, said: string[], log: (line: string) => void): Promise<void> {
  const streams = [child.stdout, child.stderr].filter((stream) => stream !== null)
  await Promise.all(streams.map((stream) => new Promise<void>((resolve) => {
    const reader = createInterface({ input: stream })
    reader.on('line', (written) => {
      const line = written.replace(COLOURS, '')
      if (line.trim() === '') return
      said.push(line)
      if (!OWN_ADDRESS.test(line)) log(line)
    })
    reader.once('close', resolve)
  })))
}

function endOf (child: ChildProcess): Promise<Ended> {
  return new Promise((resolve) => {
    child.once('error', (error) => { resolve({ failed: error.message }) })
    child.once('exit', (code, signal) => { resolve(signal === null ? { code: code ?? 1 } : { signal }) })
  })
}

/** A port of this computer nothing listens on. */
function freePort (): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, LOOPBACK, () => {
      const address = server.address()
      server.close(() => { resolve(typeof address === 'object' && address !== null ? address.port : 0) })
    })
  })
}

/** Settles with true once the server at `upstream` answers a request, which it does when it has read its configuration, and with false when told to stop. */
async function answers (upstream: string, signal: AbortSignal): Promise<boolean> {
  while (!signal.aborted) {
    try {
      const answer = await fetch(`${upstream}${PROBE}`, { signal, redirect: 'manual' })
      await answer.body?.cancel()
      return true
    } catch {
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
    }
  }
  return false
}

/**
 * The file of the project a line such as `./app/page.tsx:3:1` names, when it names one. Turbopack writes the path from the
 * folder it takes for the root, which is the project's or one above it.
 */
function fileAt (project: Project, line: string | undefined): string | undefined {
  const found = AT_FILE.exec(line?.trim() ?? '')?.[1]
  if (found === undefined) return undefined
  for (let folder = project.dir; ; folder = dirname(folder)) {
    const path = relative(project.dir, join(folder, found))
    if (path !== '' && !path.startsWith('..') && !isAbsolute(path) && existsSync(join(folder, found))) return path.split(sep).join('/')
    if (dirname(folder) === folder) return undefined
  }
}

/** The built-in the shim has no module for that `line` reports, as Turbopack says it or as the plugin `withOrivon` gives webpack does. */
function unmappedIn (line: string, ctx: AdapterContext): string | undefined {
  const [before, after] = words.adaptersUnmapped(PLACE).split(PLACE) as [string, string]
  const from = line.indexOf(before)
  const to = line.indexOf(after, from + before.length)
  if (from !== -1 && to !== -1 && after !== '') return line.slice(from + before.length, to)
  const external = EXTERNAL.exec(line)?.[1]
  try {
    return external !== undefined && shimModules(ctx.shim).isUnmapped(external) ? external : undefined
  } catch {
    return undefined
  }
}

/**
 * What a start or a build that Next ended is told as, in one finding: the configuration that never called `withOrivon`, the
 * built-in the shim has no module for beside the file that imports it, the commit a build id is read from and is not there,
 * and otherwise Next's own reason, which names what a static export refuses.
 */
function failureOf (ctx: AdapterContext, said: readonly string[], ended: Ended, applied: Applied | undefined): AdapterFailure {
  const { project } = ctx
  if (applied === undefined && !namesWrapper(project)) return notWrapped(project)
  const nearest = (index: number): string | undefined => said.slice(0, index).reverse().map((line) => fileAt(project, line)).find((file) => file !== undefined)
  for (const [index, line] of said.entries()) {
    const unmapped = unmappedIn(line, ctx)
    if (unmapped !== undefined) return new AdapterFailure([problem(nearest(index) ?? words.PROJECT_FILE, words.adaptersUnmapped(unmapped))])
  }
  const at = said.findIndex((line) => REASON.test(line))
  if (at !== -1) {
    const reason = (REASON.exec(said[at] as string)?.[1] ?? '').trim()
    if (reason.includes(COMMIT)) return new AdapterFailure([problem(configOf(project) ?? NO_CONFIG, words.adaptersNextNoCommit)])
    const carried = reason.endsWith(':') ? said.slice(at + 1, at + 1 + CARRIED).map((line) => line.trim()) : []
    const file = carried.map((line) => fileAt(project, line)).find((found) => found !== undefined)
    return new AdapterFailure([problem(file ?? words.PROJECT_FILE, words.adaptersFailed(TOOL, [reason, ...carried].join(' ')))])
  }
  const told = said.map((line) => SAID.exec(line)?.[1]).find((text) => text !== undefined && text !== NO_REASON)
  const why = told ?? ('code' in ended ? words.adaptersEnded(ended.code) : 'signal' in ended ? words.adaptersSignalled(ended.signal) : ended.failed)
  return new AdapterFailure([problem(words.PROJECT_FILE, words.adaptersFailed(TOOL, why))])
}

export const nextAdapter: Adapter = {
  id: 'next',
  async start (ctx) {
    const next = await checked(ctx.project)
    const applied = appliedFile(ctx.project)
    const port = await freePort()
    const upstream = `http://${LOOPBACK}:${String(port)}`
    const said: string[] = []
    let child: ChildProcess | undefined
    // Next's own program, run by this Node with no shell between: its output is read here, a line at a time.
    const server = startServer({
      command: `${PACKAGE} dev`,
      root: ctx.project.dir,
      env: envOf(ctx, 'development', applied),
      output: 'inherit',
      spawn: (_command, options) => (child = spawn(process.execPath, [next.program, 'dev', '-H', LOOPBACK, '-p', String(port)], { ...options, shell: false, stdio: ['ignore', 'pipe', 'pipe'] }))
    })
    const passed = child === undefined ? Promise.resolve() : passOn(child, said, ctx.log)
    const waiting = new AbortController()
    const ready = async (): Promise<boolean> => {
      const found = await waitForAddress(new URL(upstream), { signal: waiting.signal, onNotice: () => { ctx.log(words.adaptersStillStarting(TOOL, upstream)) } })
      return found === 'answered' && await answers(upstream, waiting.signal)
    }
    const first = await Promise.race([ready(), server.ended])
    if (typeof first !== 'boolean') {
      waiting.abort()
      await passed
      throw failureOf(ctx, said, first, appliedOf(applied))
    }
    if (appliedOf(applied) === undefined) {
      await server.stop()
      throw notWrapped(ctx.project)
    }
    return { upstream, close: () => server.stop() }
  },
  async build (ctx) {
    const { project } = ctx
    const next = await checked(project)
    const applied = appliedFile(project)
    ctx.log(words.adaptersBuilding(TOOL, next.version))
    const said: string[] = []
    const child = spawn(process.execPath, [next.program, 'build'], { cwd: project.dir, env: commandEnv(project.dir, envOf(ctx, 'production', applied)), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    const [ended] = await Promise.all([endOf(child), passOn(child, said, ctx.log)])
    const told = appliedOf(applied)
    if (!('code' in ended) || ended.code !== 0) throw failureOf(ctx, said, ended, told)
    if (told === undefined) throw notWrapped(project)
    const config = configOf(project) ?? NO_CONFIG
    if (told.output !== EXPORT) throw new AdapterFailure([problem(config, words.adaptersNextNoExport)])
    const folder = told.distDir === undefined || told.distDir === OWN_FOLDER ? EXPORT_FOLDER : told.distDir
    const written = join(project.dir, folder)
    if (!isFolder(written)) throw new AdapterFailure([problem(config, words.adaptersFailed(TOOL, words.adaptersNextNothingWritten(folder)))])
    const rawDir = rawDirOf(project)
    try {
      rmSync(rawDir, { recursive: true, force: true })
      renameSync(written, rawDir)
    } catch (error) {
      throw new AdapterFailure([problem(`${STATE_FOLDER}/${RAW}`, words.cannotWrite(`${STATE_FOLDER}/${RAW}`, (error as Error).message))])
    }
    if (told.trailingSlash === false) ctx.log(words.adaptersNextFlat)
    return { rawDir }
  }
}
