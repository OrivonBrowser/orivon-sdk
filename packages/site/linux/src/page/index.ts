// What `orivon-sdk/linux` gives a page: `openDisplay`, which loads the display's library from the site's own files. It is
// not bundled into the developer's page, so that the page needs no shim and no Node globals for it.

import type { Display, DisplayOptions } from './display.js'

export type { AppFile } from './app.js'
export type { Display, DisplayOptions, ProgramOptions, Service, ServicePage } from './display.js'
export { PATHS, PROGRAM_ENV, RUNTIME_DIR } from './env.js'

/** Where a site made of a Linux program serves the library. */
export const LIBRARY = '/orivon-linux/library.js'

export async function openDisplay (options?: DisplayOptions): Promise<Display> {
  // Not a written specifier, so that no bundler takes the file in.
  const library = await import(/* @vite-ignore */ /* webpackIgnore: true */ LIBRARY) as { openDisplay: (options?: DisplayOptions) => Promise<Display> }
  return await library.openDisplay(options)
}
