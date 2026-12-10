// The plugin a Vite project is built with, and the one `orivon-sdk/vite` gives a developer who runs Vite themselves. It sends
// every Node built-in and `electron` a page imports to the shim's compiled files, keeps those names out of Vite's dependency
// optimizer so a pre-bundled package and the project's own code load the same module, gives each worker a plugin of its own,
// and puts the shim's notice back into what a minified build writes. A built-in of the project's own code that the shim has
// no module for stops it, named at the line that loads it. It is written against the shape of Vite's hooks, with no import
// of Vite: the project's own Vite calls it.
import { readFileSync } from 'node:fs'
import { dirname, relative, sep } from 'node:path'
import { loadsIn } from '../detect/loads.ts'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { shimRoot } from '../shim-location.ts'
import * as words from '../words.ts'
import { meansPackage } from './builtin-or-package.ts'
import { shimModules } from './shim-modules.ts'
import type { ShimModules } from './shim-modules.ts'

const NAME = 'orivon'
const IN_PACKAGE = /[\\/]node_modules[\\/]/
const MAP_LINE = /\n\/\/# sourceMappingURL=[^\n]*\n?$/

export interface OrivonOptions {
  /** The folder of the shim package, in place of the installed one. */
  shim?: string
}

/** What Vite hands the `config` hook, as far as the plugin reads it. */
interface ViteConfig {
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
  config?: (config: ViteConfig) => Promise<ConfigPatch | undefined>
  configResolved?: (config: { root: string }) => void
  resolveId: (this: unknown, source: string, importer: string | undefined, options?: { ssr?: boolean | undefined }) => string | null
  generateBundle: (this: unknown, options: unknown, bundle: Record<string, Written>) => void
}

export interface PluginSettings {
  /** The shim's folder. */
  shim: string
  /** Told each built-in the project's own code imports that the shim has no module for, before the build stops on it. */
  report?: (finding: Finding) => void
}

/** Every plugin of a configuration's `plugins`, which nests lists, promises and the values that stand for none. */
async function flat (plugins: unknown): Promise<unknown[]> {
  const settled: unknown = await plugins
  if (Array.isArray(settled)) return (await Promise.all(settled.map(flat))).flat()
  return settled === null || typeof settled !== 'object' ? [] : [settled]
}

const isNamed = (plugin: unknown): boolean => (plugin as { name?: unknown }).name === NAME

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

function plugin (modules: ShimModules, settings: PluginSettings, inWorker: boolean): OrivonPlugin {
  // Set when the configuration already holds a plugin of this name before this one: that plugin does the work, and this one nothing.
  let idle = false
  let root: string | undefined
  const own: OrivonPlugin = {
    name: NAME,
    enforce: 'pre',
    configResolved (config) {
      root = config.root
    },
    resolveId (source, importer, options) {
      if (idle) return null
      const server = onServer(this, options)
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
  if (inWorker) return own
  own.config = async (config) => {
    const named = (await flat(config.plugins)).filter(isNamed)
    idle = named.length > 0 && named[0] !== own
    if (idle) return undefined
    const before = config.worker?.plugins
    return {
      optimizeDeps: { exclude: [...modules.specifiers] },
      worker: { plugins: () => [...(typeof before === 'function' ? before() as Named[] : []), plugin(modules, settings, true)] }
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
  return pluginFor({ shim: options.shim ?? shimRoot() })
}
