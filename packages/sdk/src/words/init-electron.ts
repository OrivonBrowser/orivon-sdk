// `init` in an Electron app: the block of what it found, a row for each key of the `electron` block and one for the output
// folder, the line that says what to write by hand for a key it did not find, and the file it wrote.
import { counted } from './shared.ts'
import { PROJECT_FILE } from './project.ts'

export const ELECTRON_FOUND = 'Electron app found'
/** The label of each row of the block: the five keys of the `electron` block, then the folder `build` writes. */
export const ELECTRON_ROWS = { main: 'main', preload: 'preload', page: 'page', build: 'build', start: 'start', output: 'output' } as const
export const electronNoneFound = 'none found'
export const electronHandlers = (count: number): string => counted(count, 'ipcMain handler')
/** What the preload puts on the page's `window`, by the names it gives `contextBridge.exposeInMainWorld`. */
export const electronExposed = (names: readonly string[]): string => names.map((name) => `window.${name}`).join(', ')
export const electronOutBeside = 'dist/ belongs to the desktop build'
export const electronWrote = (files: readonly string[]): string => `Wrote ${files.join(' and ')}`
/** Said of a start init made: package.json has no script that serves the page without starting Electron. */
export const electronStartMade = 'made by init, as no script serves the page alone'
/** What `initChoiceNotNew` names for a folder that holds an Electron app. */
export const initElectronApp = 'an Electron app'
/** Said of the package.json at the root of a workspace that is no project init knows, one of whose packages (`folder`) is an Electron app. */
export const initWorkspaceApp = (folder: string): string =>
  `is the root of a workspace, and its package ${folder} is an Electron app: run orivon-sdk init in ${folder}, the app's own folder, where its ${PROJECT_FILE} goes`
export const initWorkspaceApps = (folders: readonly string[]): string =>
  `is the root of a workspace whose packages ${folders.join(', ')} are Electron apps: run orivon-sdk init in the folder of the one to port`
export const initElectronFlag = (flag: string): string =>
  `--${flag} answers a question init asks of a site, and this folder holds an Electron app, whose block init reads from the app's own files: run init without it, then change the electron block it writes in ${PROJECT_FILE}`

// What to write by hand, for a key init did not find: the third cell of its row.
const byHand = (key: string, why: string): string => `${why}: write electron.${key} in ${PROJECT_FILE} by hand`
/** `named` is not there: the key takes the source it is built from, or `named` itself, which `build` looks for once electron.build has run. */
export const electronMainByHand = (named: string): string =>
  `${byHand('main', `package.json names ${named}, which is not here, and no config init reads says what it is built from`)}, as its source or as ${named} with the command that writes it as electron.build`
export const electronPreloadByHand = (file: string, line: number): string => byHand('preload', `init cannot tell the source of the file ${file}:${String(line)} sets as webPreferences.preload`)
export const electronPageByHand =
  `${byHand('page', 'main loads no page init can read, and no config says which page it writes')}, as the path of the HTML file main's window loads, where electron.build writes it, from the folder that holds ${PROJECT_FILE}`
export const electronPageRemote =
  `${byHand('page', 'main loads an address of the web, and no page of the app')}, if the app has a page of its own`
/** Said of a page that was found, by what tells it. */
export const electronPageScheme = (scheme: string): string => `the file ${scheme}:// answers with`
export const electronPageOnlyFile = 'the one page of the source: check that it is the one main\'s window loads'
export const electronPageUnseen = 'main loads it, but it is not here yet and no config init reads writes it: check it once electron.build has run'
/** `page` is the file the handler of `scheme` names, where it names one. */
export const electronPageOwnScheme = (scheme: string, page: string | undefined): string =>
  `${byHand('page', `main loads its page over ${scheme}://, a scheme it serves itself, which a tab does not serve`)}, as the file ${scheme}:// answers with${page === undefined ? '' : ` (its handler names ${page})`}`
export const electronBuildByHand = (page: string): string => byHand('build', `no script init reads builds ${page}`)
