// Which page of an Electron app is the one its first window shows, chosen from all that names one, the surest first: the file
// main's window loads, held against the pages the configs write and the files that are there; the page the handler of the
// app's own scheme answers with; a page a config writes; and an HTML file of the source, or of a build that was run before,
// where it is the only one that can be meant. A page of a second window (settings, a splash) is taken only when nothing else is.
import { basename, dirname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path'
import type { Config } from './init-electron-configs.ts'
import { inProject, isFile } from './init-electron-configs.ts'
import { HOLE, pathOfFile } from './init-electron-eval.ts'
import { APART, textOf } from './init-electron-files.ts'
import type { MainRead } from './init-electron-main.ts'

/** How a page was found: by what main loads, by its own scheme, by what a config writes, or as the only HTML file there is. */
export type PageBy = 'load' | 'scheme' | 'config' | 'file'
export interface PageFound {
  page: string
  by: PageBy
  /** The scheme its window opens it over, for `scheme`. */
  scheme?: string
  /** Whether a config init read writes it, or it is there. */
  known?: boolean
}

const HTML = /\.html?$/i
const SCHEME = /^([A-Za-z][A-Za-z0-9+.-]*):/
/** Schemes a window loads that show no page of the app. */
const FOREIGN = /^(?:https?|about|data|chrome|chrome-extension|javascript|blob|devtools|view-source|ws|wss)$/i
/** Names of a page a second window shows, as the last parts of its path. */
const SECOND = /(?:^|[/._-])(?:about|settings?|preferences?|prefs|splash\w*|loading|loader|updater?|errors?|crash|notifications?|tray|login|auth|popup|popover|modal|dialog|print(?:er|ing)?|worker|hidden|background|offline|tutorial|welcome|onboarding|overlay|mini|child|setup|install(?:er)?|help|tooltip|toast|menu|viewer|editor-?popup|webview|devtools|lyric|float\w*|download\w*|video-?call\w*|screen-?shar\w*|log\w*|\w+-window|legacy\w*|upgrade|migrat\w*|plugin\w*|screen\w*|import\w*|export\w*|proxy|frame|iframe|sandbox|test|404|200)(?=[/._-]|$)/i

/** The usual names of the page an app opens first. */
const USUAL = /^(?:index|main|app|ui|window|renderer)\.html?$/i

const isSecond = (page: string): boolean => SECOND.test(page.split('/').slice(-2).join('/').replace(HTML, '').replace(/\/index$/, ''))

/** The part of a path the code writes out up to its page: `../renderer/index.html` of `<unknown>/../renderer/index.html?x`. */
function upToPage (text: string): string | undefined {
  const found = /^(.*?\.html?)(?=$|[?#\u0000&])/is.exec(text)
  return found?.[1]
}

/** How many of the last parts of `a` and `b` are the same. */
function sharedEnd (a: string, b: string): number {
  const [left, right] = [a.split('/').reverse(), b.split('/').reverse()]
  let count = 0
  while (count < left.length && left[count] === right[count]) count += 1
  return count
}

/** The best of `pages` for a page whose path ends as `tail`: the one that shares most of its last parts, at least its name. */
function endingAs (tail: string, pages: readonly string[]): string | undefined {
  const scored = pages.map((page) => ({ page, shared: sharedEnd(page, tail) })).filter((one) => one.shared > 0).sort((a, b) => b.shared - a.shared)
  const [first, second] = scored
  return first === undefined || (second !== undefined && second.shared === first.shared) ? undefined : first.page
}

/** The one page of `pages` a first window shows: the only one, the one beside the built main, the one a renderer's config writes, or the only `index.html`. */
function chosen (pages: readonly string[], named: string): string | undefined {
  // A build for the web beside the desktop's writes a page of its own, in a folder named for it.
  const main = pages.filter((page) => !isSecond(page) && !/(?:^|\/)web\//.test(page))
  const from = main.length > 0 ? main : pages
  if (from.length <= 1) return from[0]
  const only = (holds: (page: string) => boolean): string | undefined => {
    const held = from.filter(holds)
    return held.length === 1 ? held[0] : undefined
  }
  return only((page) => dirname(page) === dirname(named)) ??
    only((page) => /(?:^|\/)(?:renderer|main|main_window|app)\/index\.html$/.test(page)) ??
    only((page) => basename(page) === 'index.html') ??
    only((page) => page.split('/').length === Math.min(...from.map((one) => one.split('/').length))) ??
    only((page) => /^(?:main|app|index|renderer|window)\.html?$/.test(basename(page)))
}

interface Asked {
  root: string
  /** package.json's `main`. */
  named: string
  configs: readonly Config[]
  files: readonly string[]
  read: MainRead | undefined
}

/** The page one load of main names, by the configs' pages (`written`) and the files that are there. */
function pageOfLoad ({ root, named, files, read }: Asked, load: MainRead['loads'][number], written: readonly string[]): PageFound[] {
  const sources = files.filter((file) => HTML.test(file) && !APART.test(file))
  return load.values.flatMap((value): PageFound[] => {
    const scheme = load.kind === 'url' ? SCHEME.exec(value)?.[1]?.toLowerCase() : undefined
    if (scheme !== undefined && scheme !== 'file' && !/^[a-z]$/.test(scheme)) return FOREIGN.test(scheme) ? [] : overScheme(scheme, value, read, written, sources)
    const text = upToPage(value)
    if (text === undefined) {
      // The folder is written out and the page is told when it runs: the first page of that folder.
      const hole = value.indexOf(HOLE)
      const folder = hole === -1 ? undefined : pathOfFile(value.slice(0, hole))
      const inside = folder === undefined || !isAbsolute(folder) ? undefined : inProject(root, folder)
      const page = inside === undefined ? undefined : chosen(written.filter((one) => one.startsWith(`${inside}/`)), named)
      return page === undefined ? [] : [{ page, by: 'load' }]
    }
    const path = load.kind === 'url' ? pathOfFile(text) : text
    if (path === undefined) return []
    if (path.includes(HOLE)) {
      const tail = posix.normalize(path.slice(path.lastIndexOf(HOLE) + 1).split(sep).join('/')).replace(/^(?:\.\.?\/|\/)+/, '')
      const page = tail === '' ? undefined : endingAs(tail, written) ?? endingAs(tail, sources)
      return page === undefined ? [] : [{ page, by: 'load' }]
    }
    const full = isAbsolute(path) ? path : resolve(root, path)
    const own = inProject(root, full)
    if (own !== undefined && (written.includes(own) || isFile(full))) return [{ page: own, by: 'load' }]
    // The app that is packaged may lie in a folder of its own, where main's paths lead to other places than here.
    const away = own ?? relative(root, full).split(sep).filter((part) => part !== '..').join('/')
    const like = endingAs(away, written)
    if (like !== undefined) return [{ page: like, by: 'load' }]
    const source = endingAs(away, sources)
    if (source !== undefined && written.length === 0 && sharedEnd(source, away) > 1) return [{ page: source, by: 'load' }]
    return own === undefined ? [] : [{ page: own, by: 'load' }]
  })
}

/** The page the address `value` of a scheme main serves itself shows: the file its handler names, else the one of the address in the handler's folder, or among the pages there are. */
function overScheme (scheme: string, value: string, read: MainRead | undefined, written: readonly string[], sources: readonly string[]): PageFound[] {
  const served = read?.served.filter((one) => one.scheme === scheme) ?? []
  const path = (upToPage(value) ?? value.replace(/[?#].*$/s, '')).replace(/^[^:]*:(?:\/\/)?/, '')
  const parts = path.split('/').filter((part) => part !== '' && part !== '.' && part !== '..' && !part.includes(HOLE))
  // An address with no page in it opens the first page: `app://main`, `app://./home`.
  const tail = HTML.test(path) ? parts.join('/') : undefined
  const found = (page: string): PageFound[] => [{ page, by: 'scheme', scheme }]
  for (const { page, folder } of served) {
    if (tail !== undefined && folder !== undefined) {
      const below = [tail, tail.split('/').slice(1).join('/')].filter((one) => one !== '').map((one) => posix.join(folder, one)).find((one) => written.includes(one) || sources.includes(one))
      if (below !== undefined) return found(below)
    }
    if (page !== undefined && (written.includes(page) || sources.includes(page))) return found(page)
  }
  const like = tail === undefined ? undefined : endingAs(tail, written) ?? endingAs(tail, sources)
  if (like !== undefined) return found(like)
  const route = tail === undefined && parts.length > 0 ? endingAs(`${parts.at(-1) ?? ''}.html`, written) ?? endingAs(`${parts.at(-1) ?? ''}/index.html`, written) : undefined
  if (route !== undefined) return found(route)
  const named = served.map((one) => one.page).find((page) => page !== undefined)
  return named === undefined ? [] : found(named)
}

/** The page of the app, or undefined where nothing says which it is. */
export function pageOf (asked: Asked): PageFound | undefined {
  const found = choose(asked)
  if (found === undefined) return undefined
  return { ...found, known: asked.configs.some((config) => config.pages.includes(found.page)) || isFile(join(asked.root, found.page)) }
}

function choose (asked: Asked): PageFound | undefined {
  const { root, named, configs, files, read } = asked
  const written = [...new Set(configs.flatMap((config) => config.pages))]
  const all = (read?.loads ?? []).flatMap((load) => pageOfLoad(asked, load, written))
  // A window that opens an address of the app's own scheme shows what that answers with: a file main loads too is one shown meanwhile, or in development.
  const own = (read?.loads ?? []).some((load) => load.kind === 'url' && load.values.some((value) => read?.served.some((one) => one.scheme === SCHEME.exec(value)?.[1]?.toLowerCase())))
  const loads = own ? all.filter((one) => one.by === 'scheme') : all
  const first = loads.filter((one) => !isSecond(one.page))
  // Main may open a small window before its own: a page a config writes, or that is there, is surer than one nothing knows.
  const known = (one: PageFound): boolean => written.includes(one.page) || isFile(join(root, one.page))
  const sure = first.filter(known)
  const best = chosen([...new Set(sure.map((one) => one.page))], named)
  const loaded = sure.find((one) => one.page === best) ?? sure.find((one) => basename(one.page) === 'index.html') ?? sure[0]
  if (loaded !== undefined) return loaded
  const page = chosen(written, named)
  if (page !== undefined) return { page, by: 'config' }
  if (first[0] !== undefined) return first[0]
  // A page of a second window is the app's own only where every load of main was read.
  if (loads[0] !== undefined && read?.loads.every((load) => load.values.length > 0 && load.values.every((value) => !value.startsWith(HOLE))) === true) return loads[0]
  if (loads.length > 0 || own) return undefined
  // A window that opens an address of the web shows no page of the app, whatever files it holds.
  if (read?.remote === true) return undefined
  const sources = files.filter((file) => USUAL.test(basename(file)) && !APART.test(file) && !isSecond(file) && /<(?:script|body|div)\b/i.test(textOf(join(root, file)) ?? ''))
  const source = chosen(sources, named)
  return source === undefined ? undefined : { page: source, by: 'file' }
}
