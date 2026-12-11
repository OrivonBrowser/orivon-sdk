// What `start` prints: the line that says the Web3site is ready, what stops it, and the line for a site that starts or stops to wait for its permissions.

/** The one line that says the site is served: alone on its line, with the address to open. */
export const startReady = (address: string): string => `Web3site ready: open ${address} in Orivon`
/** `how` a project that has no command of its own is started: through its framework, or as an Electron app, from its `electron` block. */
export const startFlagNotHere = (flag: string, how: 'framework' | 'electron' = 'framework'): string =>
  `${flag} is for a project whose own command starts the dev server (start.command in orivon.json): ${how === 'electron' ? 'this Electron app is started from its electron block' : 'this project is started through its framework'}`
export const startWatchFailed = (reason: string): string => `cannot watch the project folder, so an edit changes the manifest only at the next start: ${reason}`
/** The same for a project whose own command is its dev server: its file is read at every page, so only what the watch is for is lost. */
export const startWatchFailedWait = (reason: string): string => `cannot watch the project folder, so a page that waits for its permissions does not load again by itself when orivon.json changes: ${reason}`
/** Said once when an edit makes the site one whose code needs its permissions before it runs (`waitsForGrant`), and once when an edit ends that: never at a load. */
export const startWaits = 'the site now waits for its permissions: from the next load each page is held in Orivon until the person has answered, and no code of the site runs before that'
export const startWaitsNoMore = 'the site no longer waits for its permissions: its pages run as they load, and a page that was waiting loads again'
