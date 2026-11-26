// `orivon-sdk.json` at the root of a project: where the site is, or the command that builds it, where output goes, which
// Orivon it targets and the fields of a listing only its publisher can write. Never throws: what is wrong with it is a
// list of findings.
import { readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { isFields, problem } from './findings.ts'
import type { Fields, Finding } from './findings.ts'
import { visitorAcceptsAddress, visitorAcceptsMount } from './bundle/visitor-core.ts'
import { parseGit } from './git-address.ts'
import { locate } from './json-position.ts'
import { pathProblem } from './site.ts'
import * as words from './words.ts'

export interface Listing {
  title?: string
  description?: string
  git?: string
  reproduce?: string
  license?: string
  changelog?: string
  /** The Swarm address of the bundle (`bzz://` and 64 hex digits), when the publisher keeps one beside the IPFS one. */
  bzz?: string
  /** An address, or a file of the site folder: the Store reads it from the bundle. */
  picture?: string
  screenshots?: string[]
}

/** The command that makes the site, and the folder it writes it to. */
export interface Build {
  command: string
  output: string
}

/** The command that serves the site while it is edited, the loopback address that server answers at, and the port `orivon-sdk dev` serves the prepared site on. */
export interface Dev {
  command: string
  /** Where the project's own dev server answers: the page `orivon-sdk dev` reads the site from. */
  url: string
  /** The port `orivon-sdk dev` itself serves on, at 127.0.0.1, so the address to open in Orivon is http://127.0.0.1:<port>; never the port of `url`. Left out, `DEFAULTS.devPort`. */
  port?: number
}

export const GATES = ['page', 'card', 'off'] as const
export type Gate = (typeof GATES)[number]

/** The visitor page, as the project file spells it out: each member is optional. */
export interface GateSettings {
  mode?: Gate
  /** The `.eth` name, or `ipfs://` or `ipns://` address, the visitor page hands to Orivon when the site is opened on an ordinary domain. */
  address?: string
  /** The path the site is served under on an ordinary host, such as `/repo`. */
  mount?: string
}

/** The visitor page as `build` places it: the mode with its default taken, and the address and mount where the project names them. */
export interface ResolvedGate {
  mode: Gate
  address?: string
  mount?: string
}

/**
 * What the project file says. `build`, `dev`, `manifest` and `gate` are read and checked here and are left as written (a
 * key left out is not filled in; `DEFAULTS` holds what a reader takes then). `build`, `manifest` and `gate` are what
 * `orivon-sdk build` makes the site folder from, and `dev` gives `orivon-sdk dev` its port.
 */
export interface Config {
  sdk: 1
  site: string
  out: string
  orivon?: string
  /** With it, the site folder is `<out>/site` and `site` is not set. */
  build?: Build
  dev?: Dev
  /** The developer's manifest source, a file inside the project; meant for a project with `build`. */
  manifest?: string
  /** What a visitor without Orivon is shown: a page of its own, a card over the site, or nothing; a bare word is the mode. `build` places it from this; a project with no `build` has the tags in its pages, and `off` here only stops `check` asking for them. */
  gate?: Gate | GateSettings
  listing?: Listing
}

const TOP_KEYS = ['sdk', 'site', 'out', 'orivon', 'build', 'dev', 'manifest', 'gate', 'listing']
const BUILD_KEYS = ['command', 'output']
const DEV_KEYS = ['command', 'url', 'port']
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]']
export const PORT_RANGE = { min: 1024, max: 65535 } as const
const LISTING_TEXT_KEYS = ['title', 'description', 'git', 'reproduce', 'license', 'changelog', 'bzz', 'picture'] as const
const LISTING_KEYS = [...LISTING_TEXT_KEYS, 'screenshots']

export const DEFAULTS = { site: 'site', out: 'out', manifest: 'orivon.json', gate: 'page', devPort: 4780 } as const

/** The folder inside `out` that holds the site when a `build` makes it. */
const BUILT_SITE = 'site'

/** The sentence `refuse` makes of why `value` is no path inside the project, or undefined when it is one. */
function insideProblem (key: string, value: unknown, refuse: (key: string, got: unknown, why: string) => string): string | undefined {
  if (typeof value !== 'string' || value === '') return refuse(key, value, 'not empty text')
  const why = pathProblem(value)
  if (why === 'not-relative') return refuse(key, value, 'not an absolute path')
  if (why !== undefined) return refuse(key, value, 'with no ".." or empty part')
  return undefined
}

const folderProblem = (key: string, value: unknown): string | undefined => insideProblem(key, value, words.configFolder)

/** Whether every folder of `inner` is, by name and whatever the case (as a disk that folds case would), the folder of `outer` at the same depth: `inner` is `outer` or lies inside it. */
const lieIn = (inner: string, outer: string): boolean => {
  const own = inner.toLowerCase().split('/')
  return outer.toLowerCase().split('/').every((segment, index) => own[index] === segment)
}

/** Why `output` cannot be where a build writes, as a sentence: it lies in a `node_modules`, or is `out` or inside it, or `out` is inside it, which would copy the copy into itself. */
export function outputProblem (output: string, out: string | undefined): string | undefined {
  if (output.toLowerCase().split('/').includes('node_modules')) return words.configOutputNodeModules(output)
  if (out === undefined) return undefined
  if (lieIn(output, out)) return words.configOutputInOut(output, out)
  return lieIn(out, output) ? words.configOutInOutput(out, output) : undefined
}

/** The object at `key` with only the keys `known`, or undefined after a finding for each way it is not one. */
function readBlock (raw: unknown, key: string, known: readonly string[], file: string, findings: Finding[]): Fields | undefined {
  if (!isFields(raw)) {
    findings.push(problem(file, words.configObject(key, raw)))
    return undefined
  }
  for (const one of Object.keys(raw)) if (!known.includes(one)) findings.push(problem(file, words.configExtraKey(key, one)))
  return raw
}

/** The non-empty text at `path` of `block`, or undefined after a finding that says it is missing or not text. */
function requiredText (block: Fields, key: string, path: string, file: string, findings: Finding[]): string | undefined {
  const value = block[key]
  if (value === undefined) findings.push(problem(file, words.required(path)))
  else if (typeof value !== 'string' || value === '') findings.push(problem(file, words.configText(path, value)))
  else return value
  return undefined
}

function readBuild (raw: unknown, out: string | undefined, file: string, findings: Finding[]): Build | undefined {
  const block = readBlock(raw, 'build', BUILD_KEYS, file, findings)
  if (block === undefined) return undefined
  const command = requiredText(block, 'command', 'build.command', file, findings)
  const output = block['output']
  let folder: string | undefined
  if (output === undefined) findings.push(problem(file, words.required('build.output')))
  else {
    const why = folderProblem('build.output', output) ?? outputProblem(output as string, out)
    if (why === undefined) folder = output as string
    else findings.push(problem(file, why))
  }
  return command === undefined || folder === undefined ? undefined : { command, output: folder }
}

/** Whether `value` is an `http://` address whose host is this computer's own, with no user name or password. */
function isLoopbackUrl (value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    const address = new URL(value)
    return address.protocol === 'http:' && LOOPBACK_HOSTS.includes(address.hostname) && address.username === '' && address.password === ''
  } catch {
    return false
  }
}

/** The port in an http address, or undefined when it names none (the scheme's own port is none) or is no address. */
export function portOf (url: string): number | undefined {
  try {
    const port = new URL(url).port
    return port === '' ? undefined : Number(port)
  } catch {
    return undefined
  }
}

function readDev (raw: unknown, file: string, findings: Finding[]): Dev | undefined {
  const block = readBlock(raw, 'dev', DEV_KEYS, file, findings)
  if (block === undefined) return undefined
  const command = requiredText(block, 'command', 'dev.command', file, findings)
  const url = block['url']
  if (url === undefined) findings.push(problem(file, words.required('dev.url')))
  else if (!isLoopbackUrl(url)) findings.push(problem(file, words.configDevUrl(url)))
  const port = block['port']
  const portOk = port === undefined || (typeof port === 'number' && Number.isInteger(port) && port >= PORT_RANGE.min && port <= PORT_RANGE.max)
  if (!portOk) findings.push(problem(file, words.configDevPort(port)))
  const serves = port === undefined ? DEFAULTS.devPort : port
  const clash = portOk && isLoopbackUrl(url) && portOf(url) === serves
  if (clash) findings.push(problem(file, words.configDevPortClash(serves as number)))
  return command === undefined || !isLoopbackUrl(url) || !portOk || clash ? undefined : { command, url, ...(port === undefined ? {} : { port: port as number }) }
}

const GATE_KEYS = ['mode', 'address', 'mount']

/** The `gate` key: a mode as a bare word, or an object with a mode, an address and a mount, the last two held to what the visitor page itself accepts. */
function readGate (raw: unknown, file: string, findings: Finding[]): Gate | GateSettings | undefined {
  if (typeof raw === 'string' || !isFields(raw)) {
    if (!GATES.includes(raw as Gate)) findings.push(problem(file, words.mustBeOneOf('gate', GATES, raw)))
    return GATES.includes(raw as Gate) ? raw as Gate : undefined
  }
  for (const key of Object.keys(raw)) if (!GATE_KEYS.includes(key)) findings.push(problem(file, words.configExtraKey('gate', key)))
  const settings: GateSettings = {}
  const mode = raw['mode']
  if (mode !== undefined) {
    if (GATES.includes(mode as Gate)) settings.mode = mode as Gate
    else findings.push(problem(file, words.mustBeOneOf('gate.mode', GATES, mode)))
  }
  for (const [key, accepts, sentence] of [['address', visitorAcceptsAddress, words.configGateAddress], ['mount', visitorAcceptsMount, words.configGateMount]] as const) {
    const value = raw[key]
    if (value === undefined) continue
    if (typeof value !== 'string' || value === '') {
      findings.push(problem(file, words.configText(`gate.${key}`, value)))
      continue
    }
    const verdict = asked(accepts, value, file, findings)
    if (verdict === true) settings[key] = value
    else if (verdict === false) findings.push(problem(file, sentence(value)))
  }
  return settings
}

/** Whether the visitor page takes `value`; undefined, after a finding that says why, when its script cannot be asked, which no project file can cause. */
function asked (accepts: (value: string) => boolean, value: string, file: string, findings: Finding[]): boolean | undefined {
  try {
    return accepts(value)
  } catch (error) {
    findings.push(problem(file, words.configGateUnchecked((error as Error).message)))
    return undefined
  }
}

function readListing (raw: unknown, file: string, findings: Finding[]): Listing | undefined {
  if (!isFields(raw)) {
    findings.push(problem(file, words.configListing(raw)))
    return undefined
  }
  const listing: Listing = {}
  for (const key of Object.keys(raw)) {
    if (!LISTING_KEYS.includes(key)) findings.push(problem(file, words.configExtraKey('listing', key)))
  }
  for (const key of LISTING_TEXT_KEYS) {
    const value = raw[key]
    if (value === undefined) continue
    if (typeof value !== 'string' || value === '') findings.push(problem(file, words.configText(`listing.${key}`, value)))
    else if (key === 'git' && parseGit(value) === undefined) findings.push(problem(file, words.configGit(value)))
    else listing[key] = value
  }
  const screenshots = raw['screenshots']
  if (screenshots !== undefined) {
    if (Array.isArray(screenshots) && screenshots.every((item) => typeof item === 'string' && item !== '')) listing.screenshots = screenshots as string[]
    else findings.push(problem(file, words.configScreenshots(screenshots)))
  }
  return listing
}

/** The configuration `text` holds, with the defaults filled in, or the findings that say what is wrong with it, named after `file`. */
export function parseConfig (text: string, file: string = words.CONFIG_FILE): { config?: Config, findings: Finding[] } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error) {
    const at = locate(text, error)
    return { findings: [problem(file, words.configSyntax(at.line, at.column, at.reason))] }
  }
  if (!isFields(raw)) return { findings: [problem(file, words.configNotObject(raw))] }
  const findings: Finding[] = []
  for (const key of Object.keys(raw)) if (!TOP_KEYS.includes(key)) findings.push(problem(file, words.configExtraKey('', key)))
  if (raw['sdk'] !== 1) findings.push(problem(file, words.configSdk(raw['sdk'])))
  const folders: Fields = {}
  for (const key of ['site', 'out'] as const) {
    const value = raw[key] ?? DEFAULTS[key]
    const why = folderProblem(key, value)
    if (why === undefined) folders[key] = value
    else findings.push(problem(file, why))
  }
  const orivon = raw['orivon']
  if (orivon !== undefined && (typeof orivon !== 'string' || orivon === '')) findings.push(problem(file, words.configText('orivon', orivon)))
  const out = folders['out'] as string | undefined
  const build = raw['build'] === undefined ? undefined : readBuild(raw['build'], out, file, findings)
  if (raw['build'] !== undefined && raw['site'] !== undefined) findings.push(problem(file, words.configSiteWithBuild(out ?? DEFAULTS.out)))
  const dev = raw['dev'] === undefined ? undefined : readDev(raw['dev'], file, findings)
  const manifest = raw['manifest']
  if (manifest !== undefined) {
    const why = insideProblem('manifest', manifest, words.configFilePath)
    if (why !== undefined) findings.push(problem(file, why))
  }
  const gate = raw['gate'] === undefined ? undefined : readGate(raw['gate'], file, findings)
  const listing = raw['listing'] === undefined ? undefined : readListing(raw['listing'], file, findings)
  if (findings.length > 0) return { findings }
  return {
    config: {
      sdk: 1,
      site: folders['site'] as string,
      out: folders['out'] as string,
      ...(typeof orivon === 'string' ? { orivon } : {}),
      ...(build === undefined ? {} : { build }),
      ...(dev === undefined ? {} : { dev }),
      ...(typeof manifest === 'string' ? { manifest } : {}),
      ...(gate === undefined ? {} : { gate }),
      ...(listing === undefined ? {} : { listing })
    },
    findings
  }
}

/** The site folder as a developer types it from the project, which every sentence that names the folder says: the one `site` names, or, with a `build`, `<out>/site`. */
export function siteNameOf (config: Config): string {
  return config.build === undefined ? config.site : `${config.out}/${BUILT_SITE}`
}

/** The folder the site is in: the one `site` names, or, with a `build`, the `site` folder inside `out` that the built output is copied to. */
export function siteDirOf (root: string, config: Config): string {
  return join(root, siteNameOf(config))
}

/** The visitor page `build` places for this project: the mode (`page` when none is written) and the address and mount it names. */
export function gateOf (config: Config): ResolvedGate {
  const { gate } = config
  const given: GateSettings = typeof gate === 'string' ? { mode: gate } : gate ?? {}
  return { mode: given.mode ?? DEFAULTS.gate, ...(given.address === undefined ? {} : { address: given.address }), ...(given.mount === undefined ? {} : { mount: given.mount }) }
}

/** The port `orivon-sdk dev` serves the prepared site on, at 127.0.0.1: the `dev.port` the file names, else `DEFAULTS.devPort`. */
export function devPortOf (config: Config): number {
  return config.dev?.port ?? DEFAULTS.devPort
}

export interface LoadedConfig {
  /** The folder the file is in: `site` and `out` are inside it. */
  root: string
  /** How the file is named in a finding. */
  file: string
  config?: Config
  findings: Finding[]
}

/** The file `--config` names: `path` itself, or the `orivon-sdk.json` inside it when `path` is a folder; `orivon-sdk.json` in `cwd` when there is none. */
export function configFile (cwd: string, path?: string): { full: string, display: string } {
  const given = path ?? words.CONFIG_FILE
  const full = resolve(cwd, given)
  try {
    if (statSync(full).isDirectory()) return { full: join(full, words.CONFIG_FILE), display: join(given, words.CONFIG_FILE) }
  } catch {
    // Nothing there: reading it says so.
  }
  return { full, display: given }
}

/** The project file at `path` (`orivon-sdk.json` in `cwd` when there is none given), or the one inside the folder `path` names. */
export function loadConfig (cwd: string, path?: string): LoadedConfig {
  const { full, display: file } = configFile(cwd, path)
  const root = dirname(full)
  let text: string
  try {
    text = readFileSync(full, 'utf8')
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
    return { root, file, findings: [problem(file, missing ? words.configMissing() : words.configUnreadable((error as Error).message))] }
  }
  return { root, file, ...parseConfig(text, file) }
}
