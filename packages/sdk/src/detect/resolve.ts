// Where an import leads. From the project's own code, by TypeScript's own resolver under a bundler's rules: a path with or
// without its extension, a folder's index, `.js` files, and the `paths` of the project's tsconfig.json (or jsconfig.json),
// read from the config whose files hold the importing file when the root config only lists references. A name the project's
// own files do not answer is a package, and from a package's file every import is: both are read as `packages.ts` says,
// by the side the code runs on.
import { existsSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import ts from 'typescript'
import { packageResolver } from './packages.ts'
import type { Resolved, Side } from './packages.ts'

export type { Resolved, Side } from './packages.ts'

/** How an import is read: on the side its code runs on (a page by default), and whether the importing file is a package's. */
export interface ResolveHow { side?: Side, inPackage?: boolean }

export interface Resolver {
  resolve: (specifier: string, from: string, how?: ResolveHow) => Resolved
  /** Whether the `browser` field of the package that holds `from` swaps the bare name `specifier`, which is then not the built-in. */
  swapsName: (specifier: string, from: string) => boolean
}

const CONFIG_FILES = ['tsconfig.json', 'jsconfig.json']
const NODE_MODULES = /[\\/]node_modules[\\/]/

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

/** The resolver of the project in `dir`, with its configs and each package.json read once. */
export function projectResolver (dir: string): Resolver {
  const configs = configsOf(dir)
  const packages = packageResolver()
  const configFor = (from: string): Config => configs.slice(1).find((config) => config.files.has(posix(from))) ?? configs[0] as Config
  return {
    resolve (specifier, from, how = {}) {
      const side = how.side ?? 'browser'
      if (specifier.includes('?')) return { kind: 'missing' }
      if (how.inPackage === true) return packages.resolveFrom(specifier, from, side)
      const bare = !specifier.startsWith('.') && !specifier.startsWith('/')
      const config = configFor(from)
      const found = ts.resolveModuleName(specifier, from, config.options, ts.sys, config.cache).resolvedModule
      const inPackage = found !== undefined && (found.isExternalLibraryImport === true || NODE_MODULES.test(found.resolvedFileName))
      const file = found === undefined || inPackage ? undefined : runnable(found.resolvedFileName)
      if (file !== undefined) return { kind: 'own', file }
      if (bare) return packages.resolveName(specifier, from, side)
      if (inPackage) return packages.resolveFrom(specifier, from, side)
      const path = resolve(dirname(from), specifier)
      return isFile(path) ? { kind: 'own', file: path } : { kind: 'missing' }
    },
    swapsName: (specifier, from) => packages.swapsName(specifier, from)
  }
}
