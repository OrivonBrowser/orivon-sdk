// What the SDK says while it builds an Electron app for Orivon: the command it runs, the files it bundles, and what it cannot.
import { atLine, counted, shown, sizeOf } from './shared.ts'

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
  `the orivon-shim at ${shown(folder)} has no Electron boot (its electron/boot and electron/runtime scripts), so an Electron app cannot be built with it: install the version this SDK names`
/** Said at the first file of the project's own that imports `electron`, in a site with no main process. */
export const electronShimNoIdentity = (folder: string): string =>
  `this imports electron, and the orivon-shim at ${shown(folder)} has no identity script (its electron/identity), so the pages are not told that they run in Electron (process.versions.electron, the user agent): install the version this SDK names`
export const electronShimNoProcessRuntime = (folder: string): string =>
  `electron.processes lists a process, and the orivon-shim at ${shown(folder)} has no script a process starts from (its electron/utility-process), so the app runs until it starts one: install the version this SDK names`
export const electronShimNoProgramKernel = (folder: string): string =>
  `a plugin gives a program to start while the page loads, and the orivon-shim at ${shown(folder)} has no script to start it from (its electron/program-kernel), so it starts when the app asks: install the version this SDK names`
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

/** A process that holds the SQLite engine, in an app whose `orivon.json` does not ask for cross-origin isolation. */
export const electronProcessIsolation = (path: string): string =>
  `electron.processes lists ${shown(path)}, which holds the SQLite engine, and orivon.json does not set "crossOriginIsolated": true: a process opens a database file, or reads a file synchronously, only in an app that sets it, so set it in orivon.json if this one does (a build never sets it for you)`

/** Said of an entry of `electron.files`, as `orivon.json` writes it. */
export const electronFilesOutside = (entry: string): string =>
  `electron.files lists ${shown(entry)}, which leads outside the folder that holds orivon.json: the app's files are packed from that folder, so list a path inside it`
/** `build` is the command of `electron.build`, when the app has one. */
export const electronFilesMissing = (entry: string, build?: string): string =>
  `electron.files lists ${shown(entry)}, and there is no such file or folder${build === undefined ? '' : ` after ${shown(build)} ran`}: paths start at the folder that holds orivon.json`
export const electronFilesOwn = (entry: string, folder: string): string =>
  `electron.files lists ${shown(entry)}, which is in ${shown(folder)}, a folder orivon-sdk writes itself: list the app's own files`
/** Said of a file found under an entry of `electron.files`, by its path. */
export const electronFilesLink = 'is a symbolic link, which electron.files does not follow: list the file or folder it points to'
export const electronFilesSpecial = 'is neither a file nor a folder, so electron.files cannot pack it'
export const electronFilesName = 'has a backslash in its name, which a packed path cannot hold, since the app reads it by a path of / separators: rename it'
export const electronFilesUnreadable = (reason: string): string => `cannot be read, so electron.files cannot pack it: ${reason}`

/** Said at the line that reads them, of the files packed though electron.files does not list them. */
export const electronReadPacked = (paths: readonly string[]): string =>
  `reads ${paths.length > 4 ? `${paths.slice(0, 3).map(shown).join(', ')} and ${String(paths.length - 3)} more` : paths.map(shown).join(', ')}, packed as if electron.files listed ${paths.length === 1 ? 'it' : 'them'}`
export const electronReadMissing = (path: string): string =>
  `reads ${shown(path)} from the app's folder, and there is no such file, so that read fails: write the file in electron.build, or list what writes it in electron.files`
export const electronReadUnknown = (folder: string): string =>
  `reads a file of ${shown(folder)} whose name the code works out as it runs, so none is packed for it: add "${folder}" to electron.files in orivon.json`
const WHY: Readonly<Record<string, string>> = {
  dotfile: 'it is a dotfile',
  key: 'its name is that of a key',
  settings: 'its name is that of settings or secrets kept to one machine',
  data: 'its name is that of a database, a log or a copy',
  secret: 'a key or a token is written in it',
  ignored: 'git ignores it, and the build of the app did not write it',
  unpackaged: 'the code reads it only where the app is not packaged',
  link: 'it is reached through a link',
  unreadable: 'it could not be read'
}
export const electronReadPrivate = (path: string, why: string): string =>
  `reads ${shown(path)}, which orivon-sdk does not pack by itself, since anybody can read a site: ${WHY[why] ?? why}; in Orivon that read finds no file. If it is meant to be public, list it in electron.files`
export const electronReadNoFs = (paths: readonly string[]): string =>
  `reads ${paths.length > 4 ? `${paths.slice(0, 3).map(shown).join(', ')} and ${String(paths.length - 3)} more` : paths.map(shown).join(', ')}, not packed, since the manifest declares no fs permission: add "fs": {} to capabilities in orivon.json`
export const electronPackageCopied = (left: readonly string[]): string =>
  `packed as a copy that holds what an installed app has; left out: ${left.join(', ')}`
/** `largest` is the folders that hold most of the bytes, the largest first. */
export const electronReadTooMany = (files: number, bytes: number, largest: readonly (readonly [string, { files: number, bytes: number }])[]): string =>
  `the code reads ${counted(files, 'file')}, ${sizeOf(bytes)}, more than is packed by itself (800 files, 32 MiB), so none of them is: list what the app needs in electron.files. The largest: ${largest.map(([folder, row]) => `${folder} (${counted(row.files, 'file')}, ${sizeOf(row.bytes)})`).join(', ')}`
export const electronReadFailed = (reason: string): string => `could not look for the files the code reads (${reason}): list them in electron.files`
/** A `utilityProcess.fork` of main, the preload or a process whose file `electron.processes` does not list; `path` is the file as the app sees it, from the folder that holds orivon.json. */
export const electronUnlistedFork = (path: string): string =>
  `starts ${shown(path)} as a process, which electron.processes does not list, so in Orivon that start throws an error that names it: add its source file to electron.processes in orivon.json, by its path from the folder that holds the file`
/** A `utilityProcess.fork` whose path the code builds as it runs, in an app whose `electron.processes` lists none. */
export const electronForkUnread = 'starts a process by a path that detection cannot read, and electron.processes lists none, so in Orivon that start throws an error that names it: add each file the app starts to electron.processes in orivon.json'
/** The line of a build that packs files: how many, how large, in how many parts. */
export const electronFilesPacked = (files: number, bytes: number, parts: number, listed = true): string =>
  `${listed ? 'electron.files' : "the app's own files"}: ${counted(files, 'file')}, ${sizeOf(bytes)} in ${counted(parts, 'part')}, written under the app's folder at its first start`
/** A first start that writes for long: `perSecond` is how many files the boot writes in a second. */
export const electronFilesSlow = (files: number, perSecond: number): string =>
  `the first start writes the ${String(files)} files of electron.files at about ${String(perSecond)} a second, so the main process waits about ${String(Math.ceil(files / perSecond))} seconds before it runs: list only the files the app reads by path`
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
export const electronStartFilesChanged = 'a file electron.files lists changed: the files were packed again, and the open pages reload'

/** The two parts whose source the app's own bundler config speaks for, as a sentence calls each. */
const SIDE = { main: 'the main process', preload: 'the preload' } as const
export type HarvestPart = keyof typeof SIDE
/** How much of a replaced value one line shows. */
const VALUE_SHOWN = 120
const cut = (value: string): string => (value.length > VALUE_SHOWN ? `${value.slice(0, VALUE_SHOWN)}...(${String(value.length)} chars)` : value)
const AS_THE_BUILD = "as this config has the app's own build do"
/** Said at the app's own bundler config, once for each value read from it: `value` is the code the name is replaced by. */
export const electronHarvestDefine = (part: HarvestPart, name: string, value: string): string => `${SIDE[part]} is bundled with ${name} replaced by ${cut(value)}, ${AS_THE_BUILD}`
/** A value Vite reads from a file of variables: said by the file, since a line of a terminal is no place for what it holds. */
export const electronHarvestEnvFile = (part: HarvestPart, name: string, file: string): string => `${SIDE[part]} is bundled with ${name} replaced by its value in ${file}, as Vite does`
export const electronHarvestAlias = (part: HarvestPart, name: string, target: string): string => `${SIDE[part]} is bundled with ${shown(name)} resolved to ${shown(target)}, ${AS_THE_BUILD}`
export const electronHarvestIgnored = (part: HarvestPart, name: string): string => `${SIDE[part]} is bundled with ${shown(name)} as an empty module, ${AS_THE_BUILD}`
export const electronHarvestOwned = (part: HarvestPart, names: readonly string[]): string =>
  `this config replaces ${names.join(', ')} in ${SIDE[part]}: ${names.length === 1 ? 'it is' : 'they are'} left to the SDK, which bundles NODE_ENV as "production" and has the tab answer the rest when the app runs`
/** Why a value of a config is not one the SDK's bundler takes a setting for. */
export const HARVEST_UNREAD = {
  code: 'code that is more than a value or a name',
  function: 'a function, which makes the value when the app is built',
  name: 'a name that is more than names joined by dots',
  made: 'a value made when the app is built'
} as const
export const electronHarvestUnread = (part: HarvestPart, name: string, why: string): string =>
  `this config replaces ${name} in ${SIDE[part]} with ${why}: the SDK's bundler takes no setting for it, so ${name} is bundled as written`
export const electronHarvestAliasUnread = (part: HarvestPart, name: string): string =>
  `this config resolves ${shown(name)} in ${SIDE[part]} in a way the SDK's bundler takes no setting for (a pattern, a path that is not absolute, or a name it refuses): an import of it is resolved as written`
const UNHARVESTED = "the main process and the preload were bundled without what the app's own build replaces, so a name this config defines is left as written"
export const electronHarvestFailed = (reason: string): string => `this config could not be read (${reason}): ${UNHARVESTED}`
export const electronHarvestEnded = (status: number | string): string => `this config ended the process it was read in (${typeof status === 'number' ? `exit ${String(status)}` : status}): ${UNHARVESTED}`
export const electronHarvestTimeout = (milliseconds: number): string => `this config did not answer in ${String(milliseconds / 1000)} s and was ended: ${UNHARVESTED}`
export const electronHarvestNotStarted = (reason: string): string => `no process could be started to read this config in (${reason}): ${UNHARVESTED}`

/** Said at the first place the source reads the name. */
export const electronFreeName = (name: string): string =>
  `${name} is declared nowhere, and neither a page nor Node has a global of that name: it is bundled as globalThis.${name}, which reads undefined where the plain name would stop the app (a value the app's own build writes into its built file is not written here)`
/** Said at the line that asks the loader; `loader` is the package asked. */
export const electronAddonLoader = (loader: string): string =>
  `this asks ${shown(loader)} for a native addon, which no bundle holds: it was given a loader that throws when it is asked, so the app runs until it needs the addon`
/** Said at the line that loads the addon; `package_` is the one of JavaScript that answers. */
export const electronAddonInJavaScript = (addon: string, package_: string): string =>
  `this loads ${shown(addon)}, a native addon, which no bundle holds: ${package_}, which is installed, answers in its place, as sodium-universal has it in a browser. It is slower, and it lacks some of the addon's functions, which are then undefined: a plugin that gives the addon as WebAssembly has them all`
/** Said in its place where that load would stop the app as it starts. */
export const electronAddonStubbed = (loader: string): string =>
  `this asks ${shown(loader)} for a native addon as the app starts, which no bundle holds: it was given a stub, so the package loads and the first call of the addon throws`
/** What that loader or stub throws in the app, followed by what it was asked for. */
export const electronAddonAsked = 'a native addon was asked for, which a bundle does not hold'
/** Said at the first of the files. */
export const electronInflated = (count: number): string =>
  `${counted(count, 'file')} of the page folder ${count === 1 ? 'is' : 'are'} kept compressed (.br or .gz) with no plain copy beside ${count === 1 ? 'it' : 'them'}, for the main process to inflate in its scheme handler: in a tab the page fetches a file itself, so the site holds ${count === 1 ? 'it' : 'each one'} inflated, under its own name`
export const electronNotInflated = (count: number): string =>
  `${counted(count, 'file')} named as compressed could not be inflated, and ${count === 1 ? 'is' : 'are'} shipped as ${count === 1 ? 'it is' : 'they are'}`
/** Said of a page whose own policy admits a scheme the app serves, or the files of its computer, by the page's path. */
export const schemePagePolicy = (line: number, added: readonly string[]): string =>
  `line ${String(line)}: what the policy of this meta element admits by a scheme of the app's own or by file: reaches a page in Orivon at other addresses, so the built page's allows ${added.map((one) => `"${one}"`).join(', ')} as well`
/** Said of a `.wasm` file the SDK's parser of WebAssembly refuses; `reason` is what it said. */
export const electronWasmUnread = (reason: string): string =>
  `this is no WebAssembly that can be read (${reason}): what imports it was given a module that throws, so the app runs until it needs it`
/** What that module throws in the app. */
export const electronWasmThrows = (file: string): string => `${file} is no WebAssembly that can be read`
export const electronGlobNoVite = 'import.meta.glob is Vite\'s, and no vite is installed that this file can import: install the project\'s dependencies, or list the files by hand'
export const electronGlobViteBroken = (reason: string): string => `import.meta.glob is Vite's, and the project's vite could not be used (${shown(reason)}): install the project's dependencies again, or list the files by hand`
export const electronGlobUnwritten = 'Vite wrote nothing for it'
export const electronGlobQuery = (query: string): string => `the query ${shown(query)} is not carried: ?raw is the one that is`
export const electronGlobRefused = (reason: string): string => `this import.meta.glob could not be replaced by its files (${reason})`
/** Said of a page whose own policy was widened for the WebAssembly the app's parts import, by the page's line. */
export const electronWasmPagePolicy = (line: number, added: readonly string[]): string =>
  `line ${String(line)}: the policy of this meta element binds the main process too, which is the page in Orivon, and it imports WebAssembly, so the built page's allows ${added.map((one) => `"${one}"`).join(' and ')} as well`
