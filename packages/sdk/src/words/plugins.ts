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

/** A framework that runs its own Vite, whose configuration the SDK's plugin line is asked of. */
export type PluginFramework = 'sveltekit' | 'nuxt' | 'astro' | 'react-router'

const LINE_OF_FRAMEWORK: Readonly<Record<PluginFramework, string>> = {
  sveltekit: "import { orivon } from 'orivon-sdk/vite' and put orivon() in the plugins of the config, before sveltekit()",
  nuxt: "import { orivon } from 'orivon-sdk/vite' and add vite: { plugins: [orivon()] } to the object defineNuxtConfig takes",
  astro: "import { orivon } from 'orivon-sdk/vite' and add vite: { plugins: [orivon()] } to the object defineConfig takes",
  'react-router': "import { orivon } from 'orivon-sdk/vite' and put orivon() in the plugins of the config, before reactRouter()"
}

/** Code at `place` imports the Node module `name`, in a project that runs its framework's own commands whose config lacks the plugin: nothing was run. */
export const buildPluginLineMissing = (framework: PluginFramework, name: string, place: string): string =>
  `${place} imports '${name}', a Node module no page has, and this config does not use the plugin that gives the page the shim's module in its place, so the built page would hold an empty stand-in and fail where the import is used; nothing was run: ${LINE_OF_FRAMEWORK[framework]}`
