// What the adapters say while they start or build a framework's project.
import { shown } from './shared.ts'

/** The shim's own sentence for a Node built-in it has no module for, as its bundler plugin says it. */
export const adaptersUnmapped = (specifier: string): string => `'${specifier}' is a Node builtin the Orivon shim has no module for`
export const adaptersShimNotBuilt = (folder: string): string => `the shim at ${shown(folder)} has no compiled modules (no dist/aliases.json): install a version of orivon-shim that ships them, or run its build`
export const adaptersNoVite = 'this project is built with Vite, and vite is not installed in it: run npm install here, or add "build" and "start" commands to orivon.json'
export const adaptersViteUnreadable = (reason: string): string => `the vite installed in this project could not be loaded: ${reason}`
export const adaptersBuilding = (tool: string, version: string): string => `> ${tool} ${version} build`
const FEWER = {
  css: 'one style sheet for a site of one page',
  assets: 'a file under 16 KiB put into what loads it',
  chunks: 'the shim\'s modules a page loads later in one chunk'
} as const
/** A setting of the project's Vite configuration that the adapter would otherwise set so that the build writes fewer files. */
export const adaptersViteKept = (option: string, what: keyof typeof FEWER): string => `kept ${option} as your Vite configuration sets it, in place of ${FEWER[what]}`
export const adaptersFailed = (tool: string, reason: string): string => `${tool} stopped: ${reason}`
export const adaptersNoAddress = (tool: string): string => `${tool} started and names no port it listens on`
export const adaptersNoCommand = (key: string): string => `orivon.json names no ${key} command for this project, and its framework has none the SDK runs`
export const adaptersNoNext = 'this project is built with Next.js, and next is not installed in it: run npm install here, or add "build" and "start" commands to orivon.json'
/** Where `withOrivon` is imported from in a configuration. */
const NEXT_PLUGIN = 'orivon-sdk/next'
/** A configuration that does not pass through `withOrivon`: the export that does, and the import that brings it, as CommonJS or an ES module writes them. */
export const adaptersNextWrap = (exported: string, commonJs: boolean): string => {
  const [line, imported] = commonJs
    ? [`module.exports = withOrivon(${exported})`, `const { withOrivon } = require('${NEXT_PLUGIN}')`]
    : [`export default withOrivon(${exported})`, `import { withOrivon } from '${NEXT_PLUGIN}'`]
  return `add withOrivon(...) around the export, which sends a page's Node and Electron imports to the shim: ${line}, with ${imported} at the top`
}
export const adaptersNextNotWrapped = adaptersNextWrap('nextConfig', false)
const STATIC = 'so next build writes a static site: a Web3site is files, with no server of its own'
export const adaptersNextNoExport = `add output: 'export' to the configuration, ${STATIC}`
/** A configuration whose `output` is `written`, another than `'export'`. */
export const adaptersNextOtherOutput = (written: string): string => `set output: 'export' in place of ${written}, ${STATIC}`
/** A setting of the configuration Next.js refuses in a static export: `cacheComponents` stops the export, and `partialPrefetching` stops Next.js without it. */
export const adaptersNextRemove = (key: 'cacheComponents' | 'partialPrefetching'): string => key === 'cacheComponents'
  ? 'remove cacheComponents: true, which Next.js does not support with output: \'export\': the build stops at the export'
  : 'remove partialPrefetching: true, which Next.js refuses without cacheComponents'
/** A project whose configuration, `config`, imports `withOrivon` from a package that package.json does not name and the project does not have. */
export const adaptersNextNoSdk = (version: string, config: string): string => `add "orivon-sdk": "${version}" to devDependencies and install it: ${config} imports withOrivon from ${NEXT_PLUGIN}`
/** Said after a build of a configuration that sets `trailingSlash: false`, which `withOrivon` keeps in place of `true`: what a route is then, and where Orivon opens it. */
export const adaptersNextFlat = 'kept trailingSlash: false as your Next.js configuration sets it, in place of trailingSlash: true: a route is the file about.html, which Orivon opens at /about.html, and shows the first page at /about'
export const adaptersNextNoCommit = 'generateBuildId reads the commit with git rev-parse HEAD, and this folder has none: run git init, commit once, then build again'
export const adaptersNextNothingWritten = (folder: string): string => `it ended well and wrote no static export to ${shown(folder)}`
export const adaptersEnded = (code: number): string => `it ended with code ${String(code)}`
export const adaptersSignalled = (signal: string): string => `it was ended by ${signal}`
/** Said once, after ten seconds with no answer, while the dev server the adapter started still runs. */
export const adaptersStillStarting = (tool: string, address: string): string => `Still waiting for ${tool} to answer at ${address}: it is still running, and a first start can take a while. Ctrl+C stops.`

// What Turbopack cannot be told of a plugin's replaced import: it takes an alias for the whole app and reads no file outside the project.
export const turbopackOutside = (plugin: string, name: string): string =>
  `${plugin} replaces '${name}' with a module outside the project, which Turbopack does not read, so a Turbopack build keeps the package: build with next build --webpack`
export const turbopackWraps = (plugin: string, name: string): string =>
  `${plugin} replaces '${name}' with a module that loads '${name}' itself, which Turbopack cannot tell apart, so a Turbopack build keeps the package: build with next build --webpack`
export const pluginShimName = (name: string): string => `replaces the import '${name}', which the Orivon shim answers itself: a plugin replaces an npm package`
