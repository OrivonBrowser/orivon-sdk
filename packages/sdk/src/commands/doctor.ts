// `orivon-sdk doctor`: what this computer and this project folder have and lack, one row each.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { accessSync, constants, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { delimiter, dirname, join, resolve } from 'node:path'
import type { CommandSpec, Parsed } from '../args.ts'
import { VISITOR_FILES, VISITOR_FOLDER, visitorBytes } from '../bundle/visitor.ts'
import { compareVersions, labelOf, loadCompat } from '../compat.ts'
import type { CompatEntry } from '../compat.ts'
import type { Io } from '../main.ts'
import { projectAt, siteOf } from '../project.ts'
import { RUNTIME_COPY, SITE_RUNTIME_COPY, SITE_RUNTIME_FILE } from '../scaffold.ts'
import * as words from '../words.ts'

export const spec: CommandSpec = { values: ['config'], switches: [] }

export interface Check {
  level: 'ok' | 'warn' | 'fail'
  what: string
  detail: string
}

/** A runtime a project may vendor: where it sits inside the site folder, and the SDK's own copy of it. */
export interface VendoredRuntime {
  file: string
  copy: string
}

export interface DoctorInput {
  cwd: string
  env: NodeJS.ProcessEnv
  entries: readonly CompatEntry[]
  /** `--config`, when given. */
  configPath?: string
  /** The runtimes a project may vendor, each compared with the SDK's own copy; the page runtime of an integration and the one of a site by default. */
  runtimes?: readonly VendoredRuntime[]
}

const MIN_NODE = /^>=\s*(\d+)\.(\d+)\.(\d+)$/
const STRIP_ONLY = 'const answer: number = 42\nconsole.log(answer)\n'

const ok = (what: string, detail: string): Check => ({ level: 'ok', what, detail })
const warn = (what: string, detail: string): Check => ({ level: 'warn', what, detail })
const fail = (what: string, detail: string): Check => ({ level: 'fail', what, detail })

function engineMinimum (): [number, number, number] | undefined {
  try {
    const own = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { engines?: { node?: string } }
    const found = MIN_NODE.exec(own.engines?.node ?? '')
    return found === null ? undefined : [Number(found[1]), Number(found[2]), Number(found[3])]
  } catch {
    return undefined
  }
}

function nodeVersionCheck (): Check {
  const minimum = engineMinimum()
  const have = /^v(\d+)\.(\d+)\.(\d+)/.exec(process.version)?.slice(1).map(Number) ?? []
  const older = minimum !== undefined && have.length === 3 && (have[0] ?? 0) * 1e6 + (have[1] ?? 0) * 1e3 + (have[2] ?? 0) < minimum[0] * 1e6 + minimum[1] * 1e3 + minimum[2]
  return older ? fail(words.doctorNode, words.doctorNodeOld(process.version, (minimum ?? []).join('.'))) : ok(words.doctorNode, process.version)
}

/** The row that runs a `.ts` file with this Node, as the SDK runs from source: by stripping its types, with no flag. */
function nodeTypeCheck (env: NodeJS.ProcessEnv): Check {
  const folder = mkdtempSync(join(tmpdir(), 'orivon-sdk-doctor-'))
  try {
    const file = join(folder, 'probe.ts')
    writeFileSync(file, STRIP_ONLY)
    const run = spawnSync(process.execPath, [file], { env, encoding: 'utf8' })
    if (run.status === 0 && run.stdout.trim().length > 0) return ok(words.doctorNodeTypes, words.doctorNodeTypesOk)
    const why = (run.error?.message ?? run.stderr.split('\n').find((line) => /Error/.test(line)) ?? `exit ${String(run.status)}`).trim()
    return fail(words.doctorNodeTypes, words.doctorNodeTypesFail(why))
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

/** The path of the program `name` on the PATH of `env`, or undefined. */
export function findOnPath (name: string, env: NodeJS.ProcessEnv): string | undefined {
  const extensions = process.platform === 'win32' ? (env['PATHEXT'] ?? '.EXE;.CMD;.BAT').split(';') : ['']
  for (const folder of (env['PATH'] ?? '').split(delimiter)) {
    for (const extension of extensions) {
      const candidate = join(folder, `${name}${extension}`)
      try {
        accessSync(candidate, constants.X_OK)
        if (statSync(candidate).isFile()) return candidate
      } catch {
        continue
      }
    }
  }
  return undefined
}

function versionOf (command: string, args: string[], env: NodeJS.ProcessEnv): string | undefined {
  const run = spawnSync(command, args, { env, encoding: 'utf8' })
  return run.error !== undefined || run.status !== 0 ? undefined : run.stdout.trim().split('\n')[0]
}

interface FoundOrivon {
  source: 'ORIVON_APP' | 'PATH' | 'ORIVON_MVP_ROOT'
  path: string
}

/** The Orivon this computer would use, in the order `dev` and a person look: `ORIVON_APP`, a program on the PATH, then a source checkout. */
function locateOrivon (env: NodeJS.ProcessEnv): FoundOrivon | undefined {
  const app = env['ORIVON_APP']
  const root = env['ORIVON_MVP_ROOT']
  const onPath = findOnPath('orivon', env)
  if (app !== undefined && app !== '' && existsSync(app)) return { source: 'ORIVON_APP', path: app }
  if (onPath !== undefined) return { source: 'PATH', path: onPath }
  if (root !== undefined && root !== '' && existsSync(root)) return { source: 'ORIVON_MVP_ROOT', path: root }
  return undefined
}

const versionIn = (file: string): string | undefined => {
  try {
    const version = (JSON.parse(readFileSync(file, 'utf8')) as { version?: unknown }).version
    return typeof version === 'string' && version !== '' ? version : undefined
  } catch {
    return undefined
  }
}

/** `path` with its links followed, so a program linked onto the PATH is looked for beside the program itself. */
const resolved = (path: string): string => {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

const isFolder = (path: string): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/** What can be read of an Orivon: a source checkout's `package.json` version and whether `src/main/unpacked/` is there, or an app's `resources/app/package.json` beside its program. */
function readOrivon (found: FoundOrivon): { version: string | undefined, hasUnpacked: boolean | undefined, looked: string } {
  if (found.source === 'ORIVON_MVP_ROOT') return { version: versionIn(join(found.path, 'package.json')), hasUnpacked: isFolder(join(found.path, 'src', 'main', 'unpacked')), looked: 'package.json' }
  const real = resolved(found.path)
  const beside = isFolder(real) ? real : dirname(real)
  return { version: versionIn(join(beside, 'resources', 'app', 'package.json')), hasUnpacked: undefined, looked: 'resources/app/package.json' }
}

/** The row for the Orivon found, compared with the newest one this SDK is synced to: `warn` when it is older or its version cannot be read. */
function orivonCheck (env: NodeJS.ProcessEnv, newest: CompatEntry | undefined): Check {
  const found = locateOrivon(env)
  if (found === undefined) return warn(words.doctorOrivon, words.doctorOrivonMissing)
  const at = words.doctorOrivonAt(found.source, found.path)
  if (newest === undefined) return ok(words.doctorOrivon, at)
  const seen = readOrivon(found)
  const synced = labelOf(newest)
  if (seen.version === undefined) return warn(words.doctorOrivon, words.doctorOrivonUnreadable(at, seen.looked, synced))
  if (newest.orivonVersion === null) {
    return newest.developerMode === true && seen.hasUnpacked === false
      ? warn(words.doctorOrivon, words.doctorOrivonNoUnpackedFolder(at, seen.version, synced))
      : ok(words.doctorOrivon, words.doctorOrivonNotCompared(at, seen.version, synced))
  }
  const order = compareVersions(seen.version, newest.orivonVersion)
  if (order === undefined) return warn(words.doctorOrivon, words.doctorOrivonNoOrder(at, seen.version, synced))
  return order < 0 ? warn(words.doctorOrivon, words.doctorOrivonOlder(at, seen.version, synced)) : ok(words.doctorOrivon, words.doctorOrivonVersion(at, seen.version))
}

function syncedCheck (entries: readonly CompatEntry[]): Check {
  const newest = entries.at(-1)
  return newest === undefined ? fail(words.doctorSynced, words.doctorSyncedNone) : ok(words.doctorSynced, words.doctorSyncedAt(newest.commit, newest.orivonVersion))
}

/** Whether the newest synced Orivon loads a folder: if it does not, `dev` prints the from-source steps in place of the screens. */
function unpackedCheck (entries: readonly CompatEntry[]): Check[] {
  const newest = entries.at(-1)
  if (newest === undefined) return []
  return [newest.developerMode === true ? ok(words.doctorUnpacked, words.doctorUnpackedOn) : warn(words.doctorUnpacked, words.doctorUnpackedOff)]
}

const sha256 = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex')

/** The two runtimes a template vendors, each held to the file its package holds: the integration's page runtime, and the one a Web3site's page imports. */
const vendoredRuntimes = (): readonly VendoredRuntime[] => [
  { file: 'vendor/orivon-integration.js', copy: fileURLToPath(RUNTIME_COPY) },
  { file: `vendor/${SITE_RUNTIME_FILE}`, copy: fileURLToPath(SITE_RUNTIME_COPY) }
]

/** A row for each runtime the project vendors that the SDK has a copy of: ok when it is that copy, a warning when it differs. A project that vendors none has no row. */
function runtimeChecks (siteDir: string, siteName: string, runtimes: readonly VendoredRuntime[]): Check[] {
  return runtimes.flatMap(({ file, copy }): Check[] => {
    const vendored = join(siteDir, file)
    if (!existsSync(copy) || !existsSync(vendored)) return []
    const shown = `${siteName}/${file}`
    return [sha256(vendored) === sha256(copy) ? ok(words.doctorRuntime, words.doctorRuntimeSame(shown)) : warn(words.doctorRuntime, words.doctorRuntimeDiffers(shown))]
  })
}

/** The row for the site folder's `orivon-gate/`, when it has one: ok when its seven files are the package's own, else the files that differ or are missing and how to make them right. */
function visitorChecks (siteDir: string, siteName: string, built: boolean): Check[] {
  const folder = join(siteDir, VISITOR_FOLDER)
  if (!existsSync(folder)) return []
  const shown = `${siteName}/${VISITOR_FOLDER}`
  const own = (name: string): 'same' | 'differs' | 'missing' => {
    const file = join(folder, name)
    return !existsSync(file) ? 'missing' : readFileSync(file).equals(visitorBytes(name)) ? 'same' : 'differs'
  }
  const differ = VISITOR_FILES.filter((name) => own(name) === 'differs')
  const missing = VISITOR_FILES.filter((name) => own(name) === 'missing')
  return [differ.length + missing.length === 0 ? ok(words.doctorVisitor, words.doctorVisitorSame(shown)) : warn(words.doctorVisitor, words.doctorVisitorDiffers(shown, differ, missing, built))]
}

/** The `orivon.json` that `--config` names, or the one in the folder, as a path on disk and as the finding names it. */
function projectFile (cwd: string, path: string | undefined): { full: string, shown: string } {
  const given = path ?? words.PROJECT_FILE
  const full = resolve(cwd, given)
  try {
    if (statSync(full).isDirectory()) return { full: join(full, words.PROJECT_FILE), shown: join(given, words.PROJECT_FILE) }
  } catch {
    // Nothing there: the row says there is no project file.
  }
  return { full, shown: given }
}

function projectChecks (input: DoctorInput): Check[] {
  const { full, shown } = projectFile(input.cwd, input.configPath)
  if (!existsSync(full)) return [ok(words.doctorProject, words.doctorNoProject(shown))]
  const loaded = projectAt(input.cwd, input.configPath)
  const located = loaded.project === undefined ? undefined : siteOf(loaded.project, loaded.shown)
  if (loaded.project === undefined || located?.site === undefined) return [fail(words.doctorProject, (located?.findings ?? loaded.findings).map((finding) => finding.what).join('; '))]
  const { project } = loaded
  const { site } = located
  const checks = [ok(words.doctorProject, words.doctorProjectAt(project.dir))]
  checks.push(...runtimeChecks(site.dir, site.name, input.runtimes ?? vendoredRuntimes()))
  checks.push(...visitorChecks(site.dir, site.name, site.maker !== undefined))
  const state = project.stateDir
  try {
    accessSync(existsSync(state) ? state : dirname(state), constants.W_OK)
    checks.push(ok(words.doctorOut, words.doctorOutOk(state)))
  } catch (error) {
    checks.push(fail(words.doctorOut, words.doctorOutFail(state, (error as Error).message)))
  }
  return checks
}

/** Every row of `doctor`, in the order they print. */
export function doctorChecks (input: DoctorInput): Check[] {
  const git = versionOf('git', ['--version'], input.env)
  const kubo = versionOf('ipfs', ['version'], input.env)
  return [
    nodeVersionCheck(),
    nodeTypeCheck(input.env),
    git === undefined ? warn(words.doctorGit, words.doctorGitMissing) : ok(words.doctorGit, git),
    kubo === undefined ? warn(words.doctorKubo, words.doctorKuboMissing) : ok(words.doctorKubo, kubo),
    orivonCheck(input.env, input.entries.at(-1)),
    syncedCheck(input.entries),
    ...unpackedCheck(input.entries),
    ...projectChecks(input)
  ]
}

export async function run (parsed: Parsed, io: Io): Promise<number> {
  const configPath = parsed.values['config']
  const checks = doctorChecks({ cwd: io.cwd, env: io.env, entries: loadCompat(), ...(configPath === undefined ? {} : { configPath }) })
  for (const check of checks) io.out(words.checkLine(check))
  const count = (level: Check['level']): number => checks.filter((check) => check.level === level).length
  io.out(words.doctorSummary(checks.length, count('warn'), count('fail')))
  return count('fail') > 0 ? 1 : 0
}
