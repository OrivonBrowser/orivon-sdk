// What the SDK says of the plugins of a project, and what `build` says of a page script a project's own command wrote with a Node built-in still in it: the config of the bundler that
// wrote it lacks the SDK's plugin, so each sentence ends with the line that adds it.

import { shown } from './shared.ts'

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

// The plugins of a project.
export const pluginsFound = (names: readonly string[]): string => `plugins: ${names.join(', ')}`
export const pluginPagesChosen = (taken: string, other: string | undefined): string => `the site is the page of ${taken}; for ${other === undefined ? 'the project\'s own' : `the page of ${other}`} write "plugins": { ${JSON.stringify(taken)}: false }`
export const PLUGIN_NO_SETUP = 'is a plugin whose module has no default export with a setup function'
export const pluginApi = (got: unknown, has: number): string => `needs plugin api ${String(got)}, this orivon-sdk has ${String(has)}`
export const pluginNoModule = (written: unknown): string => `names ${shown(written)} as orivon.plugin in its package.json, which is no file below the package`
export const pluginThrew = (reason: string): string => `failed as a plugin: ${reason}`
export const pluginShape = (what: string, got: unknown, wanted: string): string => `answered a value of the wrong shape at ${what}: ${shown(got)}; wanted ${wanted}`
export const pluginUnknown = (member: string, of: 'setup' | 'build'): string => `${of} answered ${shown(member)}, which this orivon-sdk does not know and leaves unused`
export const pluginReplaces = (name: string, why: string): string => `answered imports.${name}: ${why}`
export const pluginNoPackageName = (name: string): string => `replaces the import ${shown(name)}, which is not the name of an npm package`
export const pluginNoSource = (path: string): string => `names ${shown(path)} in sources, and the project has no such file`
export const pluginPathBackslash = (path: string): string => `gives the file ${shown(path)}: write its path with "/", never a backslash`
export const pluginPathUnheld = (path: string): string => `gives the file ${shown(path)}, a name Windows cannot hold (no : * ? " < > |, no dot or space at the end, no device name such as CON)`
export const pluginWaited = (name: string): string => `still waiting for the plugin ${name}`
export const pluginOwnFolder = (folder: string): string => `the folder ${folder}/ is where the plugins' files go, so a site cannot hold files of its own there: move them to another folder`
export const pluginWraps = (name: string): string => `wraps ${name}, which is no Node module: "imports" takes the place of a package`
export const pluginEarlyNoElectron = 'gives a program to start early, which only an Electron app has: it is left unused'
export const pluginPathLeaves = (path: string): string => `gives the file ${shown(path)}, which leaves its own folder`
export const pluginImportTwice = (name: string, other: string): string => `replaces the import ${shown(name)}, which ${other} replaces too: leave one of them out with "plugins" in orivon.json`
export const pluginNotInstalled = (name: string): string => `plugins names ${shown(name)}, which is no installed plugin of the packages package.json lists`
export const pluginNoFile = (name: string, file: string): string => `replaces the import ${shown(name)} with ${file}, and there is no such file after its build`
export const pluginNoFileToCopy = (path: string, reason: string): string => `gives the file ${shown(path)}, which cannot be read: ${reason}`
export const pluginEarlyUnused = (name: string): string => `gives a program to start early, and ${name} already does: this one starts when the app asks`
export const pluginRenewed = (path: string): string => `gives ${path}, which an older orivon-shim rewrote: the site carries it rewritten by the newest, with its SHA-256 where the plugin tells it`
/** Added to the SOURCE.txt of a site that carries such a program. */
export const renewedSource = (name: string, old: string, sum: string, version: string): string =>
  `\n\n${name} in this site\n\nAs the site was built, orivon-sdk rewrote ${name} once more, for how it grows its memory, with the function runnable of\norivon-shim ${version} (src/shim/wasix/kernel/programs/prepare.ts, MIT, https://github.com/OrivonBrowser/orivon-shim).\n  SHA-256 as published: ${old}\n  SHA-256 here:         ${sum}\n`

/** What a plugin adds to the manifest: the permission as the Permissions block names it, its value, and what it lets the site do. */
export const pluginAdds = (name: string, permission: string, value: string | null = null, reads = ''): string =>
  `${name} adds ${permission}${value === null ? '' : ` ${value}`}${reads === '' ? '' : ` (${reads})`}`
export const projectPlugin = (name: string, got: unknown): string => `plugins[${shown(name)}] must be an object of options or false, got ${shown(got)}`

/** Said of a page whose own policy was widened for a plugin's WebAssembly program, by the page's path. */
export const programPagePolicy = (line: number, added: readonly string[]): string =>
  `line ${String(line)}: the policy of this meta element binds the main process and the programs it starts too, which are the page in Orivon, so the built page's allows ${added.map((one) => `"${one}"`).join(' and ')} as well`
