// What the adapters say while they start or build a framework's project.
import { shown } from './shared.ts'

/** The shim's own sentence for a Node built-in it has no module for, as its bundler plugin says it. */
export const adaptersUnmapped = (specifier: string): string => `'${specifier}' is a Node builtin the Orivon shim has no module for`
export const adaptersShimNotBuilt = (folder: string): string => `the shim at ${shown(folder)} has no compiled modules (no dist/aliases.json): install a version of @orivon/shim that ships them, or run its build`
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
export const adaptersNextNotWrapped = 'the configuration is not passed through withOrivon, which sends a page\'s Node and Electron imports to the shim: import { withOrivon } from \'orivon-sdk/next\' and write export default withOrivon(nextConfig)'
export const adaptersNextNoExport = 'does not set output: \'export\', so next build writes no static site: a Web3site is files, with no server of its own'
export const adaptersNextNoCommit = 'generateBuildId reads the commit with git rev-parse HEAD, and this folder has none: run git init, commit once, then build again'
export const adaptersNextNothingWritten = (folder: string): string => `it ended well and wrote no static export to ${shown(folder)}`
export const adaptersEnded = (code: number): string => `it ended with code ${String(code)}`
export const adaptersSignalled = (signal: string): string => `it was ended by ${signal}`
/** Said once, after ten seconds with no answer, while the dev server the adapter started still runs. */
export const adaptersStillStarting = (tool: string, address: string): string => `Still waiting for ${tool} to answer at ${address}: it is still running, and a first start can take a while. Ctrl+C stops.`
