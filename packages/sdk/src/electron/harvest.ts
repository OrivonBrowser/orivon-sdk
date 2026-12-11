// What the app's own build replaces in the main process and in the preload, taken from the bundler config that builds them, so
// the SDK's bundle of the same source reads the same constants and resolves the same names. Only an app whose `package.json`
// starts it from another file than `electron.main` has such a build; the config is found among the files the scripts name with
// --config and the usual names (webpack's, Vite's, electron-vite's and Electron Forge's), and each one is run in a process of
// its own (`harvest-child.ts`), in the project's folder, with a time limit. What comes back is data: each value is kept only
// as far as the SDK's bundler takes a setting for it, each one kept is said once at its config, and each one not kept is a
// warning there. A config that throws, ends its process or does not answer is a warning too, and the bundle is made without it.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { commandEnv } from '../command-env.ts'
import { inProject, isFile, readConfigs } from '../commands/init-electron-configs.ts'
import { namedConfigs, scriptsOf } from '../commands/init-electron-scripts.ts'
import { hint, isFields, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { listProject } from '../project-files.ts'
import type { ElectronSettings, Project } from '../project.ts'
import * as words from '../words.ts'
import { APP_PATH, mainPlaceOf } from './app.ts'
import type { ChildAnswer, ChildJob, RawConfig, RawPart, Role, Tool } from './harvest-child.ts'
import { defineValue, isEntityName } from './harvest-values.ts'

/** What one part is bundled with beside the SDK's own settings: each name to the code that replaces it, each module name to where it resolves. */
export interface PartSettings { define: Record<string, string>, alias: Record<string, string> }

export interface Harvest {
  main: PartSettings
  preload: PartSettings
  /** A hint for each value kept, a warning for each one that could not be and for each config that could not be read. */
  findings: Finding[]
}

export interface HarvestOptions {
  /** How long one config is given to answer, in milliseconds. */
  timeoutMs?: number
}

const TIMEOUT_MS = 30_000
const ROLES = ['main', 'preload'] as const
/** The names the SDK answers itself, whatever a config gives them: the tab is the platform, and the bundle is a production one. */
const OWNED = new Set(['process', 'process.platform', 'process.arch', 'process.type', 'process.env.NODE_ENV'])
const ELECTRON_VITE_NAME = /^electron\.vite\.config\.[cm]?[jt]s$/
const FORGE_NAME = /^forge\.config\.[cm]?[jt]s$/
/** The module a name a config resolves to nothing is bundled as. */
const EMPTY_MODULE = 'electron/empty.cjs'
const ENV_PREFIX = 'import.meta.env.'

interface Candidate { file: string, tool: Tool, roles: Role[] }

const none = (): Harvest => ({ main: { define: {}, alias: {} }, preload: { define: {}, alias: {} }, findings: [] })
const tidy = (path: string): string => posix.normalize(path.replaceAll('\\', '/')).replace(/^\.\//, '')

function real (path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

/**
 * The configs that may build the main process or the preload, each project-relative: a webpack config whose entries name the
 * source of one (or whose entries are not written out, so only running it tells), each Vite config, electron-vite's, and
 * Electron Forge's, which names the configs its plugin builds with. A webpack config whose entries are other files is the page's.
 */
function candidates (project: Project, electron: ElectronSettings): Candidate[] {
  const root = project.dir
  const pkg = project.packageJson ?? {}
  const files = listProject(root)
  const sources: Record<Role, string | undefined> = { main: tidy(electron.main), preload: electron.preload === undefined ? undefined : tidy(electron.preload) }
  const found = new Map<string, Candidate>()
  const add = (file: string, tool: Tool, roles: Role[]): void => {
    if (!found.has(file) && isFile(join(root, file))) found.set(file, { file, tool, roles })
  }
  for (const config of readConfigs(root, files, namedConfigs(scriptsOf(pkg)).filter((named) => named.tool !== 'tsc'))) {
    if (config.tool === 'vite') add(config.file, 'vite', [])
    if (config.tool !== 'webpack') continue
    const roles = ROLES.filter((role) => config.entries.some((entry) => entry.source === sources[role]))
    if (roles.length > 0 || config.entries.length === 0) add(config.file, 'webpack', roles)
  }
  for (const file of files) {
    if (ELECTRON_VITE_NAME.test(file)) add(file, 'electron-vite', [])
    if (FORGE_NAME.test(file)) add(file, 'forge', [])
  }
  const forge = isFields(pkg['config']) ? pkg['config']['forge'] : undefined
  if (typeof forge === 'string' && inProject(root, forge) !== undefined) add(tidy(forge), 'forge', [])
  return [...found.values()]
}

type Answer = { read: RawConfig } | { failed: string }

/** One config read in a process of its own: what it answered, or why there is no answer. */
function readInChild (project: Project, job: ChildJob, timeoutMs: number): Promise<Answer> {
  const own = fileURLToPath(import.meta.url)
  const child = join(own, '..', `harvest-child${own.endsWith('.ts') ? '.ts' : '.js'}`)
  return new Promise((resolve) => {
    let settled = false
    const settle = (answer: Answer): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(answer)
    }
    const started = spawn(process.execPath, [child, JSON.stringify(job)], {
      cwd: project.dir,
      env: { ...commandEnv(project.dir, process.env), NODE_ENV: 'production' },
      stdio: ['ignore', 'ignore', 'ignore', 'ipc']
    })
    const timer = setTimeout(() => {
      settle({ failed: words.electronHarvestTimeout(timeoutMs) })
      started.kill('SIGKILL')
    }, timeoutMs)
    started.on('error', (error) => { settle({ failed: words.electronHarvestNotStarted(error.message) }) })
    // The answer is kept until the process has ended and its channel has closed: nothing of a config is left running behind
    // the build, and an answer sent just before the end has arrived by then.
    let answer: Answer | undefined
    let status: number | string | undefined
    let closed = false
    const ended = (): void => {
      if (status !== undefined && closed) settle(answer ?? { failed: words.electronHarvestEnded(status) })
    }
    started.on('message', (message) => {
      const [read] = (message as ChildAnswer).configs
      if (read !== undefined) answer ??= read.error === undefined ? { read } : { failed: words.electronHarvestFailed(read.error) }
    })
    started.on('exit', (code, signal) => {
      status = code ?? signal ?? 'no status'
      ended()
    })
    started.on('disconnect', () => {
      closed = true
      ended()
    })
  })
}

/**
 * What one config gives one part: its values into `into`, and what is said of each. The first config to give a name speaks for
 * it, so a config Electron Forge names and the same file found by its own name say each value once.
 */
function settlePart (project: Project, part: Role, at: string, raw: RawPart, into: PartSettings): Finding[] {
  const kept: Finding[] = []
  const refused: Finding[] = []
  const owned: string[] = []
  const take = (key: string, value: string, said: string | undefined): void => {
    if (Object.hasOwn(into.define, key)) return
    into.define[key] = value
    if (said !== undefined) kept.push(hint(at, said))
  }
  for (const define of raw.defines) {
    const whole = define.whole === true
    if (OWNED.has(define.key)) {
      if (!whole && !owned.includes(define.key)) owned.push(define.key)
    } else if (!isEntityName(define.key)) {
      refused.push(warning(at, words.electronHarvestUnread(part, define.key, words.HARVEST_UNREAD.name)))
    } else if (define.unread !== undefined) {
      refused.push(warning(at, words.electronHarvestUnread(part, define.key, words.HARVEST_UNREAD[define.unread])))
    } else {
      const value = defineValue(define.code ?? '')
      if (value === undefined) {
        if (!whole) refused.push(warning(at, words.electronHarvestUnread(part, define.key, words.HARVEST_UNREAD.code)))
      } else if (define.key === 'process.env') {
        take(define.key, productionEnv(value), undefined)
      } else {
        take(define.key, value, whole ? undefined : define.envFile === undefined ? words.electronHarvestDefine(part, define.key, value) : words.electronHarvestEnvFile(part, define.key, define.envFile))
      }
    }
  }
  for (const alias of raw.aliases) {
    const name = alias.name.replace(/\$$/, '')
    const named = name !== '' && !/^[./]|\/$|\*/.test(name)
    const to = alias.ignored === true ? emptyModule(project) : alias.to
    if (!named || to === undefined || (!isAbsolute(to) && /^\.{1,2}(?:[\\/]|$)/.test(to))) {
      refused.push(warning(at, words.electronHarvestAliasUnread(part, alias.name)))
    } else if (!Object.hasOwn(into.alias, name)) {
      into.alias[name] = to
      kept.push(hint(at, alias.ignored === true ? words.electronHarvestIgnored(part, name) : words.electronHarvestAlias(part, name, inProject(project.dir, to) ?? to)))
    }
  }
  if (owned.length > 0) kept.push(hint(at, words.electronHarvestOwned(part, owned)))
  return [...kept, ...refused]
}

/** A whole `process.env` a config writes out, with its `NODE_ENV` the one the SDK bundles with. */
function productionEnv (value: string): string {
  try {
    const env: unknown = JSON.parse(value)
    return isFields(env) && Object.hasOwn(env, 'NODE_ENV') ? JSON.stringify({ ...env, NODE_ENV: 'production' }) : value
  } catch {
    return value
  }
}

/** The file of the empty module, written under the project's working folder the first time a config asks for one. */
function emptyModule (project: Project): string {
  const file = join(project.stateDir, EMPTY_MODULE)
  if (!existsSync(file)) {
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, 'module.exports = {}\n')
  }
  return file
}

/** The names Electron Forge's plugin defines in the main process for each window it builds: where its page is, and its preload. */
function forgeNames (forge: NonNullable<RawConfig['forge']>): RawPart {
  const defines = forge.windows.flatMap(({ name, preload }) => {
    const upper = name.toUpperCase().replace(/ /g, '_')
    if (forge.tool === 'vite') return [{ key: `${upper}_VITE_DEV_SERVER_URL`, code: 'undefined' }, { key: `${upper}_VITE_NAME`, code: JSON.stringify(name) }]
    const page = { key: `${upper}_WEBPACK_ENTRY`, code: JSON.stringify(`file://${APP_PATH}/.webpack/renderer/${name}/index.html`) }
    return preload ? [page, { key: `${upper}_PRELOAD_WEBPACK_ENTRY`, code: JSON.stringify(`${APP_PATH}/.webpack/renderer/${name}/preload.js`) }] : [page]
  })
  return { defines, aliases: [] }
}

/** `import.meta.env` as one object, from the members a config gave: code reads the whole of it as well as a member. */
function wholeEnv (part: PartSettings): void {
  const members = Object.keys(part.define).filter((key) => key.startsWith(ENV_PREFIX) && !key.slice(ENV_PREFIX.length).includes('.')).sort()
  if (members.length === 0 || Object.hasOwn(part.define, 'import.meta.env')) return
  const env: Record<string, unknown> = {}
  for (const key of members) {
    try {
      env[key.slice(ENV_PREFIX.length)] = JSON.parse(part.define[key] as string)
    } catch {
      // A member that is a name and no value is read through its own entry.
    }
  }
  part.define['import.meta.env'] = JSON.stringify(env)
}

/**
 * What the app's own build replaces in the main process and the preload of `project`. Nothing is looked for, and no config is
 * run, when `package.json` starts the app from `electron.main` itself: that file is then what runs, whether the app has no
 * build of its own or `electron.main` names the file that build wrote, with everything replaced in it already.
 */
export async function harvestApp (project: Project, electron: ElectronSettings, options: HarvestOptions = {}): Promise<Harvest> {
  if (mainPlaceOf(project, electron).dirname !== 'main-folder') return none()
  const found = candidates(project, electron)
  if (found.length === 0) return none()
  const root = real(project.dir)
  const sources: ChildJob['sources'] = { main: real(join(project.dir, electron.main)), ...(electron.preload === undefined ? {} : { preload: real(join(project.dir, electron.preload)) }) }
  const answers = await Promise.all(found.map((one) => readInChild(project, { root, sources, configs: [{ ...one, file: join(root, one.file) }] }, options.timeoutMs ?? TIMEOUT_MS)))

  const { findings, ...gathered } = none()
  for (const [index, answer] of answers.entries()) {
    const at = (found[index] as Candidate).file
    if ('failed' in answer) {
      findings.push(warning(at, answer.failed))
      continue
    }
    for (const role of ROLES) {
      const raw = answer.read.parts[role]
      if (raw !== undefined) findings.push(...settlePart(project, role, at, raw, gathered[role]))
    }
    if (answer.read.forge !== undefined) findings.push(...settlePart(project, 'main', at, forgeNames(answer.read.forge), gathered.main))
  }
  for (const role of ROLES) wholeEnv(gathered[role])
  return { ...gathered, findings }
}
