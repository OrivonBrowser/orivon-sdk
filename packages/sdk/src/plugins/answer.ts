// What a plugin's `setup` and `build` answer, held to the shape the types say: a wrong value is a problem that names the
// package, and nothing of it is taken.
import { builtinModules } from 'node:module'
import { isAbsolute, posix, resolve } from 'node:path'
import { isFields, problem, warning, hint } from '../findings.ts'
import type { Fields, Finding } from '../findings.ts'
import * as words from '../words.ts'
import type { EarlyProgram, PluginBuild, PluginSetup, ProgramFile, Replacement } from './types.ts'

const LEVELS = { problem, warning, hint } as const

/** Thrown for a value that is refused, with the sentence that says why. */
class Wrong extends Error {}

const wrong = (what: string, got: unknown, wanted: string): never => { throw new Wrong(words.pluginShape(what, got, wanted)) }
const fields = (value: unknown, what: string): Fields => (isFields(value) ? value : wrong(what, value, 'an object'))
const text = (value: unknown, what: string): string => (typeof value === 'string' && value !== '' ? value : wrong(what, value, 'a string that is not empty'))
const list = <T>(value: unknown, what: string, one: (item: unknown, at: string) => T): T[] =>
  Array.isArray(value) ? value.map((item, index) => one(item, `${what}[${String(index)}]`)) : wrong(what, value, 'a list')
const strings = (value: unknown, what: string): string[] => list(value, what, text)
const anyString = (value: unknown, what: string): string => (typeof value === 'string' ? value : wrong(what, value, 'a string'))
const stringMap = (value: unknown, what: string): Record<string, string> =>
  Object.fromEntries(Object.entries(fields(value, what)).map(([key, one]) => [key, anyString(one, `${what}.${key}`)]))

/** Adds to `unknown` the path of each member of `value` that is none of `known`: it is taken as not written. */
function members (value: Fields, at: string, known: readonly string[], unknown: string[]): void {
  for (const key of Object.keys(value)) if (!known.includes(key)) unknown.push(at === '' ? key : `${at}.${key}`)
}

/** A path of the project from its folder: relative, inside it, written with `/`. */
const inside = (value: unknown, what: string): string => {
  const path = text(value, what)
  if (path.includes('\\')) return wrong(what, path, 'a path written with "/", never a backslash')
  return !isAbsolute(path) && !posix.normalize(path).startsWith('..') ? posix.normalize(path) : wrong(what, path, 'a path below the project\'s folder')
}

const absolute = (value: unknown, what: string): string => (typeof value === 'string' && isAbsolute(value) ? resolve(value) : wrong(what, value, 'the absolute path of a file'))

/** The name of an npm package, which may hold a path inside it: what the shim's plugin takes as a replaced import. */
const PACKAGE_NAME = /^(?:@[^./\\:]+[^/\\:]*\/)?[^./\\@:][^\\:]*$/
/** Names the shim answers itself beside the Node built-ins and the ones its table lists. */
const SHIM_OWN = ['better-sqlite3', '@electron/remote/main', '@sqlite.org/sqlite-wasm']

const answeredByShim = (name: string, shimNames: readonly string[]): boolean =>
  name.startsWith('node:') || builtinModules.includes(name) || shimNames.includes(name) || SHIM_OWN.includes(name) || name.startsWith('orivon-node-shim/')

function replaced (name: string, value: unknown, shimNames: readonly string[], unknown: string[]): string | Replacement {
  if (answeredByShim(name, shimNames)) throw new Wrong(words.pluginReplaces(name, words.pluginShimName(name)))
  if (!PACKAGE_NAME.test(name)) throw new Wrong(words.pluginReplaces(name, words.pluginNoPackageName(name)))
  const what = `imports.${name}`
  if (typeof value === 'string') return absolute(value, what)
  const row = fields(value, what)
  members(row, what, ['file', 'since'], unknown)
  const since = row['since']
  if (since !== undefined && !(typeof since === 'number' && Number.isInteger(since) && since >= 0)) wrong(`${what}.since`, since, 'a major version, a whole number')
  return { file: absolute(row['file'], `${what}.file`), ...(since === undefined ? {} : { since: since as number }) }
}

/** The module that stands in front of `name`, which is a Node module written without `node:`. */
function wrapped (name: string, value: unknown): string {
  if (!builtinModules.includes(name)) throw new Wrong(words.pluginWraps(name))
  return absolute(value, `wraps.${name}`)
}

export function findingsOf (value: unknown, what: string, unknown: string[] = []): Finding[] {
  return list(value, what, (item, at) => {
    const one = fields(item, at)
    members(one, at, ['level', 'file', 'what'], unknown)
    const level = one['level']
    if (level !== 'problem' && level !== 'warning' && level !== 'hint') return wrong(`${at}.level`, level, '"problem", "warning" or "hint"')
    return LEVELS[level](text(one['file'], `${at}.file`), text(one['what'], `${at}.what`))
  })
}

function manifestPart (value: unknown, unknown: string[]): NonNullable<PluginSetup['manifest']> {
  const part = fields(value, 'manifest')
  members(part, 'manifest', ['crossOriginIsolated', 'capabilities'], unknown)
  const isolated = part['crossOriginIsolated']
  if (isolated !== undefined && isolated !== true) wrong('manifest.crossOriginIsolated', isolated, 'true, or nothing')
  return {
    ...(isolated === true ? { crossOriginIsolated: true as const } : {}),
    ...(part['capabilities'] === undefined ? {} : { capabilities: fields(part['capabilities'], 'manifest.capabilities') })
  }
}

/** The answer of `setup`, or why it is none. `shimNames` are the imports the shim has modules for, `unknown` the members it holds that are no part of the interface. */
export function setupOf (value: unknown, shimNames: readonly string[] = []): { setup?: PluginSetup, why?: string, unknown: string[] } {
  const unknown: string[] = []
  try {
    const answer = fields(value, 'setup')
    members(answer, '', ['imports', 'wraps', 'deferAddons', 'servers', 'terminals', 'manifest', 'sources', 'findings', 'build'], unknown)
    const build = answer['build']
    if (build !== undefined && typeof build !== 'function') wrong('build', build, 'a function')
    const setup: PluginSetup = {
      ...(answer['imports'] === undefined ? {} : { imports: Object.fromEntries(Object.entries(fields(answer['imports'], 'imports')).map(([name, row]) => [name, replaced(name, row, shimNames, unknown)])) }),
      ...(answer['wraps'] === undefined ? {} : { wraps: Object.fromEntries(Object.entries(fields(answer['wraps'], 'wraps')).map(([name, file]) => [name, wrapped(name, file)])) }),
      ...(answer['deferAddons'] === undefined ? {} : { deferAddons: strings(answer['deferAddons'], 'deferAddons') }),
      ...(answer['servers'] === undefined ? {} : { servers: Object.fromEntries(Object.entries(fields(answer['servers'], 'servers')).map(([name, file]) => [name, absolute(file, `servers.${name}`)])) }),
      ...(answer['terminals'] === undefined ? {} : { terminals: Object.fromEntries(Object.entries(fields(answer['terminals'], 'terminals')).map(([name, file]) => [name, absolute(file, `terminals.${name}`)])) }),
      ...(answer['manifest'] === undefined ? {} : { manifest: manifestPart(answer['manifest'], unknown) }),
      ...(answer['sources'] === undefined ? {} : { sources: list(answer['sources'], 'sources', inside) }),
      ...(answer['findings'] === undefined ? {} : { findings: findingsOf(answer['findings'], 'findings', unknown) }),
      ...(build === undefined ? {} : { build: (build as () => Promise<PluginBuild>).bind(answer) })
    }
    return { setup, unknown }
  } catch (error) {
    if (error instanceof Wrong) return { why: error.message, unknown }
    throw error
  }
}

/** A part of a file name that some system cannot hold: a character or an ending Windows refuses, or one of its device names. */
const unheld = (part: string): boolean => /[<>:"|?*\u0000-\u001f]/.test(part) || /[. ]$/.test(part) || /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part)

/** A file below the plugin's own folder: relative, with no empty, `.` or `..` part and no backslash. */
export const isBelowFolder = (path: string): boolean => path !== '' && !path.includes('\\') && !path.split('/').some((part) => part === '' || part === '.' || part === '..')

/** Why `path` cannot name a file of a plugin's folder, or undefined. */
function refusedPath (path: string): string | undefined {
  if (path.includes('\\')) return words.pluginPathBackslash(path)
  if (!isBelowFolder(path)) return words.pluginPathLeaves(path)
  return path.split('/').some(unheld) ? words.pluginPathUnheld(path) : undefined
}

const SHA256 = /^[0-9a-f]{64}$/

function programFile (value: unknown, what: string, unknown: string[]): ProgramFile {
  const file = fields(value, what)
  members(file, what, ['path', 'url', 'sha256'], unknown)
  return { path: text(file['path'], `${what}.path`), url: text(file['url'], `${what}.url`), sha256: hashOf(file['sha256'], `${what}.sha256`) }
}

const hashOf = (value: unknown, what: string): string => (typeof value === 'string' && SHA256.test(value) ? value : wrong(what, value, '64 hex digits in lower case'))

function earlyProgram (value: unknown, unknown: string[]): EarlyProgram {
  const early = fields(value, 'early')
  members(early, 'early', ['command', 'argv0', 'args', 'env', 'cwd', 'pipes', 'sha256', 'files'], unknown)
  return {
    command: text(early['command'], 'early.command'),
    argv0: text(early['argv0'], 'early.argv0'),
    args: list(early['args'], 'early.args', anyString),
    env: stringMap(early['env'], 'early.env'),
    cwd: text(early['cwd'], 'early.cwd'),
    pipes: list(early['pipes'], 'early.pipes', (item, at) => (typeof item === 'number' && Number.isInteger(item) && item > 2 ? item : wrong(at, item, 'a whole number above 2'))),
    sha256: hashOf(early['sha256'], 'early.sha256'),
    files: list(early['files'], 'early.files', (item, at) => programFile(item, at, unknown))
  }
}

export interface BuildAnswer {
  /** By path below the plugin's folder: bytes, or the absolute path of a file. */
  files: Record<string, string | Uint8Array>
  early?: EarlyProgram
  findings: Finding[]
}

/** The answer of `build`, or why it is none. A file path that leaves the plugin's folder, or that a system cannot hold, is such a reason. */
export function buildOf (value: unknown): { answer?: BuildAnswer, why?: string, unknown: string[] } {
  const unknown: string[] = []
  try {
    const made = fields(value, 'build')
    members(made, '', ['files', 'early', 'findings'], unknown)
    const files: BuildAnswer['files'] = {}
    for (const [path, content] of Object.entries(made['files'] === undefined ? {} : fields(made['files'], 'files'))) {
      const refused = refusedPath(path)
      if (refused !== undefined) throw new Wrong(refused)
      files[path] = content instanceof Uint8Array ? content : absolute(content, `files.${path}`)
    }
    return {
      answer: {
        files,
        ...(made['early'] === undefined ? {} : { early: earlyProgram(made['early'], unknown) }),
        findings: made['findings'] === undefined ? [] : findingsOf(made['findings'], 'findings', unknown)
      },
      unknown
    }
  } catch (error) {
    if (error instanceof Wrong) return { why: error.message, unknown }
    throw error
  }
}
