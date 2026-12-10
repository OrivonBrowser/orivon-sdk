// What `start` prints: the line that says the Web3site is ready, and what stops it.

/** The one line that says the site is served: alone on its line, with the address to open. */
export const startReady = (address: string): string => `Web3site ready: open ${address} in Orivon`
export const startFlagNotHere = (flag: string): string => `${flag} is for a project whose own command starts the dev server (start.command in orivon.json): this project is started through its framework`
export const startWatchFailed = (reason: string): string => `cannot watch the project folder, so an edit changes the manifest only at the next start: ${reason}`
