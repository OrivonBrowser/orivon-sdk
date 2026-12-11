// The identity script of a page that imports `electron` in a project with no main process. Such a page has no boot: its bundle
// carries the Electron module, and nothing tells the page's code that it runs in Electron until this script has run. The shim's
// script (`@orivon/shim/electron/identity`) reads its versions off its own tag, so a build copies it into the site under the hash
// of its bytes and places the tag in each page that runs a script, ahead of every script of the page's own. `start` places the same
// tag through the proxy's page hook as each page is asked for, and the proxy answers the script from memory under the same name. A
// page of an app with a main process has the boot instead, which sets the same identity from its config: no page has both.
import { isUtf8 } from 'node:buffer'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { addressFormOf, baseFolder, folderOf, loadsCode, placeTag, siteAddress } from '../bundle/page-head.ts'
import { readPage } from '../bundle/page-read.ts'
import { scriptKind } from '../bundle/page-script.ts'
import { PAGE } from '../bundle/tree.ts'
import { escapeAttribute } from '../bundle/visitor.ts'
import { walkSite } from '../bundle/walk.ts'
import type { Detection } from '../detect/types.ts'
import type { ChangedPage, PageHook } from '../dev/proxy.ts'
import { RELOAD_SCRIPT } from '../dev/proxy-reload.ts'
import { warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import { ELECTRON_FOLDER } from './app.ts'
import { hashed } from './bundles.ts'
import { electronVersion } from './identity.ts'
import { isBootFile, siteFile } from './page-hold.ts'

/** The attributes of the script's tag that hold its versions: the ones the shim's script reads off it. */
export const IDENTITY_ATTRIBUTES = { electron: 'data-orivon-electron', chrome: 'data-orivon-chrome' } as const

const IDENTITY_FILE = new RegExp(`^${ELECTRON_FOLDER}/identity\\.[0-9a-f]{8}\\.js$`)

/** The identity script of the shim at `shim`, as its package exports it; undefined for a shim that has none. */
function scriptOf (shim: string): string | undefined {
  try {
    return createRequire(join(shim, 'package.json')).resolve('@orivon/shim/electron/identity')
  } catch {
    return undefined
  }
}

/**
 * `text`, the page at `path` from the site's root, with the tag of the identity script at `script`, also from the site's root:
 * a classic script by its address, in the head, ahead of the first element that runs or loads code there, so the visitor page a
 * later fitting places stands ahead of it and every script of the page's own behind it. `electron` is the Electron the page is
 * told it runs in; the Chromium is left empty, which is the one the tab runs. The page is answered as it is when it runs no
 * script, when it loads the script or a boot already, and when its `<base>` leads outside the site, where no address of the
 * site's holds. `served` names scripts, from the site's root, that a server put in the page and that are none of its own.
 */
export function identifyPage (text: string, path: string, script: string, electron: string, served: readonly string[] = []): string {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
  const source = text.slice(bom.length)
  const page = readPage(source)
  const folder = folderOf(path)
  const base = page.elements.find((element) => element.html && element.name === 'base' && element.attrs.has('href'))
  const baseDir = base === undefined ? folder : baseFolder(base.attrs.get('href') ?? '', folder)
  if (baseDir === undefined) return text
  /** The folder a relative address written at `offset` resolves against: a `<base>` applies to what follows it. */
  const folderAt = (offset: number): string => (base?.open !== undefined && offset > base.open.start ? baseDir : folder)

  let runs = false
  for (const element of page.elements) {
    if (!element.html || element.name !== 'script' || element.open === undefined) continue
    const kind = scriptKind(element.attrs)
    if (kind !== 'classic' && kind !== 'module') continue
    const address = element.attrs.get('src')
    const file = address === undefined ? undefined : siteFile(address, folderAt(element.open.start))
    if (file !== undefined && (isBootFile(file) || IDENTITY_FILE.test(file))) return text
    if (file !== undefined && served.includes(file)) continue
    runs = true
  }
  if (!runs) return text

  const firstCode = page.elements.find(loadsCode)
  const at = Math.min(firstCode?.open?.start ?? Infinity, page.headEnd)
  const address = siteAddress(script, folderAt(at), addressFormOf(page.elements, source, base, baseDir))
  const tag = placeTag(source, at, `<script src="${escapeAttribute(address)}" ${IDENTITY_ATTRIBUTES.electron}="${escapeAttribute(electron)}" ${IDENTITY_ATTRIBUTES.chrome}=""></script>`)
  return `${bom}${source.slice(0, tag.at)}${tag.text}${source.slice(tag.at)}`
}

/** Whether the pages of `project` are told that they run in Electron by a script of their own: no main process, so no boot, a file of the project's own that imports `electron`, and the identity not turned off. */
const identifies = (project: Project, detected: Detection): boolean =>
  project.settings.electron === undefined && project.settings.identifyAsElectron && detected.uses.some((use) => use.own && use.module === 'electron')

/**
 * The identity script placed in every page of the folder `dir`, which a build is about to fit, when `detected` says that the
 * project needs it (`identifies`): the shim's script written into `orivon-electron/`, and its tag into each page. The version
 * on the tag is the `electron` the project installs, else the one the shim follows. Nothing is written for a project that needs
 * none, and nothing but a warning where the shim at `shim` has no such script. A page that is no UTF-8 text is left to the
 * fitting, which says so.
 */
export function placeIdentity (input: { project: Project, detected: Detection, dir: string, shim: string }): Finding[] {
  const { project, detected, dir, shim } = input
  if (!identifies(project, detected)) return []
  const from = scriptOf(shim)
  if (from === undefined) {
    const first = detected.uses.find((use) => use.own && use.module === 'electron')
    return [warning(first === undefined ? words.PROJECT_FILE : `${first.file}:${String(first.line)}`, words.electronShimNoIdentity(shim))]
  }
  const bytes = readFileSync(from)
  const script = hashed('identity', bytes)
  const electron = electronVersion(project, shim)
  let placed = 0
  for (const file of walkSite(dir).files) {
    if (!PAGE.test(file.relative)) continue
    const read = readFileSync(file.absolute)
    if (!isUtf8(read)) continue
    const text = read.toString('utf8')
    const identified = identifyPage(text, file.relative, script, electron)
    if (identified === text) continue
    writeFileSync(file.absolute, identified)
    placed += 1
  }
  if (placed === 0) return []
  mkdirSync(dirname(join(dir, script)), { recursive: true })
  writeFileSync(join(dir, script), bytes)
  return []
}

/** What a page the proxy fitted is sent as when nothing changes it. */
const unchanged = (text: string): ChangedPage => ({ text, files: [], findings: [] })

/**
 * The page hook of `start` for a project whose pages are told that they run in Electron by a script of their own (`identifies`, read
 * from `now()` at each page, so an edit counts from the next page on): each page the proxy fits gets the tag as `build` places it,
 * and the shim's script is one of the files it names, under the name `build` gives it. The reload script `start` puts in a page is
 * none of the page's own. A shim with no identity script leaves the page as it is and says so for it.
 */
export function identityHook (now: () => { project: Project, detected: Detection }, shim: string): PageHook {
  const from = scriptOf(shim)
  const bytes = from === undefined ? undefined : readFileSync(from)
  const script = bytes === undefined ? undefined : { path: hashed('identity', bytes), text: bytes.toString('utf8') }
  const versions = new Map<string, string>()
  return {
    change (text, path) {
      const { project, detected } = now()
      if (!identifies(project, detected)) return unchanged(text)
      if (script === undefined) return { ...unchanged(text), findings: [warning(path, words.electronShimNoIdentity(shim))] }
      const electron = versions.get(project.dir) ?? electronVersion(project, shim)
      versions.set(project.dir, electron)
      const identified = identifyPage(text, path, script.path, electron, [RELOAD_SCRIPT])
      return identified === text ? unchanged(text) : { text: identified, files: [script], findings: [] }
    }
  }
}
