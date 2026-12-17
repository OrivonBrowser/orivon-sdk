// What `dev` prints: the steps in the browser, and the recipe for an Orivon that cannot load a folder.
import { shown } from './shared.ts'
import { ORIVON_ADD_FOLDER, ORIVON_CARD_HASH_LABEL, ORIVON_RELOAD, ORIVON_SETTING, ORIVON_SETTING_PATH, ORIVON_UNPACKED_VIEW } from './folder.ts'

export const devHash = (bundleHash: string): string => `${ORIVON_CARD_HASH_LABEL} ${bundleHash}`
export const devSteps = (site: string): string[] => [
  `In Orivon: ${ORIVON_SETTING_PATH}, turn on "${ORIVON_SETTING}" (once).`,
  `Then ${ORIVON_UNPACKED_VIEW} > ${ORIVON_ADD_FOLDER} and choose ${site}.`,
  `The card's line "${ORIVON_CARD_HASH_LABEL} sha256:..." must show the hash above; after an edit here, press ${ORIVON_RELOAD} there.`,
  'A code you define yourself must end in @ the host the card shows while the folder is loaded; set it to your site\'s host before you publish.'
]
export const devNoUnpacked = (target: string, released: boolean): string => released
  ? `${target} has no Unpacked integrations, so it cannot load a folder: run Orivon from source with the recipe below instead.`
  : `${target} is no release, and no released Orivon runs integrations yet: run Orivon from source with the recipe below to load a folder.`
export const ORIVON_REPOSITORY = 'https://github.com/OrivonBrowser/orivon-mvp'
export const ORIVON_PORTS_REPOSITORY = 'https://github.com/OrivonBrowser/orivon-ports'
/** The folder of the ports clone's `apps/<id>/` that holds the copy of the site; the recipe names it and the steps say where to copy. */
export const RECIPE_SITE = 'site'
export const devFromSource = (id: string, site: string): string[] => [
  `1. Clone ${ORIVON_REPOSITORY} and run npm ci there.`,
  `2. In a clone of ${ORIVON_PORTS_REPOSITORY}, save the recipe as apps/${id}/recipe.json, copy ${site} to apps/${id}/${RECIPE_SITE}/ (a copy, never a link: the ports tool writes into that folder), and run: node src/cli.ts run ${id}`,
  `3. In the Orivon clone, start the browser with ORIVON_ETH_NAMES_FILE set to the out/names.json of the ports clone, run npm run dev, and open ${id}.eth.`,
  `4. After an edit, copy ${site} to apps/${id}/${RECIPE_SITE}/ again and run the command of step 2 again.`
]
export const devWatching = (site: string): string => `Watching ${site}; press Ctrl-C to stop.`
export const devNoPackageName = 'id is not a package name, so there is no last label to name the recipe after'
export const devNoPort = 'no free port between 8900 and 8999 for the recipe'
export const devWatchFailed = (reason: string): string => `cannot watch the site folder: ${reason}`
/** The command that serves a site folder on this computer alone, and the address it answers at: what `dev` says to a site and a site template's README repeats. */
export const devServeCommand = (folder: string, port: number): string => `python3 -m http.server ${String(port)} --bind 127.0.0.1 --directory ${folder}`
export const devServeAddress = (port: number): string => `http://127.0.0.1:${String(port)}/`
/** What `dev` says in a project with no build whose manifest declares no integration: a site is opened from an address on this computer, so it is served, and Orivon asks once. */
export const devSiteFolder = (folder: string, port: number): string =>
  `this Web3site has no integration to load: serve ${folder} from this computer with any static file server, for instance ${devServeCommand(folder, port)}, and open ${devServeAddress(port)} in Orivon, which asks once and lets the page use what its manifest declares until Orivon closes`

/** What `dev` says in a project with a build: the command it starts and where the dev server answers; then the ready line every framework prints (`startReady`) and what Ctrl+C ends (`devStops`). */
export const devStarting = (command: string): string => `Starting your dev server: ${command}`
export const devAnswersAt = (url: string): string => `Your dev server answers at ${url}`
/** What Ctrl+C ends, on the line after the ready line (`startReady`): the proxy and the dev server `dev` started, or the proxy alone. */
export const devStops = (started: boolean): string => (started ? 'Ctrl+C stops this proxy and your dev server.' : 'Ctrl+C stops this proxy and leaves your dev server running.')
/** Said once, after ten seconds with no answer, with `--no-run`: where it waits, and that `start.url` is what names that address. */
export const devWaiting = (url: string): string =>
  `Still waiting for a dev server at ${url}: start.url in orivon.json names that address, so your dev server must answer there, or start.url must name where it does. Ctrl+C stops.`
/** Said once, after ten seconds with no answer, while the command `dev` started (`start.command`) still runs: it waits for that command, and `start.url` is only what to change if the command serves elsewhere. */
export const devWaitingForCommand = (command: string, url: string): string =>
  `Still waiting for start.command ${shown(command)} to listen at ${url}: it is still running, and a first start can take a while. If it serves at another address, set start.url in orivon.json to that address. Ctrl+C stops.`
export const devServerEnded = (code: number): string => `Your dev server exited with ${String(code)}, so the proxy is closed.`
export const devServerSignalled = (signal: string): string => `Your dev server was ended by ${signal}, so the proxy is closed.`

/** What stops `dev` in a project with a build. */
export const devNoDevSection = 'orivon.json has a build and no start: add start.command, the command that starts your dev server, and start.url, the address it answers at (orivon-sdk init writes both for the framework it detects); orivon-sdk build and then orivon-sdk preview need no dev server'
export const devPortInUse = (port: number): string =>
  `port ${String(port)} on 127.0.0.1 is in use, so nothing was started: stop what holds it, or set port in orivon.json to another (Orivon keeps a site's grant for its address, so a changed port asks again)`
/** What stops `dev` when something already answers at `start.url` and the dev server is to be started: it would move to another port, and the proxy would serve what answers there as the site. */
export const devAddressTaken = (url: string): string =>
  `something already answers at ${url}, so nothing was started: stop it, or run orivon-sdk dev --no-run when it is your own dev server (a dev server started now would move to another port, and the proxy would serve what already answers there as your site)`
export const devListenFailed = (port: number, reason: string): string => `cannot listen on 127.0.0.1:${String(port)}: ${reason}`
export const devServerNotStarted = (command: string, reason: string): string => `start.command ${shown(command)} could not be started: ${reason}`
export const devServerEndedFirst = (command: string, code: number, url: string): string =>
  `start.command ${shown(command)} exited with ${String(code)} before anything answered at ${url}: fix what it printed above, then run orivon-sdk dev again`
export const devServerSignalledFirst = (command: string, signal: string, url: string): string =>
  `start.command ${shown(command)} was ended by ${signal} before anything answered at ${url}: run orivon-sdk dev again`
export const devFlagWithBuild = (flag: string): string => `${flag} is for a project with no build, whose folder dev loads in Orivon: a project with a build runs its dev server instead`
export const devFlagNeedsBuild = (flag: string): string => `${flag} is for a project with a build, whose dev server dev starts: this project has none`
export const devFlagNeedsSite = (flag: string): string => `${flag} is for a project start builds or serves from its source, which has a support report: this folder is loaded as it is`
