// Where an import leads. From the project's own code, by TypeScript's own resolver under a bundler's rules: a path with or
// without its extension, a folder's index, `.js` files, and the `paths` of the project's tsconfig.json (or jsconfig.json),
// read from the config whose files hold the importing file when the root config only lists references. A `paths` alias
// also leads to a file TypeScript does not read (a `.vue` or `.svelte` component), and SvelteKit's `$lib` leads to
// `src/lib` before SvelteKit has written the tsconfig that says so. A name the project's own files do not answer is a
// package, and from a package's file every import is: both are read as `packages.ts` says, by the side the code runs on.
import { existsSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import ts from 'typescript'
import { packageResolver } from './packages.ts'
import type { Resolved, Side } from './packages.ts'
import { wsServerFile } from './ws-server.ts'

export type { Resolved, Side } from './packages.ts'

/**
 * How an import is read: on the side its code runs on (a page by default), and whether the importing file is a package's.
 * `packages: false` keeps to the project's own files: a bare name is one only by an alias of the project's, and nothing of
 * a package, its package.json included, is read.
 */
export interface ResolveHow { side?: Side, inPackage?: boolean, packages?: boolean }

export interface Resolver {
  resolve: (specifier: string, from: string, how?: ResolveHow) => Resolved
  /** Whether the `browser` field of the package that holds `from` swaps the bare name `specifier`, which is then not the built-in. */
  swapsName: (specifier: string, from: string) => boolean
}

const CONFIG_FILES = ['tsconfig.json', 'jsconfig.json']
const NODE_MODULES = /[\\/]node_modules[\\/]/
/** The aliases a framework writes into a tsconfig it generates, from the project folder: they hold before it has generated one. */
const GENERATED_PATHS: Readonly<Record<string, readonly string[]>> = { '$lib': ['./src/lib'], '$lib/*': ['./src/lib/*'] }

/** What every resolution assumes, whatever the config says: a bundler's rules, which take `.js` files and a `.ts` extension written out. */
const BUNDLER: ts.CompilerOptions = {
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowJs: true,
  allowImportingTsExtensions: true,
  resolveJsonModule: true,
  noEmit: true
}

interface Config { options: ts.CompilerOptions, files: ReadonlySet<string>, cache: ts.ModuleResolutionCache }

const posix = (path: string): string => path.replaceAll('\\', '/')

function parsed (file: string): ts.ParsedCommandLine | undefined {
  const read = ts.readConfigFile(file, (path) => ts.sys.readFile(path))
  return read.error === undefined ? ts.parseJsonConfigFileContent(read.config, ts.sys, dirname(file), undefined, file) : undefined
}

function configOf (line: ts.ParsedCommandLine | undefined, dir: string): Config {
  const options = { ...line?.options, ...BUNDLER }
  return { options, files: new Set((line?.fileNames ?? []).map(posix)), cache: ts.createModuleResolutionCache(dir, (name) => name, options) }
}

/** The root config of `dir`, then each config it references. */
function configsOf (dir: string): Config[] {
  const root = CONFIG_FILES.map((name) => join(dir, name)).find((file) => existsSync(file))
  const line = root === undefined ? undefined : parsed(root)
  const referenced = (line?.projectReferences ?? []).map((reference) => parsed(ts.resolveProjectReferencePath(reference)))
  return [configOf(line, dir), ...referenced.filter((one) => one !== undefined).map((one) => configOf(one, dir))]
}

const isFile = (path: string): boolean => existsSync(path) && statSync(path).isFile()

/** A file that runs: a declaration file stands for the JavaScript beside it. */
function runnable (file: string): string | undefined {
  const declaration = /\.d\.([mc]?)ts$/.exec(file)
  if (declaration === null) return file
  const base = file.slice(0, declaration.index)
  return [`.${declaration[1] ?? ''}js`, '.js', '.jsx'].map((extension) => base + extension).find(isFile)
}

/** The paths a bare `specifier` may stand for by `paths`, relative to `base`: the exact key's, else those of the pattern with the longest text before its star. */
function aliased (specifier: string, paths: Readonly<Record<string, readonly string[]>>, base: string): string[] {
  if (Object.hasOwn(paths, specifier)) return (paths[specifier] ?? []).map((target) => resolve(base, target))
  let best: { before: string, star: string, targets: readonly string[] } | undefined
  for (const [key, targets] of Object.entries(paths)) {
    const at = key.indexOf('*')
    if (at === -1 || at !== key.lastIndexOf('*')) continue
    const before = key.slice(0, at)
    const after = key.slice(at + 1)
    if (specifier.length < before.length + after.length || !specifier.startsWith(before) || !specifier.endsWith(after)) continue
    if (best === undefined || before.length > best.before.length) best = { before, star: specifier.slice(before.length, specifier.length - after.length), targets }
  }
  return best === undefined ? [] : best.targets.map((target) => resolve(base, target.replace('*', best.star)))
}

/** The resolver of the project in `dir`, with its configs and each package.json read once. */
export function projectResolver (dir: string): Resolver {
  const configs = configsOf(dir)
  const packages = packageResolver()
  const configFor = (from: string): Config => configs.slice(1).find((config) => config.files.has(posix(from))) ?? configs[0] as Config
  /** The file of the project's own a bare `specifier` is by an alias, where TypeScript's resolver has not found it. */
  const ownAlias = (specifier: string, from: string, config: Config): string | undefined => {
    const written = config.options.paths
    const base = config.options.baseUrl ?? (config.options as { pathsBasePath?: string }).pathsBasePath ?? dir
    const candidates = written === undefined ? [] : aliased(specifier, written, base)
    for (const path of candidates.length > 0 ? candidates : aliased(specifier, GENERATED_PATHS, dir)) {
      if (isFile(path)) return path
      const found = ts.resolveModuleName(path, from, config.options, ts.sys, config.cache).resolvedModule
      const file = found === undefined || NODE_MODULES.test(found.resolvedFileName) ? undefined : runnable(found.resolvedFileName)
      if (file !== undefined) return file
    }
    return undefined
  }
  return {
    resolve (specifier, from, how = {}) {
      const side = how.side ?? 'browser'
      if (specifier.includes('?')) return { kind: 'missing' }
      // A page's code that asks `ws` for its server is built with the Node build of the package (`ws-server.ts`).
      const server = side === 'browser' && (how.inPackage === true || how.packages !== false) ? wsServerFile(specifier, from) : undefined
      if (server !== undefined) return { kind: 'package', name: 'ws', file: server }
      if (how.inPackage === true) return packages.resolveFrom(specifier, from, side)
      const bare = !specifier.startsWith('.') && !specifier.startsWith('/')
      const config = configFor(from)
      if (how.packages === false && bare) {
        const alias = ownAlias(specifier, from, config)
        return alias === undefined ? { kind: 'missing' } : { kind: 'own', file: alias }
      }
      const found = ts.resolveModuleName(specifier, from, config.options, ts.sys, config.cache).resolvedModule
      const inPackage = found !== undefined && (found.isExternalLibraryImport === true || NODE_MODULES.test(found.resolvedFileName))
      const file = found === undefined || inPackage ? undefined : runnable(found.resolvedFileName)
      if (file !== undefined) return { kind: 'own', file }
      const alias = bare && !inPackage ? ownAlias(specifier, from, config) : undefined
      if (alias !== undefined) return { kind: 'own', file: alias }
      if (bare) return packages.resolveName(specifier, from, side)
      if (inPackage) return how.packages === false ? { kind: 'missing' } : packages.resolveFrom(specifier, from, side)
      const path = resolve(dirname(from), specifier)
      return isFile(path) ? { kind: 'own', file: path } : { kind: 'missing' }
    },
    swapsName: (specifier, from) => packages.swapsName(specifier, from)
  }
}
