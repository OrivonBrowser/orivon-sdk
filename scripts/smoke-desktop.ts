// `npm run smoke` for a desktop template (kind `desktop`, a Pear desktop app): the path a developer takes. `init` with the default
// answers, `npm ci --ignore-scripts` from the template's frozen lock (`smoke.lock.json`, so the same packages make the same worker),
// `build` and `check`. The lock is written without the worker's plugin, `orivon-bare-wasm`, which is taken
// from the folder `ORIVON_BARE_WASM` names, its package or its repository; with none, the run ends after the install and says so.
// The program is a placeholder, an empty WebAssembly module whose `linked.json` lists the add-ons the template freezes
// (`smoke.linked`). Then the plugin's folder of the site is read: the program and the worker's bundle are there, the bundle loads
// each listed add-on as `builtin:`, the manifest asks cross-origin isolation and room for the sockets, the sha256 of the bundle is
// the one the template freezes (`smoke.workerSha256`) and the main bundle holds none of the packages the plugin's `pear-runtime`
// exists to keep out. A shim that takes no replacements stops the build, which the run says. No Electron is started, and no window
// opens.
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PLUGINS_FOLDER } from '../packages/sdk/src/site.ts'
import { REPO_ROOT } from './lib.ts'

const CLI = join(REPO_ROOT, 'packages', 'sdk', 'src', 'cli.ts')
export const LOCK_FILE = 'smoke.lock.json'
/** What `npm` is told: the cache first, and no audit, funding note or update check, which reach the network. */
const NPM_QUIET = { npm_config_prefer_offline: 'true', npm_config_audit: 'false', npm_config_fund: 'false', npm_config_update_notifier: 'false' }
/** The packages a stand-in for `pear-runtime` exists to keep out of the main process's bundle. */
export const KEPT_OUT = ['corestore', 'hyperswarm', 'hypercore', 'rocksdb-native']
const FOLDER = 'project'
export const PLUGIN = 'orivon-bare-wasm'
const BUNDLE = 'workers/main.js.bundle'

export interface DesktopResult {
  problems: string[]
  /** The sha256 of the worker's bundle, once the build got that far. */
  workerSha256?: string
  files?: number
  bytes?: number
  /** Said and not failed: what the shim in reach lacks. */
  notes: string[]
  kept?: string
}

interface Frozen { sha256?: string, linked: string[] }

function frozen (name: string): Frozen {
  try {
    const meta = JSON.parse(readFileSync(join(REPO_ROOT, 'templates', name, 'template.json'), 'utf8')) as { smoke?: { workerSha256?: unknown, linked?: unknown } }
    const { workerSha256, linked } = meta.smoke ?? {}
    return {
      ...(typeof workerSha256 === 'string' && workerSha256 !== '' ? { sha256: workerSha256 } : {}),
      linked: Array.isArray(linked) ? linked.filter((one): one is string => typeof one === 'string') : []
    }
  } catch {
    return { linked: [] }
  }
}

/** The smallest module WebAssembly takes, and the `linked.json` beside it, in `dir`. Returns the program's path. */
export function placeholderProgram (dir: string, linked: readonly string[]): string {
  const bytes = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0])
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'bare.wasm'), bytes)
  writeFileSync(join(dir, 'linked.json'), `${JSON.stringify({ sha256: createHash('sha256').update(bytes).digest('hex'), linked })}\n`)
  return join(dir, 'bare.wasm')
}

function run (command: string, argv: string[], cwd: string, program: string): { status: number | null, text: string } {
  // Windows starts npm from its `.cmd` file, which only a shell runs; npm's arguments here hold no space.
  const shell = command === 'npm' && process.platform === 'win32'
  const ran = spawnSync(shell ? [command, ...argv].join(' ') : command, shell ? [] : argv, { cwd, encoding: 'utf8', env: { ...process.env, ...NPM_QUIET, NODE_OPTIONS: '', ORIVON_BARE_PROGRAM: program }, timeout: 600_000, shell })
  return { status: ran.status, text: `${ran.stdout}${ran.stderr}`.trim() }
}

const ended = (what: string, status: number | null, text: string): string =>
  `${what} ended with ${status === null ? 'no exit code' : `exit ${String(status)}`}: ${text.split('\n').slice(-6).join(' | ')}`

type Step = (what: string, command: string, argv: string[], cwd: string) => boolean

const hashOf = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex')

/** What is wrong with the worker and the manifest a build wrote, in the project's out folder; `linked` are the add-ons the bundle must load. */
export function workerProblems (out: string, linked: readonly string[]): { problems: string[], files: number, bytes: number, sha256?: string } {
  const problems: string[] = []
  const folder = join(out, PLUGINS_FOLDER, PLUGIN)
  let files = 0
  let bytes = 0
  let sha256: string | undefined
  for (const path of ['bare.wasm', BUNDLE]) {
    try {
      const held = readFileSync(join(folder, path))
      files += 1
      bytes += held.length
      if (path !== BUNDLE) continue
      sha256 = hashOf(held)
      for (const addon of linked) if (!held.includes(`builtin:${addon}`)) problems.push(`the bundle does not load ${addon} as linked into the program`)
    } catch (error) {
      problems.push(`${PLUGINS_FOLDER}/${PLUGIN}/${path} cannot be read: ${(error as Error).message}`)
    }
  }
  try {
    const manifest = JSON.parse(readFileSync(join(out, '.well-known', 'orivon.json'), 'utf8')) as { crossOriginIsolated?: unknown, capabilities?: { bare?: unknown, net?: { concurrentSockets?: unknown, udp?: unknown } } }
    if (manifest.crossOriginIsolated !== true) problems.push('the manifest does not set crossOriginIsolated')
    if (manifest.capabilities?.net?.concurrentSockets !== 512) problems.push('the manifest does not ask 512 sockets')
    if (manifest.capabilities?.net?.udp === undefined) problems.push('the manifest asks no UDP')
    if (manifest.capabilities?.bare !== undefined) problems.push('the manifest holds capabilities.bare, which a WebAssembly worker does not ask')
  } catch (error) {
    problems.push(`the manifest cannot be read: ${(error as Error).message}`)
  }
  return { problems, files, bytes, ...(sha256 === undefined ? {} : { sha256 }) }
}

/**
 * The plugin installed in `project` from `from`: a link to the package's folder, or, for its repository, a folder holding the
 * package's manifest and a link to the plugin's code, so that its dependencies are found where the repository has them.
 */
export function placePlugin (project: string, from: string): void {
  const at = join(project, 'node_modules', PLUGIN)
  const template = join(from, 'packaging', 'package.template.json')
  if (!existsSync(template)) {
    symlinkSync(realpathSync(from), at, 'dir')
    return
  }
  mkdirSync(at, { recursive: true })
  copyFileSync(template, join(at, 'package.json'))
  symlinkSync(realpathSync(join(from, 'plugin')), join(at, 'plugin'), 'dir')
}

/** `package.json` of `project` without the plugin, which the lock does not hold; what it was is returned. */
function withoutPlugin (project: string): string {
  const path = join(project, 'package.json')
  const written = readFileSync(path, 'utf8')
  const manifest = JSON.parse(written) as { devDependencies?: Record<string, string> }
  delete manifest.devDependencies?.[PLUGIN]
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`)
  return written
}

/** Which of `KEPT_OUT` the main process's bundle in `out` mentions: none, with a shim that replaces `pear-runtime`. */
function mainMentions (out: string): string[] {
  const folder = join(out, 'orivon-electron')
  const mains = existsSync(folder) ? readdirSync(folder).filter((file) => /^main\..*\.js$/.test(file)) : []
  const text = mains.map((file) => readFileSync(join(folder, file), 'utf8')).join('\n')
  return KEPT_OUT.filter((name) => text.includes(name))
}

/** `build`, `check` and what they wrote, of a project whose other packages are installed. */
function made (project: string, name: string, held: Frozen, result: DesktopResult, step: Step, program: string): void {
  const from = process.env['ORIVON_BARE_WASM']
  if (from === undefined || from === '') {
    result.notes.push(`ORIVON_BARE_WASM does not name the folder of ${PLUGIN}, so nothing was built`)
    return
  }
  placePlugin(project, from)
  const built = run(process.execPath, [CLI, 'build'], project, program)
  // The sentence of a shim that takes no replacements: nothing this repository can build until a shim release does.
  if (built.status !== 0 && built.text.includes('cannot replace an import')) {
    result.notes.push('the shim in reach cannot replace an import (set ORIVON_SHIM_ROOT to one that can), so nothing was built')
    return
  }
  if (built.status !== 0) {
    result.problems.push(ended('orivon-sdk build', built.status, built.text))
    return
  }
  if (!step('orivon-sdk check', process.execPath, [CLI, 'check'], project)) return
  const out = join(project, 'dist-orivon')
  const read = workerProblems(out, held.linked)
  result.problems.push(...read.problems)
  Object.assign(result, { files: read.files, bytes: read.bytes, ...(read.sha256 === undefined ? {} : { workerSha256: read.sha256 }) })
  if (read.sha256 !== undefined && read.sha256 !== held.sha256) result.problems.push(held.sha256 === undefined ? `templates/${name}/template.json holds no smoke.workerSha256: freeze ${read.sha256}` : `the worker hashes to ${read.sha256} and templates/${name}/template.json freezes ${held.sha256}: if the template or a dependency changed on purpose, freeze the new hash`)
  const mentioned = mainMentions(out)
  if (mentioned.length > 0) result.problems.push(`the main bundle holds ${mentioned.join(', ')}, which the plugin's pear-runtime keeps out`)
}

/** The desktop template `name` through the path, in a folder of its own that goes away when everything passed; `lock` writes the lock `npm install` made as the template's. */
export function smokeDesktop (name: string, lock = false): DesktopResult {
  const parent = mkdtempSync(join(tmpdir(), 'orivon-sdk-smoke-'))
  const project = join(parent, FOLDER)
  const result: DesktopResult = { problems: [], notes: [] }
  const held = frozen(name)
  const program = placeholderProgram(join(parent, 'program'), held.linked)
  const step = (what: string, command: string, argv: string[], cwd: string): boolean => {
    const { status, text } = run(command, argv, cwd, program)
    if (status === 0) return true
    result.problems.push(ended(what, status, text))
    return false
  }
  const locked = join(REPO_ROOT, 'templates', name, LOCK_FILE)
  if (!lock && !existsSync(locked)) result.problems.push(`templates/${name} holds no ${LOCK_FILE}: write it with node scripts/smoke-templates.ts --lock ${name}`)
  else if (step(`orivon-sdk init ${FOLDER} --template ${name}`, process.execPath, [CLI, 'init', FOLDER, '--template', name, '--yes'], parent)) {
    if (!lock) copyFileSync(locked, join(project, 'package-lock.json'))
    const written = withoutPlugin(project)
    const installed = step(lock ? 'npm install --ignore-scripts' : 'npm ci --ignore-scripts', 'npm', [lock ? 'install' : 'ci', '--ignore-scripts'], project)
    if (installed && lock) copyFileSync(join(project, 'package-lock.json'), locked)
    if (installed) {
      writeFileSync(join(project, 'package.json'), written)
      made(project, name, held, result, step, program)
    }
  }
  if (result.problems.length === 0) rmSync(parent, { recursive: true, force: true })
  else result.kept = parent
  return result
}
