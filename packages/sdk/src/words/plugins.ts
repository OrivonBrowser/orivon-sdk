// What `build` says of a page script a project's own command wrote with a Node built-in still in it: the config of the bundler that
// wrote it lacks the SDK's plugin, so each sentence ends with the line that adds it.

/** A bundler whose config takes the SDK's plugin. */
export type PageBundler = 'vite' | 'webpack' | 'esbuild' | 'next'

const PLUGIN_LINES: Readonly<Record<PageBundler, string>> = {
  vite: "add the plugin to vite.config: import { orivon } from 'orivon-sdk/vite', and plugins: [orivon()]",
  webpack: "add the plugin to webpack.config: import { orivon } from 'orivon-sdk/webpack', and plugins: [orivon()]",
  esbuild: "add the plugin to the options of the esbuild build: import { orivon } from 'orivon-sdk/esbuild', and plugins: [orivon()]",
  next: "wrap the config next.config exports: import { withOrivon } from 'orivon-sdk/next', and export default withOrivon(nextConfig)"
}
const ANY_PLUGIN = "add the plugin of the bundler that wrote it: orivon() from orivon-sdk/vite, orivon-sdk/webpack or orivon-sdk/esbuild in its plugins, or withOrivon() from orivon-sdk/next around the config next.config exports"

const lineOf = (bundler: PageBundler | undefined): string => (bundler === undefined ? ANY_PLUGIN : PLUGIN_LINES[bundler])
const STAND_INS: Readonly<Record<PageBundler, string>> = { vite: "Vite's", webpack: "webpack's", esbuild: "esbuild's", next: "Next's" }

/** A static import of a built-in: the script does not load. */
export const buildBuiltinImported = (name: string, bundler: PageBundler | undefined): string =>
  `this page script imports '${name}', a Node module no page has, so it does not load: ${lineOf(bundler)}`
/** A `require()` or an `import()` of a built-in: the script throws where the call runs. */
export const buildBuiltinCalled = (name: string, bundler: PageBundler | undefined): string =>
  `this page script loads '${name}' with a call no page answers, so it throws where that call runs: ${lineOf(bundler)}`
/** A bundler's empty stand-in for a built-in, `name` where the script says which. */
export const buildBuiltinStandIn = (name: string | undefined, bundler: PageBundler | undefined): string =>
  `this page script holds ${bundler === undefined ? "a bundler's" : STAND_INS[bundler]} empty stand-in in place of ${name === undefined ? 'a Node module' : `'${name}'`}, where the shim's module would work: ${lineOf(bundler)}`
