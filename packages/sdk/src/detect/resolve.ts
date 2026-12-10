// Where an import of the project's own code leads, by TypeScript's own resolver under a bundler's rules: a path with or
// without its extension, a folder's index, `.js` files, and the `paths` of the project's tsconfig.json (or jsconfig.json),
// read from the config whose files hold the importing file when the root config only lists references. An import that
// leads into node_modules is a package, named by its specifier.
import { existsSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import ts from 'typescript'

export type Resolved =
  | { kind: 'own', file: string }
  | { kind: 'package', name: string, file: string | null }
  | { kind: 'missing' }

export interface Resolver { resolve: (specifier: string, from: string) => Resolved }

const CONFIG_FILES = ['tsconfig.json', 'jsconfig.json']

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

/** `@scope/name` or `name`: the package a bare specifier names. */
const packageName = (specifier: string): string => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/')

const isFile = (path: string): boolean => existsSync(path) && statSync(path).isFile()

/** A file that runs: a declaration file stands for the JavaScript beside it. */
function runnable (file: string): string | undefined {
  const declaration = /\.d\.([mc]?)ts$/.exec(file)
  if (declaration === null) return file
  const base = file.slice(0, declaration.index)
  return [`.${declaration[1] ?? ''}js`, '.js', '.jsx'].map((extension) => base + extension).find(isFile)
}

/** The resolver of the project in `dir`, with its configs read once. */
export function projectResolver (dir: string): Resolver {
  const configs = configsOf(dir)
  const configFor = (from: string): Config => configs.slice(1).find((config) => config.files.has(posix(from))) ?? configs[0] as Config
  return {
    resolve (specifier, from) {
      const bare = !specifier.startsWith('.') && !specifier.startsWith('/')
      if (specifier.includes('?')) return { kind: 'missing' }
      const config = configFor(from)
      const found = ts.resolveModuleName(specifier, from, config.options, ts.sys, config.cache).resolvedModule
      if (found !== undefined) {
        const file = runnable(found.resolvedFileName)
        if (found.isExternalLibraryImport === true || /[\\/]node_modules[\\/]/.test(found.resolvedFileName)) return { kind: 'package', name: packageName(specifier), file: file ?? null }
        if (file !== undefined) return { kind: 'own', file }
      }
      if (!bare) {
        const path = resolve(dirname(from), specifier)
        return isFile(path) ? { kind: 'own', file: path } : { kind: 'missing' }
      }
      return { kind: 'package', name: packageName(specifier), file: null }
    }
  }
}
