// The keys of `orivon.json` that steer the SDK, as opposed to the manifest keys beside them: which keys there are, their
// defaults, and the reading of each one. Nothing here throws or reads a file: what is wrong is a finding, named after the
// file as the caller shows it.
import { visitorAcceptsAddress, visitorAcceptsMount } from './bundle/visitor-core.ts'
import { GATE_TEXT_MOST, PICTURE_KEYS, isGateLine, isPicturePath } from './bundle/visitor-pictures.ts'
import { isFields, problem } from './findings.ts'
import type { Fields, Finding } from './findings.ts'
import { FRAMEWORKS } from './frameworks.ts'
import { parseGit } from './git-address.ts'
import type { Build, ElectronSettings, GateSettings, Listing, ProjectSettings, Start } from './project.ts'
import { publicKeyInName } from './release/ipns.ts'
import { pathProblem } from './site.ts'
import { readServer } from './server/settings.ts'
import { readTerminal } from './terminal/settings.ts'
import { readLinux } from './linux/settings.ts'
import * as words from './words.ts'

export const GATES = ['page', 'card', 'off'] as const
export type Gate = (typeof GATES)[number]

/** The keys that steer the SDK and are never written to the served manifest. */
export const SDK_KEYS = ['framework', 'detectPermissions', 'identifyAsElectron', 'keepSourceMaps', 'electron', 'build', 'start', 'port', 'out', 'gate', 'site', 'listing', 'orivon', 'plugins', 'server', 'terminal', 'ipns', 'linux'] as const

/** The keys of the manifest that `orivon.json` may write: every root member of the contracts' `Manifest` but `assets`, which `hash` writes. */
export const MANIFEST_KEYS = ['orivonApiVersion', 'id', 'name', 'version', 'entry', 'capabilities', 'consentGranularity', 'crossOriginIsolated', 'domain', 'otherDomains', 'support', 'integrations', 'package', 'standards', 'widgets'] as const

/** What a key left out is taken as. */
export const DEFAULTS = { port: 4780, out: 'dist', electronOut: 'dist-orivon', gate: 'page' } as const

/** The folder at the project root where the SDK keeps its working files: the framework's raw output, the staging folder, the build record and what `pack` writes. */
export const STATE_FOLDER = '.orivon'

/** The folder at the project root where `release` writes the package a developer uploads: visible, so a file picker shows it, and never part of a site. */
export const RELEASE_FOLDER = 'orivon-release'

export const PORT_RANGE = { min: 1024, max: 65535 } as const

/** The names `framework` takes beside the ids of the rows of `frameworks.ts`. */
const FRAMEWORK_NAMES = ['react', 'vue', 'svelte', 'html'] as const
const BUILD_KEYS = ['command', 'output']
const START_KEYS = ['command', 'url']
const GATE_KEYS = ['mode', 'address', 'mount', 'title', 'description', 'icon', 'background']
const ELECTRON_KEYS = ['main', 'preload', 'page', 'build', 'start', 'processes', 'files']
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]']
const LISTING_TEXT_KEYS = ['title', 'description', 'git', 'reproduce', 'license', 'changelog', 'bzz', 'picture'] as const
const LISTING_KEYS = [...LISTING_TEXT_KEYS, 'screenshots']

/** Every name `framework` takes. */
export const frameworkNames = (): string[] => [...new Set([...FRAMEWORK_NAMES, ...FRAMEWORKS.map((row) => row.id)])]

/** The edits (one character added, removed, changed, or two side by side swapped) that turn `from` into `to`. */
function distance (from: string, to: string): number {
  const table = Array.from({ length: from.length + 1 }, (_, i) => Array.from({ length: to.length + 1 }, (__, j) => (i === 0 ? j : j === 0 ? i : 0)))
  const at = (i: number, j: number): number => table[i]?.[j] ?? 0
  for (let i = 1; i <= from.length; i += 1) {
    for (let j = 1; j <= to.length; j += 1) {
      const changed = at(i - 1, j - 1) + (from[i - 1] === to[j - 1] ? 0 : 1)
      const swapped = i > 1 && j > 1 && from[i - 1] === to[j - 2] && from[i - 2] === to[j - 1] ? at(i - 2, j - 2) + 1 : changed
      ;(table[i] as number[])[j] = Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, changed, swapped)
    }
  }
  return at(from.length, to.length)
}

/** The one of `known` that `written` is a slip of: the same but for case, or one or two edits away from a name of four letters or more. */
export function nearestOf (written: string, known: readonly string[]): string | undefined {
  const lower = written.toLowerCase()
  const same = known.find((name) => name.toLowerCase() === lower)
  if (same !== undefined) return same
  const ranked = known.map((name) => ({ name, edits: distance(lower, name.toLowerCase()) })).filter(({ name, edits }) => edits <= (name.length >= 8 ? 2 : 1) && name.length >= 4)
  return ranked.sort((a, b) => a.edits - b.edits)[0]?.name
}

/** Why `value`, the folder `key` names, is no folder inside the project or is the SDK's own, or undefined when it is one. */
function insideProblem (key: string, value: unknown): string | undefined {
  if (typeof value !== 'string' || value === '') return words.projectFolder(key, value, 'not empty text')
  const why = pathProblem(value)
  if (why === 'not-relative') return words.projectFolder(key, value, 'not an absolute path')
  if (why !== undefined) return words.projectFolder(key, value, 'with no ".." or empty part')
  return lieIn(value, STATE_FOLDER) ? words.projectStateFolder(key, value) : undefined
}

/** Whether every folder of `outer` is, by name and whatever the case (as a disk that folds case would), the folder of `inner` at the same depth: `inner` is `outer` or lies inside it. */
const lieIn = (inner: string, outer: string): boolean => {
  const own = inner.toLowerCase().split('/')
  return outer.toLowerCase().split('/').every((segment, index) => own[index] === segment)
}

/**
 * Why `output` cannot be where a build writes, as a sentence: it lies in a `node_modules`, or inside `out`, or `out` is inside it, which
 * would copy the copy into itself. An output that is `out` itself is the framework's own, which `build` moves away before it writes there.
 */
export function outputProblem (output: string, out: string | undefined): string | undefined {
  if (output.toLowerCase().split('/').includes('node_modules')) return words.projectOutputNodeModules(output)
  if (out === undefined || output.toLowerCase() === out.toLowerCase()) return undefined
  if (lieIn(output, out)) return words.projectOutputInOut(output, out)
  return lieIn(out, output) ? words.projectOutInOutput(out, output) : undefined
}

/** The object at `key` with only the keys `known`, or undefined after a finding for each way it is not one. */
function readBlock (raw: unknown, key: string, known: readonly string[], file: string, findings: Finding[]): Fields | undefined {
  if (!isFields(raw)) {
    findings.push(problem(file, words.projectObject(key, raw)))
    return undefined
  }
  for (const one of Object.keys(raw)) if (!known.includes(one)) findings.push(problem(file, words.projectExtraKey(key, one, nearestOf(one, known))))
  return raw
}

/** The non-empty text at `path` of `block`, or undefined after a finding that says it is missing or not text. */
function requiredText (block: Fields, key: string, path: string, file: string, findings: Finding[]): string | undefined {
  const value = block[key]
  if (value === undefined) findings.push(problem(file, words.required(path)))
  else if (typeof value !== 'string' || value === '') findings.push(problem(file, words.projectText(path, value)))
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
    const why = insideProblem('build.output', output) ?? outputProblem(output as string, out)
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

const isPort = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= PORT_RANGE.min && value <= PORT_RANGE.max

function readStart (raw: unknown, port: number, file: string, findings: Finding[]): Start | undefined {
  const block = readBlock(raw, 'start', START_KEYS, file, findings)
  if (block === undefined) return undefined
  const command = requiredText(block, 'command', 'start.command', file, findings)
  const url = block['url']
  if (url === undefined) findings.push(problem(file, words.required('start.url')))
  else if (!isLoopbackUrl(url)) findings.push(problem(file, words.projectStartUrl(url)))
  const clash = isLoopbackUrl(url) && portOf(url) === port
  if (clash) findings.push(problem(file, words.projectPortClash(port)))
  return command === undefined || !isLoopbackUrl(url) || clash ? undefined : { command, url }
}

/**
 * The `gate` key: a mode as a bare word, or an object with a mode, an address and a mount, held to what the visitor page itself accepts, and
 * what the page shows of the site: a title and a description, each one line, and the paths of an icon and a background picture.
 */
function readGate (raw: unknown, file: string, findings: Finding[]): Gate | GateSettings | undefined {
  if (typeof raw === 'string' || !isFields(raw)) {
    if (!GATES.includes(raw as Gate)) findings.push(problem(file, words.mustBeOneOf('gate', GATES, raw)))
    return GATES.includes(raw as Gate) ? raw as Gate : undefined
  }
  for (const key of Object.keys(raw)) if (!GATE_KEYS.includes(key)) findings.push(problem(file, words.projectExtraKey('gate', key, nearestOf(key, GATE_KEYS))))
  const settings: GateSettings = {}
  const mode = raw['mode']
  if (mode !== undefined) {
    if (GATES.includes(mode as Gate)) settings.mode = mode as Gate
    else findings.push(problem(file, words.mustBeOneOf('gate.mode', GATES, mode)))
  }
  for (const [key, accepts, sentence] of [['address', visitorAcceptsAddress, words.projectGateAddress], ['mount', visitorAcceptsMount, words.projectGateMount]] as const) {
    const value = raw[key]
    if (value === undefined) continue
    if (typeof value !== 'string' || value === '') {
      findings.push(problem(file, words.projectText(`gate.${key}`, value)))
      continue
    }
    const verdict = asked(accepts, value, file, findings)
    if (verdict === true) settings[key] = value
    else if (verdict === false) findings.push(problem(file, sentence(value)))
  }
  for (const key of ['title', 'description'] as const) {
    const value = raw[key]
    if (isGateLine(value, GATE_TEXT_MOST[key])) settings[key] = value
    else if (value !== undefined) findings.push(problem(file, words.projectGateText(`gate.${key}`, GATE_TEXT_MOST[key], value)))
  }
  for (const key of PICTURE_KEYS) {
    const value = raw[key]
    if (isPicturePath(value)) settings[key] = value
    else if (value !== undefined) findings.push(problem(file, words.projectGatePicture(`gate.${key}`, value)))
  }
  return settings
}

/** Whether the visitor page takes `value`; undefined, after a finding that says why, when its script cannot be asked, which no project file can cause. */
function asked (accepts: (value: string) => boolean, value: string, file: string, findings: Finding[]): boolean | undefined {
  try {
    return accepts(value)
  } catch (error) {
    findings.push(problem(file, words.projectGateUnchecked((error as Error).message)))
    return undefined
  }
}

function readListing (raw: unknown, file: string, findings: Finding[]): Listing | undefined {
  const block = readBlock(raw, 'listing', LISTING_KEYS, file, findings)
  if (block === undefined) return undefined
  const listing: Listing = {}
  for (const key of LISTING_TEXT_KEYS) {
    const value = block[key]
    if (value === undefined) continue
    if (typeof value !== 'string' || value === '') findings.push(problem(file, words.projectText(`listing.${key}`, value)))
    else if (key === 'git' && parseGit(value) === undefined) findings.push(problem(file, words.projectGit(value)))
    else listing[key] = value
  }
  const screenshots = block['screenshots']
  if (screenshots !== undefined) {
    if (Array.isArray(screenshots) && screenshots.every((item) => typeof item === 'string' && item !== '')) listing.screenshots = screenshots as string[]
    else findings.push(problem(file, words.projectStringList('listing.screenshots', screenshots)))
  }
  return listing
}

/** A path the `electron` block names: text that starts at the folder of `orivon.json`, so never an absolute one. */
const isSourcePath = (value: unknown): value is string => typeof value === 'string' && value !== '' && !value.startsWith('/') && !value.includes('\\') && !/^[A-Za-z]:/.test(value)

/** The `plugins` key: by package name, an object of options or `false`. */
function readPlugins (raw: unknown, file: string, findings: Finding[]): ProjectSettings['plugins'] {
  if (!isFields(raw)) {
    findings.push(problem(file, words.projectObject('plugins', raw)))
    return undefined
  }
  for (const [name, value] of Object.entries(raw)) if (value !== false && !isFields(value)) findings.push(problem(file, words.projectPlugin(name, value)))
  return raw as ProjectSettings['plugins']
}

function readElectron (raw: unknown, file: string, findings: Finding[]): ElectronSettings | undefined {
  const block = readBlock(raw, 'electron', ELECTRON_KEYS, file, findings)
  if (block === undefined) return undefined
  const before = findings.length
  const path = (key: string, required: boolean): string | undefined => {
    const value = block[key]
    if (value === undefined && required) findings.push(problem(file, words.required(`electron.${key}`)))
    else if (value !== undefined && !isSourcePath(value)) findings.push(problem(file, words.projectPath(`electron.${key}`, value)))
    else return value as string | undefined
    return undefined
  }
  const paths = (key: string): string[] | undefined => {
    const value = block[key]
    if (value === undefined) return undefined
    if (Array.isArray(value) && value.every(isSourcePath)) return value
    findings.push(problem(file, words.projectPaths(`electron.${key}`, value)))
    return undefined
  }
  const command = (key: string): string | undefined => {
    const value = block[key]
    if (value !== undefined && (typeof value !== 'string' || value === '')) findings.push(problem(file, words.projectText(`electron.${key}`, value)))
    return typeof value === 'string' && value !== '' ? value : undefined
  }
  const main = path('main', true)
  const preload = path('preload', false)
  const page = block['page']
  const pages = typeof page === 'string' ? [page] : page
  if (page === undefined) findings.push(problem(file, words.required('electron.page')))
  else if (!Array.isArray(pages) || pages.length === 0 || !pages.every(isSourcePath)) findings.push(problem(file, words.projectElectronPage(page)))
  const build = command('build')
  const start = command('start')
  const processes = paths('processes')
  const files = paths('files')
  if (findings.length > before || main === undefined) return undefined
  return {
    main,
    page: page as string | string[],
    ...(preload === undefined ? {} : { preload }),
    ...(build === undefined ? {} : { build }),
    ...(start === undefined ? {} : { start }),
    ...(processes === undefined ? {} : { processes }),
    ...(files === undefined ? {} : { files })
  }
}

function readBoolean (raw: Fields, key: string, file: string, findings: Finding[], left = true): boolean {
  const value = raw[key]
  if (value === undefined) return left
  if (typeof value === 'boolean') return value
  findings.push(problem(file, words.projectBoolean(key, value)))
  return left
}

function readFramework (value: unknown, file: string, findings: Finding[]): string | undefined {
  if (value === undefined) return undefined
  const known = frameworkNames()
  if (typeof value === 'string' && known.includes(value)) return value
  findings.push(problem(file, words.projectFramework(value, known, typeof value === 'string' ? nearestOf(value, known) : undefined)))
  return undefined
}

/** The SDK keys of `raw` read into settings with the defaults taken, or undefined after a finding for each thing wrong with them. `raw` holds only SDK keys. */
export function readSettings (raw: Fields, file: string, findings: Finding[]): ProjectSettings | undefined {
  const before = findings.length
  const framework = readFramework(raw['framework'], file, findings)
  const detectPermissions = readBoolean(raw, 'detectPermissions', file, findings)
  const identifyAsElectron = readBoolean(raw, 'identifyAsElectron', file, findings)
  const keepSourceMaps = readBoolean(raw, 'keepSourceMaps', file, findings, false)
  const electron = raw['electron'] === undefined ? undefined : readElectron(raw['electron'], file, findings)
  const server = raw['server'] === undefined ? undefined : readServer(raw['server'], file, findings)
  const terminal = raw['terminal'] === undefined ? undefined : readTerminal(raw['terminal'], file, findings)
  // A site that is made of parts, an app's or a program's, is written beside a `dist/` the project may have for itself.
  const outRaw = raw['out'] !== undefined ? raw['out'] : ['electron', 'server', 'terminal'].every((key) => raw[key] === undefined) ? DEFAULTS.out : DEFAULTS.electronOut
  const outWhy = insideProblem('out', outRaw)
  if (outWhy !== undefined) findings.push(problem(file, outWhy))
  const out = outWhy === undefined ? outRaw as string : undefined
  const portRaw = raw['port'] === undefined ? DEFAULTS.port : raw['port']
  if (!isPort(portRaw)) findings.push(problem(file, words.projectPort(portRaw)))
  const port = isPort(portRaw) ? portRaw : DEFAULTS.port
  const build = raw['build'] === undefined ? undefined : readBuild(raw['build'], out, file, findings)
  const start = raw['start'] === undefined ? undefined : readStart(raw['start'], port, file, findings)
  // An app's page is served by the command of its own block, whose address start reads: a site's dev server would serve no app.
  if (raw['electron'] !== undefined && raw['start'] !== undefined) findings.push(problem(file, words.electronTopStart))
  if (raw['server'] !== undefined) {
    for (const key of ['electron', 'framework', 'site', 'build', 'start']) if (raw[key] !== undefined) findings.push(problem(file, words.serverWithOthers(key)))
    if (server !== undefined && server.port === port) findings.push(problem(file, words.serverOwnPort(port)))
  }
  if (raw['terminal'] !== undefined) for (const key of ['electron', 'server', 'framework', 'site', 'build', 'start']) if (raw[key] !== undefined) findings.push(problem(file, words.terminalWithOthers(key)))
  const site = raw['site']
  if (site !== undefined) {
    const why = insideProblem('site', site)
    if (why !== undefined) findings.push(problem(file, why))
    if (raw['build'] !== undefined) findings.push(problem(file, words.projectSiteWithBuild(out ?? DEFAULTS.out)))
  }
  const orivon = raw['orivon']
  if (orivon !== undefined && (typeof orivon !== 'string' || orivon === '')) findings.push(problem(file, words.projectText('orivon', orivon)))
  const ipns = raw['ipns']
  if (ipns !== undefined && (typeof ipns !== 'string' || publicKeyInName(ipns) === undefined)) findings.push(problem(file, words.projectIpns(ipns)))
  const gate = raw['gate'] === undefined ? DEFAULTS.gate : readGate(raw['gate'], file, findings)
  const listing = raw['listing'] === undefined ? undefined : readListing(raw['listing'], file, findings)
  const plugins = raw['plugins'] === undefined ? undefined : readPlugins(raw['plugins'], file, findings)
  const linux = raw['linux'] === undefined ? undefined : readLinux(raw['linux'], file, findings)
  if (raw['linux'] !== undefined) for (const key of ['electron', 'server', 'terminal']) if (raw[key] !== undefined) findings.push(problem(file, words.linuxWithOthers(key)))
  if (findings.length > before || out === undefined || gate === undefined) return undefined
  return {
    ...(framework === undefined ? {} : { framework }),
    detectPermissions,
    identifyAsElectron,
    keepSourceMaps,
    ...(electron === undefined ? {} : { electron }),
    ...(server === undefined ? {} : { server }),
    ...(terminal === undefined ? {} : { terminal }),
    ...(build === undefined ? {} : { build }),
    ...(start === undefined ? {} : { start }),
    port,
    out,
    gate,
    ...(typeof site === 'string' ? { site } : {}),
    ...(listing === undefined ? {} : { listing }),
    ...(plugins === undefined ? {} : { plugins }),
    ...(linux === undefined ? {} : { linux }),
    ...(typeof orivon === 'string' ? { orivon } : {}),
    ...(typeof ipns === 'string' ? { ipns } : {})
  }
}
