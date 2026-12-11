// What the SDK says while it builds an Electron app for Orivon: the command it runs, the files it bundles, and what it cannot.
import { atLine, counted, shown } from './shared.ts'

/** The parts of an Electron app `orivon.json` names as source, as a sentence calls each. */
const PART = { main: 'the main process', preload: 'the preload', processes: 'a process' } as const
export type ElectronPart = keyof typeof PART

export const electronNoSource = (key: ElectronPart, path: string): string =>
  `electron.${key} names ${shown(path)} as ${PART[key]}, and there is no such file: paths start at the folder that holds orivon.json`
export const electronPageOutside = (page: string, folder: string): string =>
  `electron.page lists ${shown(page)}, which is not in ${shown(folder === '' ? '.' : folder)}, the folder of the first page: that folder is the site, so every page of the app is a file of it`
/** `build` is the command of `electron.build`, when the app has one. */
export const electronNoPage = (page: string, build: string | undefined): string =>
  `electron.page names ${shown(page)}, and there is no such file${build === undefined ? ': name the page as the app has it, or the command that builds it as electron.build' : ` after ${shown(build)} ran: name the page where that command writes it`}`
export const electronPageNotText = 'is not valid UTF-8 text, so its scripts cannot be held until the main process has run: save the page as UTF-8'
export const electronPageBase = (line: number): string =>
  `${atLine(line)}: the <base> of this page leads outside the site, so the script that starts the main process cannot be placed in it: take the <base> out, or point it at a folder of the site`

export const electronBuildFailed = (command: string, status: number): string => `electron.build ${shown(command)} exited with ${String(status)}, so the app was not built: fix what it printed above`
export const electronBuildSignal = (command: string, signal: string): string => `electron.build ${shown(command)} was ended by ${signal}, so the app was not built`
export const electronBuildNotStarted = (command: string, reason: string): string => `electron.build ${shown(command)} could not be started: ${reason}`

export const electronShimNoBoot = (folder: string): string =>
  `the @orivon/shim at ${shown(folder)} has no Electron boot (its electron/boot and electron/runtime scripts), so an Electron app cannot be built with it: install the version this SDK names`
/** Said at the first file of the project's own that imports `electron`, in a site with no main process. */
export const electronShimNoIdentity = (folder: string): string =>
  `this imports electron, and the @orivon/shim at ${shown(folder)} has no identity script (its electron/identity), so the pages are not told that they run in Electron (process.versions.electron, the user agent): install the version this SDK names`
export const electronShimNoProcessRuntime = (folder: string): string =>
  `electron.processes lists a process, and the @orivon/shim at ${shown(folder)} has no script a process starts from (its electron/utility-process), so the app runs until it starts one: install the version this SDK names`
/** A module a package of `node_modules` loads and no bundle can hold; `kind` is the bundler's own name for which. */
export const electronStandIn = (kind: 'builtin' | 'addon', name: string): string =>
  kind === 'builtin'
    ? `${shown(name)} is a Node module the shim has none for: the package that loads it was given one that throws when it is required, so the app runs until it needs it`
    : `${shown(name)} is a native addon, which no bundle holds: the package that loads it was given a module that throws when it is required, so the app runs until it needs it`
export const electronNotBuilt = (problems: number): string => `the Electron app was not built: ${counted(problems, 'problem')}, each said above`
/** What was put behind the boot: how many pages wait for it, whether there is a preload, and how many processes. */
export const electronAssembled = (pages: number, preload: boolean, processes: number): string => {
  const parts = ['the main process', ...(preload ? ['the preload'] : []), ...(processes === 0 ? [] : [`${String(processes)} ${processes === 1 ? 'process' : 'processes'}`])]
  const bundled = parts.length === 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1) ?? ''}`
  return `Bundled ${bundled}: ${counted(pages, 'page')} ${pages === 1 ? 'starts' : 'start'} once the main process has run`
}
export const electronChanged = 'a file of the project changed: the app was built again, and the open pages reload'
export const electronWatchFailed = (folder: string, reason: string): string => `cannot watch ${shown(folder)} (${reason}): the app is served as it is now, and an edit needs start run again`

/** What `start` says of an app's own dev server for its page (`electron.start`). */
export const electronTopStart = 'start is the dev server of a site: the command that serves an Electron app\'s page alone goes in electron.start, and start reads the address it prints'
export const electronStartWaiting = (command: string, address: string | undefined): string =>
  address === undefined
    ? `Still waiting for electron.start ${shown(command)} to print the address it serves at (an http:// address on localhost or 127.0.0.1): it is still running, and a first start can take a while. Ctrl+C stops.`
    : `Still waiting for electron.start ${shown(command)} to answer at ${shown(address)}, the address it printed. Ctrl+C stops.`
export const electronStartEnded = (command: string, code: number): string =>
  `electron.start ${shown(command)} exited with ${String(code)} before it printed the address it serves at: fix what it printed above, then run start again`
export const electronStartSignal = (command: string, signal: string): string => `electron.start ${shown(command)} was ended by ${signal} before it printed the address it serves at`
/** `ended` is the code the command exited with, or the signal that ended it. */
export const electronStartGone = (command: string, ended: number | string): string =>
  `electron.start ${shown(command)} ${typeof ended === 'number' ? `exited with ${String(ended)}` : `was ended by ${ended}`}, so the pages are not served: run start again`
export const electronStartNotStarted = (command: string, reason: string): string => `electron.start ${shown(command)} could not be started: ${reason}`
export const electronStartHttps = (command: string, address: string): string =>
  `electron.start ${shown(command)} serves at ${shown(address)}, and start puts its proxy in front of a dev server that answers over http: serve the page over http`
/** `answered` is the status the dev server answered with, or why it could not be asked. */
export const electronStartNoPage = (page: string, address: string, answered: number | string): string =>
  `electron.page names ${shown(page)}, and the dev server electron.start started answers ${shown(address)} ${typeof answered === 'number' ? `with ${String(answered)}` : `with nothing (${answered})`}, not with the page: name the page by the path the dev server serves it at, from the folder of the first page`
export const electronStartChanged = 'a file the main process, the preload or a process is made from changed: they were bundled again, and the open pages reload'
