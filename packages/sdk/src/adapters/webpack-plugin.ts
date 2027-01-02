// The plugin a webpack project builds its pages with: `plugins: [orivon()]` in webpack.config. In a build for a page it sends every
// Node built-in and `electron` the page or a package imports to the shim's compiled file, the CommonJS twin for a `require()` so a
// package gets the module object Node would give it, and the same file wherever it is asked from, so the bundle holds one copy. It
// stops on a built-in the shim has no module for, by name, in the file that imports it, and puts the shim's notices back into a
// file a minifier took them from. An import a plugin of the SDK replaces leads to the plugin's module (`replaced.ts`), in a
// page's code and in that of packages. In a build for Node it sends only `electron`, to the shim's stand-in. It is written against the
// shape of webpack's hooks, with no import of webpack: the project's own webpack calls it.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { isFields } from '../findings.ts'
import * as words from '../words.ts'
import { exportTarget } from './package-exports.ts'
import { hasPlugins, refuseShimNames, replacedFor } from './replaced.ts'
import type { Replaced } from './replaced.ts'
import { shimModules } from './shim-modules.ts'
import { napiRuntime } from './shim-napi.ts'
import type { ShimModules, Side } from './shim-modules.ts'

const NAME = 'orivon'
/** How a dependency asks for a module: `require()` and its kin, or anything else (`import`, `import()`, `new URL`). */
export type Kind = 'import' | 'require'

/** What webpack's module factory hands `beforeResolve`, as far as the plugin reads and writes it. */
export interface ResolveData {
  /** The folder the request is resolved from. */
  context?: string
  request: string
  contextInfo: { issuer: string }
  dependencyType: string
}

interface Source {
  source (): string | Buffer
}

interface Asset {
  source: Source
}

interface Module {
  /** A module read from one file. */
  resource?: string
  /** A module webpack joined from others. */
  modules?: Iterable<Module>
}

interface Chunk {
  files: Iterable<string>
}

interface Compilation {
  hooks: { processAssets: { tap (options: { name: string, stage: number }, run: () => void): void } }
  chunks: Iterable<Chunk>
  chunkGraph: { getChunkModulesIterable (chunk: Chunk): Iterable<Module> }
  getAsset (file: string): Asset | undefined
  getAssets (): readonly { name: string, source: Source }[]
  updateAsset (file: string, update: (old: Source) => Source): void
}

interface ModuleFactory {
  hooks: {
    beforeResolve: {
      tap (name: string, run: (data: ResolveData) => undefined): void
      tapPromise (name: string, run: (data: ResolveData) => Promise<undefined>): void
    }
  }
}

/** A webpack compiler, as far as the plugin reads it. */
interface WebpackCompiler {
  context?: string
  options: { mode?: string, resolve?: { alias?: unknown, fallback?: unknown }, externalsPresets?: { node?: boolean | undefined }, module?: { rules?: unknown[] } }
  platform?: { node?: boolean | null | undefined }
  hooks: {
    normalModuleFactory: { tap (name: string, run: (factory: ModuleFactory) => void): void }
    afterEnvironment?: { tap (name: string, run: () => void): void }
    thisCompilation: { tap (name: string, run: (compilation: Compilation) => void): void }
  }
  webpack: {
    Compilation: { PROCESS_ASSETS_STAGE_DEV_TOOLING: number }
    sources: { ConcatSource: new (...items: (string | Source)[]) => Source }
  }
}

export interface OrivonWebpackPlugin {
  name: 'orivon'
  /** Called by webpack with its compiler. Typed `unknown`, so the plugin line type-checks against the types of every webpack 5, whose compiler's type changes between versions; the plugin reads it as `WebpackCompiler`. */
  apply (compiler: unknown): void
}

export interface PluginSettings {
  /** The shim's folder. */
  shim: string
}

/** Whether a build is for Node: webpack's own reading of its target once its defaults are in, else the presets it sets for Node. */
function sideOf (compiler: WebpackCompiler): Side {
  const node = compiler.platform?.node ?? compiler.options.externalsPresets?.node
  return node === true ? 'server' : 'page'
}

/** The names the project answers itself: those its `resolve.alias` gives a module for, and those its `resolve.fallback` gives one for when nothing else resolves. */
export interface ProjectNames {
  alias: ReadonlySet<string>
  fallback: ReadonlySet<string>
}

/** The names a map of webpack's `resolve` (`alias` or `fallback`, an object or a list) gives a module for, each without the `$` that makes it exact. */
export function aliasedNames (alias: unknown): Set<string> {
  const entries = Array.isArray(alias) ? alias.map((entry) => (isFields(entry) ? entry['name'] : undefined)) : isFields(alias) ? Object.keys(alias) : []
  return new Set(entries.filter((name): name is string => typeof name === 'string').map((name) => name.replace(/\$$/, '')))
}

/** Whether a package named `name` is installed where `from`, a file, would find it. */
function installed (name: string, from: string): boolean {
  for (let folder = dirname(from); ; folder = dirname(folder)) {
    if (existsSync(join(folder, 'node_modules', name, 'package.json'))) return true
    if (dirname(folder) === folder) return false
  }
}

function jsonOf (file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

/** The CommonJS twin of a page file of the shim (`fs` gives `dist/cjs/fs.cjs`): the `require` target of the path whose `import` target that file is, `orivon-shim/node/<name>` for each Node built-in. */
export type Twins = (specifier: string, page: string) => string | undefined

/** The twins of the shim's files, read from its `exports` once. */
export function twinsOf (modules: ShimModules): Twins {
  const own = jsonOf(join(modules.root, 'package.json'))
  const exportsMap = isFields(own) ? own['exports'] : undefined
  const found = new Map<string, string | undefined>()
  return (specifier, page) => {
    const subpath = `./node/${specifier.replace(/^node:/, '')}`
    if (!found.has(subpath)) {
      const asImport = exportTarget(exportsMap, subpath, ['browser', 'import'])
      const asRequire = exportTarget(exportsMap, subpath, ['browser', 'require'])
      const file = asRequire === undefined ? undefined : join(modules.root, asRequire)
      found.set(subpath, asImport !== undefined && join(modules.root, asImport) === page && file !== undefined && existsSync(file) ? file : undefined)
    }
    return found.get(subpath)
  }
}

/**
 * What the plugin answers a request for `request` from `issuer`: the file to load in its place, an error that names a built-in
 * the shim has no module for, or undefined to leave it to webpack. A name the project aliases is left to it; so is a built-in the
 * shim has no module for that the project's fallback names (webpack reads a fallback when nothing resolves, and the shim's module
 * resolves first), and a bare name the project installs a package of.
 */
export function requestFor (modules: ShimModules, twins: Twins, asked: { request: string, issuer: string, kind: Kind, side: Side }, own: ProjectNames): string | Error | undefined {
  const { request, issuer, kind, side } = asked
  if (own.alias.has(request)) return undefined
  const file = modules.fileOf(request, side)
  if (file !== undefined) return side === 'page' && kind === 'require' ? twins(request, file) ?? file : file
  if (side === 'server' || issuer === '' || !modules.isUnmapped(request) || own.fallback.has(request)) return undefined
  if (!request.startsWith('node:') && installed(request.split('/')[0] as string, issuer)) return undefined
  return new Error(words.adaptersUnmapped(request))
}

/** Every file a module of a chunk was read from: a module's own, and those of the modules webpack joined into one. */
function filesOf (module: Module, into: string[]): string[] {
  if (typeof module.resource === 'string') into.push(module.resource)
  for (const inner of module.modules ?? []) filesOf(inner, into)
  return into
}

const textOf = (source: Source): string => {
  const text = source.source()
  return typeof text === 'string' ? text : text.toString('utf8')
}

/** Puts back, at the end of each script, the shim's notices a minifier took out of it and wrote nowhere beside it. */
function keepNotices (compiler: WebpackCompiler, compilation: Compilation, modules: ShimModules): void {
  const { ConcatSource } = compiler.webpack.sources
  const licences = compilation.getAssets().filter((asset) => asset.name.endsWith('.LICENSE.txt')).map((asset) => textOf(asset.source))
  for (const chunk of compilation.chunks) {
    const read = [...compilation.chunkGraph.getChunkModulesIterable(chunk)].flatMap((module) => filesOf(module, []))
    const notices = modules.noticesOf(read)
    if (notices.length === 0) continue
    for (const file of chunk.files) {
      const asset = compilation.getAsset(file)
      if (asset === undefined || !/\.[cm]?js$/.test(file)) continue
      const text = textOf(asset.source)
      const missing = notices.filter((notice) => !text.includes(notice) && !licences.some((licence) => licence.includes(notice)))
      if (missing.length > 0) compilation.updateAsset(file, (old) => new ConcatSource(old, `\n${missing.join('\n')}\n`))
    }
  }
}

/** The plugin over the shim at `settings.shim`. Throws the sentence that says so when that shim ships no compiled modules. */
export function pluginFor (settings: PluginSettings): OrivonWebpackPlugin {
  const modules = shimModules(settings.shim)
  const twins = twinsOf(modules)
  const napi = napiRuntime(settings.shim)
  return {
    name: NAME,
    apply (given) {
      const compiler = given as WebpackCompiler
      // emnapi's files pass the shim's loader, which gives a page's bundle of them what it needs (`shim-napi.ts`) and leaves a
      // build for Node as it is. Once webpack's defaults are in, so the list of rules is there.
      const manifest = jsonOf(join(modules.root, 'package.json'))
      const loader = exportTarget(isFields(manifest) ? manifest['exports'] : undefined, './webpack', ['import'])
      if (loader !== undefined) {
        compiler.hooks.afterEnvironment?.tap(NAME, () => { compiler.options.module?.rules?.push({ test: napi.files, enforce: 'post', use: [{ loader: join(modules.root, loader) }] }) })
      }
      compiler.hooks.normalModuleFactory.tap(NAME, (factory) => {
        const side = sideOf(compiler)
        const own = { alias: aliasedNames(compiler.options.resolve?.alias), fallback: aliasedNames(compiler.options.resolve?.fallback) }
        const answered = (data: ResolveData): undefined => {
          // A package's WebAssembly half takes emnapi from where its loader's runtime does (`shim-napi.ts`).
          const moved = side === 'page' && data.context !== undefined ? napi.resolveFrom(data.request, data.contextInfo.issuer) : undefined
          if (moved !== undefined) data.context = moved
          const half = side === 'page' && data.context !== undefined ? napi.halfFor(data.request, data.context) : undefined
          if (half !== undefined) Object.assign(data, { request: half.name, context: half.from })
          const kind: Kind = data.dependencyType === 'commonjs' ? 'require' : 'import'
          const answer = requestFor(modules, twins, { request: data.request, issuer: data.contextInfo.issuer, kind, side }, own)
          if (answer instanceof Error) throw answer
          if (answer !== undefined) data.request = answer
          return undefined
        }
        const from = compiler.context ?? process.cwd()
        // A project with no plugin keeps the hook that answers at once.
        if (side === 'server' || !hasPlugins(from)) {
          factory.hooks.beforeResolve.tap(NAME, answered)
          return
        }
        let replaced: Promise<Replaced> | undefined
        factory.hooks.beforeResolve.tapPromise(NAME, async (data) => {
          if (own.alias.has(data.request)) return undefined
          replaced ??= replacedFor(from, compiler.options.mode === 'development' ? 'start' : 'build').then((found) => refuseShimNames(found, (name) => modules.fileOf(name, 'page') !== undefined))
          const file = (await replaced).fileOf(data.request, data.contextInfo.issuer === '' ? undefined : data.contextInfo.issuer)
          if (file === undefined) return answered(data)
          data.request = file
          return undefined
        })
      })
      compiler.hooks.thisCompilation.tap(NAME, (compilation) => {
        if (sideOf(compiler) === 'server') return
        // After a minifier (the size stage) and before a source map's line is written (the tooling stage).
        compilation.hooks.processAssets.tap({ name: NAME, stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_DEV_TOOLING - 1 }, () => { keepNotices(compiler, compilation, modules) })
      })
    }
  }
}
