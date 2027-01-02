// The manifest a project serves: the manifest keys of `orivon.json`, `id`, `name` and `version` from the file or else from
// `package.json`, the entry page, and the capabilities that detection found merged with the ones the file writes: a list the file
// writes is added to the one detected, any other value of the file is the one the manifest holds. An Electron app's manifest always
// holds the permission its start waits for: one that leaves it out is a problem, not a manifest to write.
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import type { Manifest } from 'orivon-contracts'
import { findTarget, loadCompat, reservedPortsOf } from '../compat.ts'
import { BOOT_PERMISSION, startsBehindFiles } from '../detect/boot-needs.ts'
import { detect } from '../detect/index.ts'
import { READS } from '../detect/permissions.ts'
import { FREE_PORTS } from '../detect/rules-net.ts'
import type { Detection, PermissionRow } from '../detect/types.ts'
import type { LoadedPlugins } from '../plugins/find.ts'
import { entryOf } from '../electron/app.ts'
import { hint, isFields, problem, warning } from '../findings.ts'
import type { Fields, Finding } from '../findings.ts'
import { rootShapeRule } from '../integration-shape.ts'
import { placeOf } from '../json-position.ts'
import type { Project } from '../project.ts'
import { capabilitiesRule, capabilityValuesRule } from '../rules/capabilities.ts'
import { declares } from '../rules/reach-net.ts'
import { apiVersionRule, declarationCountsRule, idRule, nameRule, supportRule, versionRule } from '../rules/root.ts'
import { serverManifest } from '../server/settings.ts'
import { TERMINAL_MANIFEST, programOf } from '../terminal/settings.ts'
import { MANIFEST_PATH } from '../site.ts'
import { packageFields } from '../site-project.ts'
import * as words from '../words.ts'
import { permissionOf, writtenRows } from './written.ts'
import type { Written } from './written.ts'

/** What detection says of a project whose source is not read: no use, no row, no capability. */
export const NO_DETECTION: Detection = { uses: [], rows: [], capabilities: {}, warnings: [] }

/** What the source of `project` needs, as `start` and `build` compose the manifest from it: the one place their detection comes from. */
export const detectionOf = (project: Project, plugins?: LoadedPlugins): Promise<Detection> =>
  // A server's code runs apart from the page, which is the SDK's own: what it needs is said by orivon.json, the SDK and the plugin that runs it.
  // Pages a plugin brings are the plugin's in the same way, and its `manifest` says what they need.
  (programOf(project.settings) === undefined && project.pluginPages === undefined ? detect(project, plugins) : Promise.resolve(NO_DETECTION))

const DEFAULT_ENTRY = 'index.html'

/** The rules of the manifest's root that read no file of the site: the members the browser's reader holds to a shape. */
const RULES = [rootShapeRule, apiVersionRule, idRule, nameRule, versionRule, capabilitiesRule, capabilityValuesRule, supportRule, declarationCountsRule] as const

/** The text of the file at `path`, undefined where it cannot be read. */
export function textOfFile (path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

/** The value at a dotted `path` of `capabilities`, undefined where nothing is written. */
function at (capabilities: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((node, key) => (isFields(node) ? node[key] : undefined), capabilities)
}

/** The ends of a port or a range of ports as a list writes one, or undefined for anything else. */
function portsOf (item: unknown): [number, number] | undefined {
  const range = typeof item === 'string' ? /^(\d+)(?:-(\d+))?$/.exec(item) : null
  return range === null ? undefined : [Number(range[1]), Number(range[2] ?? range[1])]
}

/**
 * Whether `list` names `value`: as written, as a `host:port` pattern that covers the server (a wildcard host only for a server it reaches, and a
 * reserved port only by a pattern that writes it as one number), or as a port or a range that holds the port or the range whole. A listen or
 * a bind of port 0 asks for any free port, so any port or range the list holds names the free range detection declares for it.
 */
export function names (list: readonly unknown[], value: string, reserved: readonly number[]): boolean {
  if (list.includes(value)) return true
  if (value === FREE_PORTS) return list.some((item) => portsOf(item) !== undefined)
  const split = value.lastIndexOf(':')
  if (split > 0) {
    const port = Number(value.slice(split + 1))
    const host = value.slice(0, split).toLowerCase()
    return Number.isInteger(port) && declares(list, { name: value, host, port }, reserved)
  }
  const asked = portsOf(value)
  return asked !== undefined && list.some((item) => {
    const held = portsOf(item)
    return held !== undefined && asked[0] >= held[0] && asked[1] <= held[1]
  })
}

/** The entries of `written`, then each entry of `detected` that `written` does not name. */
const joined = (detected: readonly unknown[], written: readonly unknown[], reserved: readonly number[]): unknown[] =>
  [...written, ...detected.filter((entry) => !(typeof entry === 'string' ? names(written, entry, reserved) : written.includes(entry)))]

/** `detected` and `written` merged: objects member by member, lists as `joined`, and at any other leaf the written value in place of the detected one. */
function merged (detected: unknown, written: unknown, reserved: readonly number[]): unknown {
  if (written === undefined) return detected
  if (Array.isArray(detected) && Array.isArray(written)) return joined(detected, written, reserved)
  if (!isFields(detected) || !isFields(written)) return written
  const out: Fields = { ...detected }
  for (const [key, value] of Object.entries(written)) out[key] = merged(detected[key], value, reserved)
  return out
}

/** The ports a pattern of `project` reaches only by writing the port as one number: the list of the Orivon its `orivon` setting targets (the newest by default), none where that Orivon recorded none. */
export const reservedPortsOfProject = (project: Project): readonly number[] => reservedPortsOf(findTarget(loadCompat(), project.settings.orivon))

/** One value a plugin adds to the manifest, as a line says it. */
interface Said { plugin: string, permission: string, value: string | null }

/**
 * The capabilities of the manifest of `project`: what detection found (none with `detectPermissions` off), then what each plugin
 * adds, then what the file writes, which wins. `said` is each value of a plugin that the manifest holds, once, whether or not
 * detection found it too.
 */
function composedCapabilities (project: Project, detected: Detection, asked: readonly PluginManifest[]): { capabilities: unknown, said: Said[] } {
  const { server, terminal } = project.settings
  const own = server !== undefined ? serverManifest(server) : terminal !== undefined ? TERMINAL_MANIFEST : undefined
  // What the SDK itself asks for a program of the project's, said like a plugin's part.
  const plugins = own === undefined ? asked : [{ plugin: 'orivon-sdk', manifest: own }, ...asked]
  const reserved = reservedPortsOfProject(project)
  const written = project.manifestSource.capabilities
  const base: unknown = project.settings.detectPermissions ? detected.capabilities : {}
  const added = plugins.reduce((held, { manifest }) => merged(held, manifest.capabilities, reserved), base)
  const capabilities = merged(added, written, reserved) ?? {}
  const said = new Map<string, Said>()
  for (const { plugin, manifest } of plugins) {
    for (const row of writtenRows(manifest.capabilities)) {
      const key = JSON.stringify([row.path, row.raw])
      if (!said.has(key) && holds(added, row) && !writtenOver(written, row, reserved)) said.set(key, { plugin, permission: permissionOf(row), value: row.value })
    }
  }
  return { capabilities, said: [...said.values()] }
}

export const capabilitiesOf = (project: Project, detected: Detection, plugins: readonly PluginManifest[] = []): unknown => composedCapabilities(project, detected, plugins).capabilities

/** What one plugin adds to the manifest. */
export interface PluginManifest {
  /** The plugin's package name. */
  plugin: string
  manifest: { readonly crossOriginIsolated?: true, readonly capabilities?: Readonly<Record<string, unknown>> }
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/** Whether `capabilities` holds the value of `row`: a later plugin may have put another in its place. */
function holds (capabilities: unknown, row: Written): boolean {
  const node = at(capabilities, row.path.join('.'))
  if (row.list) return Array.isArray(node) && node.some((entry) => same(entry, row.raw))
  return isFields(row.raw) ? node !== undefined : same(node, row.raw)
}

/** Whether the file's own capabilities replace or already name the value of `row`. */
function writtenOver (written: unknown, row: Written, reserved: readonly number[]): boolean {
  let node = written
  for (const key of row.path) {
    if (node === undefined) return false
    if (!isFields(node)) return true
    node = node[key]
  }
  if (node === undefined) return false
  if (!Array.isArray(node)) return true
  return typeof row.raw === 'string' ? names(node, row.raw, reserved) : node.some((entry) => same(entry, row.raw))
}

/** Whether the capabilities the manifest holds cover what one row of detection found. */
function covers (capabilities: unknown, row: PermissionRow, reserved: readonly number[]): boolean {
  const value = at(capabilities, row.permission)
  if (value === undefined) return false
  return row.value === null || !Array.isArray(value) || names(value, row.value, reserved)
}

/** What a detected use the manifest's capabilities leave out is: a warning, and a problem where an Electron app that lists files leaves out the permission its start waits for. */
function leftOut (project: Project, row: PermissionRow): Finding {
  const where = `${row.file}:${String(row.line)}`
  if (startsBehindFiles(project) && row.permission === BOOT_PERMISSION) return problem(where, words.composeElectronNeedsFiles)
  return warning(where, words.composeNotDeclared(row.permission, row.value))
}

/**
 * The manifest of `project` and what is wrong with it. Capabilities: objects deep-merge; a list holds the file's entries and then each
 * detected entry the file's list does not name (a pattern or a range of the file names what it covers, a reserved port only a pattern that writes it as one number, and a port or range of the file the free range of a port 0); at any other leaf the file's
 * value replaces the detected one; with `detectPermissions` off the file's capabilities are the manifest's alone. A detected use the
 * result does not cover is a warning that names its `file:line`, and a problem where it is the permission an Electron app that
 * lists files starts behind: with detection on, that is only a use under a key where the file writes a value that is no object (`"net": { "tcp": [] }`),
 * which replaces what is below it. The result is held to the rules of the manifest's root.
 */
export function composeManifest (project: Project, detected: Detection, plugins: readonly PluginManifest[] = []): { manifest: Manifest, problems: Finding[] } {
  const { manifestSource: source, settings } = project
  const fromPackage = packageFields(project.packageJson ?? {}, basename(project.dir))
  const entry = source.entry ?? (settings.electron === undefined ? undefined : entryOf(settings.electron)) ?? DEFAULT_ENTRY
  const composed = composedCapabilities(project, detected, plugins)
  const { said } = composed
  // A program that the page or a plugin runs writes what it likes. No size is put in by itself: a site that is out already would be cut off from what its people keep.
  const programs = programOf(project.settings) !== undefined || plugins.some((one) => at(one.manifest.capabilities, 'fs') !== undefined)
  const { capabilities } = composed
  const unsized = programs && isFields(at(capabilities, 'fs')) && at(capabilities, 'fs.quotaBytes') === undefined
  const isolating = source.crossOriginIsolated === undefined ? plugins.find((one) => one.manifest.crossOriginIsolated === true) : undefined
  const manifest = {
    orivonApiVersion: 0,
    id: source.id ?? fromPackage.id,
    name: source.name ?? fromPackage.name,
    version: source.version ?? fromPackage.version,
    entry,
    ...source,
    ...(isolating === undefined ? {} : { crossOriginIsolated: true }),
    capabilities
  } as Manifest
  const target = findTarget(loadCompat(), settings.orivon)
  const place = placeOf(words.PROJECT_FILE, () => project.file === null ? undefined : textOfFile(project.file))
  const checked = target === undefined ? [] : RULES.flatMap((rule) => rule({ manifest: manifest as unknown as Fields, site: { files: () => [], read: () => undefined }, config: settings, target, entries: [target], definedHere: new Set(), place }))
  const fileOf = (found: Finding): string => (found.file === MANIFEST_PATH ? words.PROJECT_FILE : found.file)
  const reserved = reservedPortsOf(target)
  const problems = [
    ...(isolating === undefined ? [] : [hint(words.PROJECT_FILE, words.pluginAdds(isolating.plugin, 'crossOriginIsolated'))]),
    ...(unsized ? [hint(words.PROJECT_FILE, words.QUOTA_UNSET)] : []),
    ...said.map((one) => hint(words.PROJECT_FILE, words.pluginAdds(one.plugin, one.permission, one.value, words.readsOfHosts(READS[one.permission] ?? '', one.value ?? '')))),
    ...checked.filter((found) => found.level !== 'hint').map((found) => (found.level === 'problem' ? problem(fileOf(found), found.what) : warning(fileOf(found), found.what))),
    ...detected.rows.filter((row) => !covers(capabilities, row, reserved)).map((row) => leftOut(project, row))
  ]
  return { manifest, problems }
}

/** The text of `manifest` as the site holds it at `.well-known/orivon.json`. */
export const manifestText = (manifest: Manifest): string => `${JSON.stringify(manifest, null, 2)}\n`
