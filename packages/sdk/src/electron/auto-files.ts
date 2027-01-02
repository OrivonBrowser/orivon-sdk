// The files an Electron app's code reads by a path it writes out, which `build` and `start` pack as if `electron.files` named
// them: in Orivon a file that is not packed is not in the app's folder, and the read fails with an error that names no file. A
// read is a use detection's crawl finds in the project's own code, the scripts of each page among it. Its path is read as
// `file-reads.ts` reads one, and, where that gives nothing, across files and through the lists of the code
// (`init-electron-eval.ts`). Anybody can read a site, so a file that may be private is left out with a warning that names it
// (`auto-private.ts`), and a `package.json` is packed as a copy (`auto-package.ts`). Nothing is packed where the manifest
// declares no `fs`: the app could read none of it, and would wait at its start for a permission nobody is asked for.
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import type { Stats } from 'node:fs'
import { basename, join, posix, relative, sep } from 'node:path'
import ts from 'typescript'
import { HOLE, Reader } from '../commands/init-electron-eval.ts'
import { programOf } from '../commands/init-electron-files.ts'
import { crawl } from '../detect/crawl.ts'
import { electronEntries } from '../detect/entries.ts'
import { projectResolver } from '../detect/resolve.ts'
import { capabilitiesOf, detectionOf } from '../manifest/compose.ts'
import { pluginManifests } from '../plugins/find.ts'
import type { LoadedPlugins } from '../plugins/find.ts'
import type { Use } from '../detect/types.ts'
import { hint, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { ElectronSettings, Project } from '../project.ts'
import * as words from '../words.ts'
import { layoutOf, mainPlaceOf, APP_PATH } from './app.ts'
import { membersRead, packageCopy } from './auto-package.ts'
import { gitIgnored, holdsToken, privacyOf } from './auto-private.ts'
import type { Why } from './auto-private.ts'
import { RESOURCES, devOnly, readSites, valuesOf, withinProject } from './file-reads.ts'
import type { Members, ReadSite } from './file-reads.ts'

/** The most files, and bytes, packed by themselves: past either, none is, and the developer chooses. */
export const AUTO_FILES = 800
export const AUTO_BYTES = 32 * 1024 * 1024

/** A read that fails when the file is not there. */
const OPENS = ['readFile', 'readFileSync', 'createReadStream', 'copyFile', 'copyFileSync']
const LOOKS = ['existsSync']
const LISTS = ['readdir', 'readdirSync']
const ALL = [...OPENS, ...LOOKS, ...LISTS]
const MEMBERS: Members = { 'fs': [...ALL, ...ALL.map((name) => `promises.${name}`)], 'fs/promises': ALL }
/** How many values a path of a list may stand for; a list as long as this is taken for one that cannot be read. */
const MAX_VALUES = AUTO_FILES
const PACKAGE = 'package.json'

export interface AutoFiles {
  /** From the project's folder, sorted: the files to pack besides those `electron.files` covers. */
  paths: string[]
  /** What is packed in place of a file of `paths`, by its path. */
  copies?: Readonly<Record<string, string>>
  findings: Finding[]
}

interface Read { site: ReadSite, member: string }

const statOf = (path: string): Stats | undefined => {
  try {
    return lstatSync(path)
  } catch {
    return undefined
  }
}

const covers = (entries: readonly string[], path: string): boolean =>
  entries.map((entry) => posix.normalize(entry).replace(/\/+$/, '')).some((entry) => entry === '.' || entry === path || path.startsWith(`${entry}/`))

/** What stands at `path` of the project at `dir`, reached through no link. */
function inProject (dir: string, path: string): Stats | undefined {
  let at = dir
  let stat: Stats | undefined
  for (const part of path.split('/')) {
    at = join(at, part)
    stat = statOf(at)
    if (stat === undefined || stat.isSymbolicLink()) return undefined
  }
  return stat
}

/** Every file below the folder `path`; a dotfile that holds no settings and a package's file are passed over. */
function below (dir: string, path: string, skipped: readonly string[], found: string[]): void {
  if (found.length > AUTO_FILES) return
  let names: string[]
  try {
    names = readdirSync(join(dir, path)).sort()
  } catch {
    return
  }
  for (const name of names) {
    const next = `${path}/${name}`
    if (skipped.includes(next) || name === 'node_modules' || (name.startsWith('.') && !name.includes('env'))) continue
    const stat = statOf(join(dir, next))
    if (stat?.isDirectory() === true) below(dir, next, skipped, found)
    else if (stat?.isFile() === true && !name.includes('\\')) found.push(next)
  }
}

/** Whether the call at `site` stands in the block of a `try`, where its code expects it to fail. */
function guarded (node: ts.Node): boolean {
  for (let at = node; at.parent !== undefined; at = at.parent) if (ts.isTryStatement(at.parent) && at.parent.tryBlock === at) return true
  return false
}

/** The reads of the app's own code, each with the member it calls. */
function readsOf (project: Project, electron: ElectronSettings): { reads: Read[], usesFs: boolean, trees: Map<string, ts.SourceFile> } {
  const trees = new Map<string, ts.SourceFile>()
  const { uses } = crawl(electronEntries(project, electron), { dir: project.dir, resolver: projectResolver(project.dir), packages: false, trees, nodePages: join(project.dir, layoutOf(electron).folder) })
  const reads = Object.entries(MEMBERS).flatMap(([module, members]) => members.flatMap((member) => {
    const calls: Use[] = uses.filter((use) => use.module === module && use.member === member)
    return readSites(project.dir, trees, calls, { [module]: [member] }, true).map((site) => ({ site, member: member.replace('promises.', '') }))
  }))
  reads.sort((a, b) => (a.site.file < b.site.file ? -1 : a.site.file > b.site.file ? 1 : a.site.line - b.site.line))
  return { reads, usesFs: uses.some((use) => use.own && (use.module === 'fs' || use.module === 'fs/promises')), trees }
}

interface Values {
  /** From the project's folder. */
  paths: string[]
  /** The folders of paths whose names the code works out as it runs, where no value is one the code writes out. */
  folders: string[]
}

/** What each read's argument stands for, as the app installed would see it. */
function resolver (project: Project, electron: ElectronSettings, trees: ReadonlyMap<string, ts.SourceFile>): (read: Read) => Values {
  const place = mainPlaceOf(project, electron)
  const built = join(project.dir, place.mainDirname.slice(APP_PATH.length))
  const readerFor = (dirnameOf: (file: string) => string): { reader: Reader, open: ReturnType<typeof programOf>['open'] } => {
    const program = programOf(project.dir, new Map(), dirnameOf, trees)
    return { reader: new Reader({ ...program, resources: RESOURCES }, MAX_VALUES), open: program.open }
  }
  const own = readerFor((file) => join(file, '..'))
  const main = place.dirname === 'main-folder' ? readerFor(() => built) : own
  const within = (value: string): string | undefined => withinProject(project.dir, value)
  return ({ site }) => {
    let values = valuesOf(project.dir, [site], place)[0]?.values ?? []
    if (values.length === 0) {
      const { reader, open } = site.role === 'main' || site.role === 'preload' ? main : own
      const mod = open(join(project.dir, site.file))
      values = mod === undefined ? [] : reader.texts(site.argument, mod)
    }
    const capped = values.length >= MAX_VALUES
    const known = values.filter((value) => !value.includes(HOLE))
    const paths = capped ? [] : [...new Set(known.flatMap((value) => within(value) ?? []))]
    const parts = capped || known.length === 0 ? values : []
    const folders = parts.flatMap((value) => {
      const hole = value.indexOf(HOLE)
      const head = hole === -1 ? value : value.slice(0, hole)
      return within(head.slice(0, head.lastIndexOf('/'))) ?? []
    })
    return { paths, folders: [...new Set(folders)] }
  }
}

const place = (site: ReadSite): string => `${site.file}:${String(site.line)}`

/**
 * The folders below which a file git ignores is one the app's own build wrote: the folder of its pages and the one of
 * package.json's main, where `electron.build` has run. A folder that git holds files of is source, whatever the build writes in it.
 */
function builtFolders (project: Project, electron: ElectronSettings): string[] {
  if (electron.build === undefined) return []
  const main = project.packageJson?.['main']
  const folders = [layoutOf(electron).folder, typeof main === 'string' ? posix.dirname(posix.normalize(main)) : '']
  return folders.filter((folder) => folder !== '' && folder !== '.' && !folder.startsWith('..'))
}

/** What the manifest of `project` declares, as `build` and `start` compose it: what says whether a packed file can be read. */
export const composedFor = async (project: Project, plugins?: LoadedPlugins): Promise<unknown> =>
  capabilitiesOf(project, await detectionOf(project, plugins), plugins === undefined ? [] : pluginManifests(plugins))

interface Wanted { path: string, site: ReadSite, installed: boolean }

/** The files the Electron app `electron` of `project` is given without `electron.files` naming them. */
function found (project: Project, electron: ElectronSettings, capabilities: unknown): AutoFiles {
  const { reads, usesFs, trees } = readsOf(project, electron)
  const holdsFs = typeof capabilities === 'object' && capabilities !== null && 'fs' in capabilities
  const listed = electron.files ?? []
  const skipped = [project.outDir, project.stateDir].map((folder) => relative(project.dir, folder).split(sep).join('/'))
  const ofSkipped = (path: string): boolean => skipped.some((folder) => path === folder || path.startsWith(`${folder}/`))
  const resolve = resolver(project, electron, trees)
  const values = reads.map((read) => ({ read, ...resolve(read), installed: !devOnly(read.site.argument) }))
  const looked = new Set(values.flatMap(({ read, paths }) => (LOOKS.includes(read.member) ? paths : [])))

  const wanted = new Map<string, Wanted>()
  const want = (path: string, site: ReadSite, installed: boolean): void => {
    if (covers(listed, path) || ofSkipped(path) || path.includes('\\')) return
    // A read the installed app makes counts before one only a developer's run does.
    if (wanted.get(path)?.installed !== true && (installed || !wanted.has(path))) wanted.set(path, { path, site, installed })
  }
  const said = new Map<string, Finding>()
  const say = (key: string, finding: Finding): void => { if (!said.has(key)) said.set(key, finding) }
  for (const { read: { site, member }, paths, folders, installed } of values) {
    for (const path of paths) {
      const stat = inProject(project.dir, path)
      if (stat?.isFile() === true) want(path, site, installed)
      else if (stat?.isDirectory() === true && LISTS.includes(member)) {
        const files: string[] = []
        below(project.dir, path, skipped, files)
        for (const file of files) want(file, site, installed)
      } else if (stat === undefined && statOf(join(project.dir, path)) !== undefined && !covers(listed, path) && !ofSkipped(path)) {
        say(path, warning(place(site), words.electronReadPrivate(path, 'link')))
      }
    }
    if (!installed) continue
    const opened = OPENS.includes(member) && paths.length > 0
    if (opened && paths.every((path) => statOf(join(project.dir, path)) === undefined && !looked.has(path) && !covers(listed, path) && !ofSkipped(path))) {
      const call = site.argument.parent
      if (!guarded(call)) say(`${place(site)} missing`, warning(place(site), words.electronReadMissing(paths[0] as string)))
    }
    for (const folder of folders) {
      if (inProject(project.dir, folder)?.isDirectory() !== true || covers(listed, folder) || ofSkipped(folder)) continue
      say(`${place(site)} ${folder}`, warning(place(site), words.electronReadUnknown(folder)))
    }
  }

  const built = builtFolders(project, electron)
  const ignored = gitIgnored(project.dir, [...wanted.keys()], built)
  const taken = new Map<string, ReadSite>()
  for (const { path, site, installed } of wanted.values()) {
    const why: Why | undefined = privacyOf(project.dir, path) ?? (ignored.has(path) ? 'ignored' : undefined) ?? (installed ? undefined : 'unpackaged')
    if (why === undefined) taken.set(path, site)
    else say(path, warning(place(site), words.electronReadPrivate(path, why)))
  }

  if (!holdsFs) {
    const bySite = new Map<string, string[]>()
    for (const [path, site] of taken) bySite.set(place(site), [...bySite.get(place(site)) ?? [], path])
    return { paths: [], findings: [...bySite].map(([where, paths]) => warning(where, words.electronReadNoFs(paths))) }
  }

  const sizeOf = (path: string): number => statOf(join(project.dir, path))?.size ?? 0
  const bytes = [...taken.keys()].reduce((sum, path) => sum + sizeOf(path), 0)
  if (taken.size > AUTO_FILES || bytes > AUTO_BYTES) {
    const folders = new Map<string, { files: number, bytes: number }>()
    for (const path of taken.keys()) {
      const folder = posix.dirname(path) === '.' ? path : posix.dirname(path)
      const row = folders.get(folder) ?? { files: 0, bytes: 0 }
      folders.set(folder, { files: row.files + 1, bytes: row.bytes + sizeOf(path) })
    }
    const largest = [...folders].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, 5)
    said.set('limit', warning(words.PROJECT_FILE, words.electronReadTooMany(taken.size, bytes, largest)))
    taken.clear()
  } else {
    const bySite = new Map<string, string[]>()
    for (const [path, site] of taken) bySite.set(place(site), [...bySite.get(place(site)) ?? [], path])
    for (const [where, paths] of bySite) said.set(`${where} packed`, hint(where, words.electronReadPacked(paths)))
  }
  const paths = new Set(taken.keys())
  // package.json goes with an app whose code uses files, or whose orivon.json asks for them.
  const written = project.manifestSource.capabilities as Record<string, unknown> | undefined
  if ((usesFs || written?.['fs'] !== undefined) && inProject(project.dir, PACKAGE)?.isFile() === true && !covers(listed, PACKAGE)) paths.add(PACKAGE)
  const copies: Record<string, string> = {}
  for (const path of [...paths]) {
    if (basename(path) !== PACKAGE) continue
    const members = reads.filter((read) => values.some((one) => one.read === read && one.paths.includes(path))).flatMap(({ site }) => membersRead(site.argument.parent))
    const copy = packageCopy(readFileSync(join(project.dir, path), 'utf8'), members)
    if (copy === undefined || holdsToken(copy.text)) {
      paths.delete(path)
      said.set(`${path} copy`, warning(path, words.electronReadPrivate(path, copy === undefined ? 'unreadable' : 'secret')))
      continue
    }
    copies[path] = copy.text
    if (copy.left.length > 0) said.set(`${path} copy`, hint(path, words.electronPackageCopied(copy.left)))
  }
  return { paths: [...paths].sort(), ...(Object.keys(copies).length > 0 ? { copies } : {}), findings: [...said.values()] }
}

/** `found`, for an app whose manifest declares `capabilities` (`composedFor`). */
export function autoFiles (project: Project, electron: ElectronSettings, capabilities: unknown): AutoFiles {
  try {
    return found(project, electron, capabilities)
  } catch (error) {
    // The build goes on as it would without them, and says that it did not look.
    return { paths: [], findings: [warning(words.PROJECT_FILE, words.electronReadFailed((error as Error).message))] }
  }
}
