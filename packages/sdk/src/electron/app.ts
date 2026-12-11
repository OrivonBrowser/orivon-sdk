// What the `electron` block of `orivon.json` comes to before anything is built: which folder of the project is the site, what
// each page is called inside it, and where the app's main process believes it runs from. Nothing here reads a file.
import { posix } from 'node:path'
import type { OwnBundleInput } from '../bundle/own-bundler.ts'
import type { ElectronSettings, Project } from '../project.ts'

/** The folder of the site that holds what the SDK writes for an Electron app: the boot, the runtime and the bundles. */
export const ELECTRON_FOLDER = 'orivon-electron'

/** Where the app believes it is installed: what `app.getAppPath()` answers, under the site's private folder. */
export const APP_PATH = '/orivon/app/.orivon/install/app'

export interface AppPage {
  /** As `orivon.json` lists it, from the folder that holds the file. */
  source: string
  /** From the site's root. */
  path: string
}

export interface AppLayout {
  /** The folder that is the site, from the folder of `orivon.json`: the one that holds the first page. Empty for that folder itself. */
  folder: string
  /** The pages inside that folder, the tab first. */
  pages: AppPage[]
  /** The pages `orivon.json` lists that lie outside it, as written. */
  outside: string[]
}

/** A path of `orivon.json` with its `.` and `..` parts worked out: one that leaves the folder of the file still begins with `..`. */
const tidy = (path: string): string => posix.normalize(path).replace(/\/$/, '')
/** The same path as the app sees it under its app path, which nothing leaves: the `..` it leaves the folder by are dropped. */
const inApp = (path: string): string => tidy(path).replace(/^(?:\.\.(?:\/|$))+/, '')

/**
 * The site of an Electron app: the folder of its first page, as the app's own build writes it, is the site's root, so the tab is
 * `index.html` there whatever folder of the project the build writes into, and a page listed after it is one more file of that folder.
 */
export function layoutOf (electron: ElectronSettings): AppLayout {
  const listed = (typeof electron.page === 'string' ? [electron.page] : electron.page).map((source) => ({ source, tidy: tidy(source) }))
  const first = listed[0]?.tidy ?? ''
  const folder = posix.dirname(first) === '.' ? '' : posix.dirname(first)
  const inside = (path: string): boolean => (folder === '' ? path !== '..' && !path.startsWith('../') : path.startsWith(`${folder}/`))
  return {
    folder,
    pages: listed.filter((page) => inside(page.tidy)).map((page) => ({ source: page.source, path: folder === '' ? page.tidy : page.tidy.slice(folder.length + 1) })),
    outside: listed.filter((page) => !inside(page.tidy)).map((page) => page.source)
  }
}

/** The files `orivon.json` names as source, as written: the main process, the preload and each process. */
export const sourcesOf = (electron: ElectronSettings): string[] => [electron.main, ...(electron.preload === undefined ? [] : [electron.preload]), ...(electron.processes ?? [])]

/** The entry of the manifest of an Electron app: its first page, as the site holds it. */
export const entryOf = (electron: ElectronSettings): string | undefined => layoutOf(electron).pages[0]?.path

/** Whether `packaged`, the `main` of `package.json`, is the file `main` as Node would find it: as written, with `.js`, or as the index of a folder. */
const isSameFile = (packaged: string, main: string): boolean => [packaged, `${packaged}.js`, posix.join(packaged, 'index.js')].includes(main)

export interface MainPlace {
  /** What `__dirname` answers in the modules of the main process and of the preload. */
  dirname: NonNullable<OwnBundleInput['dirname']>
  /** The folder the main process runs from, as the app sees it: absolute, with no slash at its end. */
  mainDirname: string
}

/**
 * Where the main process runs from. An app whose `package.json` starts it from another file than `electron.main` is bundled by its
 * own build, and every module of it then reads the folder of that built file; any other app runs its source as it is, and each
 * module reads its own folder.
 */
export const mainPlaceOf = (project: Project, electron: ElectronSettings): MainPlace => mainPlaceFor(project.packageJson?.['main'], electron.main)

/** `mainPlaceOf` for the `main` of `package.json` as it is written (`written`) and the source `electron.main` names (`source`). */
export function mainPlaceFor (written: unknown, source: string): MainPlace {
  const main = inApp(source)
  const packaged = typeof written === 'string' && written !== '' ? inApp(written) : undefined
  const built = packaged !== undefined && !isSameFile(packaged, main)
  const folder = posix.dirname(built ? packaged : main)
  return { dirname: built ? 'main-folder' : 'source-folder', mainDirname: folder === '.' ? APP_PATH : `${APP_PATH}/${folder}` }
}
