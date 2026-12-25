// What is said of the plugins while `start` runs, of a plugin's files, and of an import a plugin replaces where the bundler
// that makes the page does not.

export const PLUGINS_KEPT = 'a plugin failed: the page and its manifest stay as they were'
export const PLUGINS_START_AGAIN = "the plugins changed what an import leads to, and the dev server reads that only when it starts: stop start and run it again"
export const pluginDotName = (path: string): string => `gave a file below a name that starts with a dot, '${path}', which an installed site would lack`
export const replacedNeedsLine = (plugin: string, name: string): string =>
  `${plugin} replaces '${name}', and the bundler that makes this page does not: the real package is in the site. Add the orivon() line of orivon-sdk to the bundler's config`
export const replacedNotByTurbopack = (plugin: string, name: string): string =>
  `${plugin} replaces '${name}', which Turbopack cannot be given: the real package is in the site. Build with next build --webpack`
