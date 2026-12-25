// Whether npm holds a newer `orivon-sdk` than the one running, for the line a command opens with. Only an installed package
// asks: a clone's `package.json` is private, and a clone is updated with git. It asks only when a person reads standard error
// at a terminal, never in CI, and never when a variable of `OPT_OUT` is set. The registry is asked at most once a day, and the
// command waits for it for a short while at most; its answer is kept in the user's cache folder, and a failed or slow request
// says nothing. What the line says to run follows how the package was installed.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import { isFields } from './findings.ts'
import type { Fields } from './findings.ts'
import { packageManagerOf } from './project-scripts.ts'
import type { PackageManager } from './project-scripts.ts'
import { SDK_PUBLISHED, SDK_VERSION } from './version.ts'
import * as words from './words.ts'

/** The package a developer installs. It runs this one's command line at this one's version (every package carries one version), so its `latest` is compared with `SDK_VERSION`. */
export const PACKAGE = 'orivon-sdk'
/** How long an answer of the registry is kept before it is asked again. */
export const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000
/** How long a command waits for the registry before it runs without an answer. */
export const LOOKUP_TIMEOUT_MS = 1500
/** The variables that turn the check off when set to any text but the empty one. */
export const OPT_OUT: readonly string[] = ['ORIVON_SDK_NO_UPDATE_CHECK', 'NO_UPDATE_NOTIFIER']
export const REGISTRY = 'https://registry.npmjs.org'
/** The file of the user's cache folder that keeps the answer. */
export const CACHE_NAME = join('orivon-sdk', 'update-check.json')

/** What updates a global install, for each manager; npm's unless the path is in another manager's global folder. */
export const GLOBAL_UPDATE: Readonly<Record<PackageManager, string>> = { npm: 'npm install --global', pnpm: 'pnpm add --global', yarn: 'yarn global add', bun: 'bun add --global' }
/** What updates a project's dependency, for the manager the project shows, and the flag for one its `devDependencies` list. */
export const PROJECT_UPDATE: Readonly<Record<PackageManager, readonly [string, string]>> = { npm: ['npm install', '--save-dev'], pnpm: ['pnpm add', '--save-dev'], yarn: ['yarn add', '--dev'], bun: ['bun add', '--dev'] }
const GLOBAL_HOMES: readonly (readonly [RegExp, PackageManager])[] = [
  [/[\\/]pnpm[\\/]global[\\/]/i, 'pnpm'],
  [/[\\/]\.bun[\\/]install[\\/]global[\\/]/i, 'bun'],
  [/[\\/]yarn[\\/](?:data[\\/])?global[\\/]/i, 'yarn']
]
const NPX_CACHE = /[\\/]_npx[\\/]/
const NODE_MODULES = /[\\/]node_modules[\\/]/

/** A version as the registry gives it, and the only text from the registry that is printed or kept: nothing a terminal could take for a control sequence. */
const PLAIN_VERSION = /^\d{1,9}\.\d{1,9}\.\d{1,9}(?:-[0-9A-Za-z.-]{1,64})?(?:\+[0-9A-Za-z.-]{1,64})?$/
const plain = (value: unknown): value is string => typeof value === 'string' && PLAIN_VERSION.test(value)

/** What the cache file keeps: when the registry was last asked, and the newest version it has given. */
export interface Remembered {
  checkedAt: number
  latest?: string
}

/** Whether a run asks at all: a published package, a person at the terminal, no CI and no variable of `OPT_OUT`. */
export function asks (published: boolean, terminal: boolean, env: NodeJS.ProcessEnv): boolean {
  const ci = env['CI'] ?? ''
  return published && terminal && OPT_OUT.every((name) => (env[name] ?? '') === '') && ['', 'false', '0'].includes(ci)
}

/** The file that keeps the answer, in the user's cache folder on `platform`. */
export function cacheFile (env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform, home: string = homedir()): string {
  const usable = (folder: string | undefined): string | undefined => (folder !== undefined && isAbsolute(folder) ? folder : undefined)
  const base = platform === 'win32'
    ? usable(env['LOCALAPPDATA']) ?? join(home, 'AppData', 'Local')
    : platform === 'darwin' ? join(home, 'Library', 'Caches') : usable(env['XDG_CACHE_HOME']) ?? join(home, '.cache')
  return join(base, CACHE_NAME)
}

function recall (file: string): Remembered | undefined {
  try {
    const kept = JSON.parse(readFileSync(file, 'utf8')) as unknown
    if (!isFields(kept) || typeof kept['checkedAt'] !== 'number') return undefined
    const latest = kept['latest']
    return { checkedAt: kept['checkedAt'], ...(plain(latest) ? { latest } : {}) }
  } catch {
    return undefined
  }
}

function remember (file: string, kept: Remembered): void {
  try {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, `${JSON.stringify(kept)}\n`)
  } catch {
    // A cache that cannot be written only means the next command asks again.
  }
}

/** The `latest` dist-tag of `name` at `registry`, or undefined when the registry gives no plain version within `timeoutMs`. */
export async function latestOnNpm (name: string, registry: string = REGISTRY, timeoutMs: number = LOOKUP_TIMEOUT_MS): Promise<string | undefined> {
  try {
    const response = await fetch(`${registry}/-/package/${name.replaceAll('/', '%2f')}/dist-tags`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) })
    if (!response.ok) {
      await response.body?.cancel()
      return undefined
    }
    const tags = await response.json() as unknown
    const latest = isFields(tags) ? tags['latest'] : undefined
    return plain(latest) ? latest : undefined
  } catch {
    return undefined
  }
}

function packageOf (folder: string): Fields | undefined {
  try {
    const pkg = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as unknown
    return isFields(pkg) ? pkg : undefined
  } catch {
    return undefined
  }
}

function namesIn (folder: string): string[] {
  try {
    return readdirSync(folder)
  } catch {
    return []
  }
}

/**
 * What to run to update the package that holds `modulePath`, as the end of the line: `npx <name>@latest` from npx's cache, the
 * command of another manager's global folder, the project's manager when the folder above `node_modules` holds a `package.json`
 * (with the development flag when its `devDependencies` list `name`), and else npm's global install.
 */
export function updateHow (modulePath: string, name: string = PACKAGE): string {
  const spec = `${name}@latest`
  if (NPX_CACHE.test(modulePath)) return words.updateByNpx(spec)
  const home = GLOBAL_HOMES.find(([pattern]) => pattern.test(modulePath))
  if (home !== undefined) return words.updateByRunning(`${GLOBAL_UPDATE[home[1]]} ${spec}`)
  const at = NODE_MODULES.exec(modulePath)?.index
  const project = at === undefined ? undefined : modulePath.slice(0, at)
  const pkg = project === undefined ? undefined : packageOf(project)
  if (project === undefined || pkg === undefined) return words.updateByRunning(`${GLOBAL_UPDATE.npm} ${spec}`)
  const [add, dev] = PROJECT_UPDATE[packageManagerOf(pkg, namesIn(project))]
  const development = pkg['devDependencies']
  const listed = isFields(development) && Object.hasOwn(development, name)
  return words.updateByRunning(`${add}${listed ? ` ${dev}` : ''} ${spec}`)
}

export interface NoticeInput {
  /** The version running. */
  current: string
  /** The cache file. */
  file: string
  /** The time, in milliseconds since the epoch. */
  now: number
  /** Asks the registry for its latest version. */
  lookup: () => Promise<string | undefined>
  /** What to run to update, asked only when there is a newer version. */
  how: () => string
}

/** The line that says npm holds a newer version than `current`, or undefined. The registry is asked when the file keeps no answer from the last day, and its answer is kept; a failed request keeps the version known before, and waits a day too. */
export async function updateNotice (input: NoticeInput): Promise<string | undefined> {
  let kept = recall(input.file)
  const age = kept === undefined ? -1 : input.now - kept.checkedAt
  if (kept === undefined || age < 0 || age >= CHECK_INTERVAL_MS) {
    const latest = (await input.lookup()) ?? kept?.latest
    kept = { checkedAt: input.now, ...(latest === undefined ? {} : { latest }) }
    remember(input.file, kept)
  }
  const latest = kept.latest
  if (latest === undefined) return undefined
  // compat.ts loads the compatibility table, so it is loaded here and not by every start of the command line.
  const { compareVersions } = await import('./compat.ts')
  return (compareVersions(latest, input.current) ?? 0) > 0 ? words.updateAvailable(latest, input.current, input.how()) : undefined
}

/** What `main` calls before a command for the line to print, or undefined when this run does not ask; `modulePath` is a file of the running package. */
export function updateCheck (env: NodeJS.ProcessEnv, terminal: boolean, modulePath: string): (() => Promise<string | undefined>) | undefined {
  if (!asks(SDK_PUBLISHED, terminal, env)) return undefined
  return () => updateNotice({ current: SDK_VERSION, file: cacheFile(env), now: Date.now(), lookup: () => latestOnNpm(PACKAGE), how: () => updateHow(modulePath) })
}
