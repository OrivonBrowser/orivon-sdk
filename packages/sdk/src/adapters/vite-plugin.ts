// The plugin a Vite project is built with, and the one `orivon-sdk/vite` gives a developer who runs Vite themselves. It sends
// every Node built-in and `electron` a page imports to the shim's compiled files, keeps those names out of Vite's dependency
// optimizer so a pre-bundled package and the project's own code load the same module, gives each worker a plugin of its own,
// and puts the shim's notice back into what a minified build writes. A built-in of the project's own code that the shim has
// no module for stops it, named at the line that loads it. A package whose `browser` field names a built-in has chosen what a
// page loads there, nothing or a file of its own, and Vite reads that field: the plugin leaves the name to it, as detection does
// when it reads the package. An import a plugin of the SDK replaces leads to the plugin's module (`replaced.ts`), in a page's
// code and in that of packages. With `desktop` set, a page's built-ins and `electron` are asked for when the page runs instead
// (`vite-desktop.ts`). Under the dev server, a CommonJS module those replacements meet is wrapped (`vite-cjs.ts`). It is written against the shape of Vite's hooks, with no import of Vite: the project's own Vite calls it.
import { readFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { loadsIn } from '../detect/loads.ts'
import { packageResolver } from '../detect/packages.ts'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { shimRoot } from '../shim-location.ts'
import * as words from '../words.ts'
import { meansPackage } from './builtin-or-package.ts'
import { asModule, isCommonJs } from './vite-cjs.ts'
import { NOTHING_REPLACED, refuseShimNames, replacedFor } from './replaced.ts'
import type { Replaced } from './replaced.ts'
import { shimModules } from './shim-modules.ts'
import type { ShimModules } from './shim-modules.ts'
import { desktopModules } from './vite-desktop.ts'

const NAME = 'orivon'
const IN_PACKAGE = /[\\/]node_modules[\\/]/
const MAP_LINE = /\n\/\/# sourceMappingURL=[^\n]*\n?$/

export interface OrivonOptions {
  /** The folder of the shim package, in place of the installed one. */
  shim?: string
  /** `true` in a project that is a desktop app as well, which `init --desktop` writes: the page asks for a Node built-in and `electron` when it runs, of Electron on the desktop and of the shim in Orivon. */
  desktop?: boolean
}

/** What Vite hands the `config` hook, as far as the plugin reads it. */
interface ViteConfig {
  root?: string
  plugins?: unknown
  worker?: { plugins?: unknown }
}

/** A plugin as far as a list of them is typed here: the project's own worker plugins are passed on as they are. */
interface Named {
  name: string
}

interface ConfigPatch {
  optimizeDeps: { exclude: string[] }
  worker: { plugins: () => Named[] }
}

/** One file of what Vite is about to write. */
interface Written {
  type: string
  code?: string
  moduleIds?: readonly string[]
  modules?: Readonly<Record<string, unknown>>
}

export interface OrivonPlugin {
  name: 'orivon'
  enforce: 'pre'
  config?: (config: ViteConfig, env?: { command?: string }) => Promise<ConfigPatch | undefined>
  configResolved?: (config: { root: string }) => void
  resolveId: (this: unknown, source: string, importer: string | undefined, options?: { ssr?: boolean | undefined }) => string | null
  /** Under the dev server, gives a CommonJS module a replacement meets the exports a page imports. */
  transform: (this: unknown, code: string, id: string, options?: { ssr?: boolean | undefined }) => { code: string, map: null } | null
  /** Set with `desktop`: the text of a module that asks for the real one when the page runs. */
  load?: (this: unknown, id: string) => string | null
  /** Set with `desktop`, for another plugin of this name to read. */
  api?: { desktop: true }
  generateBundle: (this: unknown, options: unknown, bundle: Record<string, Written>) => void
}

export interface PluginSettings {
  /** The shim's folder. */
  shim: string
  /** Told each built-in the project's own code imports that the shim has no module for, before the build stops on it. */
  report?: (finding: Finding) => void
  /** As `OrivonOptions.desktop`. */
  desktop?: boolean
}

/** Every plugin of a configuration's `plugins`, which nests lists, promises and the values that stand for none. */
async function flat (plugins: unknown): Promise<unknown[]> {
  const settled: unknown = await plugins
  if (Array.isArray(settled)) return (await Promise.all(settled.map(flat))).flat()
  return settled === null || typeof settled !== 'object' ? [] : [settled]
}

const isNamed = (plugin: unknown): boolean => (plugin as { name?: unknown }).name === NAME
const isDesktop = (plugin: unknown): boolean => (plugin as { api?: { desktop?: unknown } }).api?.desktop === true

/** Whether the code that asks runs on a server: an SSR build or an environment Node runs. */
function onServer (context: unknown, options: { ssr?: boolean | undefined } | undefined): boolean {
  if (options?.ssr === true) return true
  const environment = (context as { environment?: { config?: { consumer?: unknown } } } | undefined)?.environment
  return environment?.config?.consumer === 'server'
}

/** Where `importer` loads `source`: its file from `root`, and the line where the file can be read. */
function placeOf (root: string, importer: string, source: string): string {
  const file = importer.split('?')[0] as string
  const shown = relative(root, file).split(sep).join('/')
  let line: number | undefined
  try {
    line = loadsIn(readFileSync(file, 'utf8')).find((load) => load.specifier === source)?.line
  } catch {
    line = undefined
  }
  return line === undefined ? shown : `${shown}:${String(line)}`
}

/** `code` with `notices` after it, and the line that names its source map still the last. */
function withNotices (code: string, notices: readonly string[]): string {
  const map = MAP_LINE.exec(code)
  const body = map === null ? code : code.slice(0, map.index)
  return `${body.endsWith('\n') || body === '' ? body : `${body}\n`}${notices.join('\n')}${map === null ? '\n' : map[0]}`
}

function plugin (modules: ShimModules, settings: PluginSettings, inWorker: boolean, held: { replaced: Replaced } = { replaced: NOTHING_REPLACED }): OrivonPlugin {
  // Set when another plugin of this name in the configuration does the work, and this one nothing: the first one set for the desktop, else the first.
  let idle = false
  let root: string | undefined
  // A worker keeps the shim's modules: it has no `require` on the desktop unless the app gives its workers Node.
  const desktop = settings.desktop === true && !inWorker ? desktopModules(modules) : undefined
  const swaps = packageResolver()
  let serving = false
  const own: OrivonPlugin = {
    name: NAME,
    enforce: 'pre',
    configResolved (config) {
      root = config.root
      serving = (config as { command?: unknown }).command === 'serve'
    },
    transform (code, id, options) {
      const file = id.split('?')[0] as string
      if (idle || !serving || onServer(this, options) || !IN_PACKAGE.test(file) || !held.replaced.meets(file) || !isCommonJs(file, code)) return null
      return { code: asModule(code), map: null }
    },
    resolveId (source, importer, options) {
      if (idle) return null
      const server = onServer(this, options)
      const replaced = server ? undefined : held.replaced.fileOf(source, importer)
      if (replaced !== undefined) return replaced
      if (!server && importer !== undefined && IN_PACKAGE.test(importer) && swaps.swapsName(source, importer.split('?')[0] as string)) return null
      const asked = server ? undefined : desktop?.idOf(source)
      if (asked !== undefined) return asked
      const file = modules.fileOf(source, server ? 'server' : 'page')
      if (file !== undefined) return file
      if (server || importer === undefined || !modules.isUnmapped(source) || IN_PACKAGE.test(importer)) return null
      if (meansPackage(source, importer, (name) => modules.fileOf(name, 'page') !== undefined)) return null
      const sentence = words.adaptersUnmapped(source)
      settings.report?.(problem(placeOf(root ?? dirname(importer), importer, source), sentence))
      throw new Error(sentence)
    },
    generateBundle (_options, bundle) {
      if (idle) return
      for (const written of Object.values(bundle)) {
        if (written.type !== 'chunk' || written.code === undefined) continue
        const { code } = written
        const missing = modules.noticesOf(written.moduleIds ?? Object.keys(written.modules ?? {})).filter((notice) => !code.includes(notice))
        if (missing.length > 0) written.code = withNotices(code, missing)
      }
    }
  }
  if (desktop !== undefined) {
    own.load = (id) => (idle ? null : desktop.textOf(id) ?? null)
    own.api = { desktop: true }
  }
  if (inWorker) return own
  own.config = async (config, env) => {
    const named = (await flat(config.plugins)).filter(isNamed)
    idle = named.length > 0 && (named.find(isDesktop) ?? named[0]) !== own
    if (idle) return undefined
    // The project's plugins are asked here, once: the workers' plugins read the answer this one holds.
    held.replaced = refuseShimNames(await replacedFor(resolve(config.root ?? '.'), env?.command === 'build' ? 'build' : 'start'), (name) => modules.fileOf(name, 'page') !== undefined)
    const before = config.worker?.plugins
    return {
      optimizeDeps: { exclude: [...modules.specifiers, ...held.replaced.names] },
      worker: { plugins: () => [...(typeof before === 'function' ? before() as Named[] : []), plugin(modules, settings, true, held)] }
    }
  }
  return own
}

/** The plugin over the shim at `settings.shim`. */
export function pluginFor (settings: PluginSettings): OrivonPlugin {
  return plugin(shimModules(settings.shim), settings, false)
}

/** The Vite plugin: `plugins: [orivon()]` in `vite.config`. */
export function orivon (options: OrivonOptions = {}): OrivonPlugin {
  return pluginFor({ shim: options.shim ?? shimRoot(), ...(options.desktop === true ? { desktop: true } : {}) })
}
