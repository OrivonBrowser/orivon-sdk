// The SDK's own bundler: turns a page's, a main process's, a preload's or a process's source into scripts that run in a tab, with
// the shim's modules bundled in or shared with one runtime that the boot loads. It is esbuild with the shim's own plugin, which
// resolves Node's modules and `electron`; what this file adds is the choice of esbuild, names in the bundle that do not depend on
// where it was built, the file name that carries the bundle's hash, the wait for the SQLite engine ahead of an entry whose bundle
// holds it, the minified bundle `build` writes with a source map beside it where the project keeps them, and every refusal as a
// finding.
import { createHash } from 'node:crypto'
import { siteLibrary } from '../linux/page-bundle.ts'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { BuildFailure, BuildOptions, Loader, Message, Metafile, OutputFile, Plugin } from 'esbuild-wasm'
import { isFields, problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import { withGlobs } from '../electron/glob-imports.ts'
import { wasmImports } from '../electron/wasm-imports.ts'
import { keptImports } from './kept-imports.ts'
import { wrappedImports } from './wrapped-imports.ts'
import { loadEngine } from './own-esbuild.ts'
import { NAMESPACED, isInside, stableName, withStableNames } from './own-names.ts'
import { realBuffer } from './real-buffer.ts'
import { umdModule } from './umd-module.ts'
import { addonStubs, edgesOf } from './addon-graph.ts'
import type { Edge } from './addon-graph.ts'

export interface OwnBundleInput {
  /** Output name without extension, to the absolute source file. */
  entries: Record<string, string>
  /** Absolute; each entry is written as `<name>.<hash>.js`. */
  outDir: string
  role: 'page' | 'main' | 'preload' | 'process'
  format: 'iife' | 'esm'
  /** `bundled`: shim modules inside the bundle. `shared`: stubs over the one runtime the boot loads. */
  shimModules: 'bundled' | 'shared'
  define: Record<string, string>
  alias: Record<string, string>
  /** Loading files to the module their loader of a native addon is resolved to, ahead of `alias`. */
  addons?: { loaders: readonly string[], stubs: Readonly<Record<string, string>> }
  /** What `__dirname` and `__filename` answer in each module. */
  dirname: 'main-folder' | 'source-folder' | null
  /**
   * Written as `build` writes a script: minified, with the names of functions and classes kept, so a stack trace names them and
   * points to a column of one line. Left out or `false` the bundle is readable, as `start` writes it, with a comment above each module.
   */
  minify?: boolean
  /**
   * A source map written beside each script as `<file>.map`, named in the script's last line. Its sources are named as the project's
   * files and the shim's package are named in a bundle that is read, so one source gives one map wherever it is built.
   */
  sourceMaps?: boolean
}

/**
 * A stand-in the shim's plugin made for a module a package of `node_modules` loads and a bundle cannot hold: a Node module the
 * shim has none for (`builtin`), or a native addon (`addon`). It throws when it is required. `file` is the importing file,
 * absolute, and `line` the line that names the module, 0 where it was not found.
 */
export interface BundleNote {
  kind: 'builtin' | 'addon'
  name: string
  file: string
  line: number
}

/** What a bundle is asked beyond the entries: what `build` asks of every bundle it writes, and `start` does not. */
export type Release = Pick<OwnBundleInput, 'minify' | 'sourceMaps'>

/** What `build` asks of a bundle that `start` does not: it is minified, and has a source map where the project keeps them. */
export const releaseOf = (project: Project, mode: 'start' | 'build'): Release =>
  (mode === 'build' ? { minify: true, ...(project.settings.keepSourceMaps ? { sourceMaps: true } : {}) } : {})

export interface OwnBundleResult {
  /** Entry name to the file written, relative to `outDir`. Empty when there is a problem, and when a script was asked for and the code awaits outside every function. */
  files: Record<string, string>
  /** Absolute source files read, for rebuild-on-edit, by their real paths. */
  inputs: string[]
  /** Who loads whom, as the bundle was made; left out where nothing was written. */
  edges?: Edge[]
  /** Whether the code awaits outside every function, which only an ES module can: asked as `iife`, nothing is written. */
  topLevelAwait: boolean
  /** An unmapped built-in in the project's own files is one of these. A warning is among them and stops nothing. */
  problems: Finding[]
  notes: BundleNote[]
  /** The `.wasm` files placed beside the scripts of a part of an Electron app, by name; left out where there is none. */
  assets?: string[]
  /** The shell, the utilities and the font the shim carries, each by its place from the site's root, where the code can start a program: one that runs may ask for them. */
  programs?: readonly { name: string, path: string }[]
}

export interface OwnBundler {
  bundle (input: OwnBundleInput): Promise<OwnBundleResult>
  close (): Promise<void>
}

/**
 * The bundler as `ownBundler` makes it, which also takes entries that are no file of their own: `written` gives, by entry name,
 * the text to read in place of the entry's source file, which then only says where the text is written (a script in a page is
 * the page's text with all but the script blanked, so a line of it is a line of the page).
 */
export interface WritingBundler extends OwnBundler {
  bundle (input: OwnBundleInput, written?: Readonly<Record<string, string>>): Promise<OwnBundleResult>
}

/** What the project's plugins ask of every bundle: modules that take an import's place, and add-ons whose binding throws only when called. */
export interface BundleExtras {
  replace?: Readonly<Record<string, string | { readonly file: string, readonly since?: number }>>
  deferAddons?: readonly string[]
  /** By Node module, a module that stands in front of the shim's own (`wrapped-imports.ts`). */
  wraps?: Readonly<Record<string, string>>
  /** Absolute files of the app that run apart from the page: a `require.resolve` of one answers its path, and no bundle holds it. */
  apart?: readonly string[]
  /** By replaced or wrapped name, the folders whose files keep the import as it is. This bundler's own, never the shim's. */
  kept?: Readonly<Record<string, readonly string[]>>
}

/** `extras` with the members that hold nothing left out: a bundle with none is asked for exactly as one of a project with no plugin. */
const extrasOf = ({ replace, deferAddons, apart }: BundleExtras): Omit<BundleExtras, 'kept' | 'wraps'> => ({
  ...(replace === undefined || Object.keys(replace).length === 0 ? {} : { replace }),
  ...(deferAddons === undefined || deferAddons.length === 0 ? {} : { deferAddons }),
  ...(apart === undefined || apart.length === 0 ? {} : { apart })
})

interface ShimPluginOptions extends Omit<BundleExtras, 'wraps'> {
  modules?: 'bundled' | 'shared'
  role?: OwnBundleInput['role']
  dirname?: 'main-folder' | 'source-folder'
  appRoot?: string
  forks?: false
  standIns?: BundleNote[]
}

/** What the shim's main export gives a bundler. */
interface ShimBundler {
  orivonShimPlugin: (options?: ShimPluginOptions) => Plugin
  shimAssets?: () => readonly { name: string, path: string }[]
  packagedPrograms?: () => readonly { name: string, path: string }[]
  startsPrograms?: (file: string) => boolean
}

/**
 * The global a classic bundle of a process leaves its exports at, where the Worker that runs it reads them: what `require` of
 * the file answers there. It is the shim's `PROCESS_EXPORTS_GLOBAL` (`utility-process.ts`).
 */
export const PROCESS_EXPORTS = '__orivonElectronProcess'
/** How a bundle built over the shared runtime asks it for a module: what tells a shim whose plugin has that mode from one that ignores the option. */
const RUNTIME_REQUIRE = 'globalThis.__orivonElectron.runtime.require('
/** How the module the shim's plugin stands in for an entry names the file it imports (`bundler/sync-agent.ts`). */
const SHIM_HELD = 'orivon-shim-held:'
/** The namespace of an entry whose text was handed in, and what its entry point is written as. */
const WRITTEN = 'orivon-written'
/** The namespace of the module an entry that holds the SQLite engine is built behind, and what its entry point is written as. */
const WAITING = 'orivon-waiting'
/** How either of the two is named: `namespace:entry name`. */
const NOT_A_FILE = new RegExp(`^(?:${WRITTEN}|${WAITING}):`)
/** The package whose engine fetches `sqlite3.wasm` beside the module that holds its code. */
const SQLITE_ENGINE = '/@sqlite.org/sqlite-wasm/'
/** The shim's module that waits for the engine, by the name its plugin resolves: one `await` outside every function, so what is imported after it runs once the engine has started. */
const SQLITE_READY = 'orivon-node-shim/sqlite-ready'
const HASH_LENGTH = 8
/** What the shim's plugin names its warning for a program whose synchronous calls need a helper served beside the bundle. */
const SYNC_WARNING = 'orivon-shim-sync-agent'
/** The helper, and the module it loads to run a synchronous child, by the names the shim asks for them. */
const SYNC_AGENT = 'orivon-shim-sync-agent.js'
const SYNC_RUN = 'orivon-shim-sync-run.js'
/** Files the code of an Electron app's part imports that are no code: pictures, fonts and sounds. Each is a `data:` address in the bundle, as a packager that inlines them gives it. */
const INLINED: Readonly<Record<string, Loader>> = Object.fromEntries(['apng', 'avif', 'bmp', 'gif', 'ico', 'jpeg', 'jpg', 'mp3', 'ogg', 'otf', 'png', 'svg', 'ttf', 'wav', 'webp', 'woff', 'woff2'].map((type) => [`.${type}`, 'dataurl']))
const LOADERS: Readonly<Record<string, Loader>> = { '.ts': 'ts', '.mts': 'ts', '.cts': 'ts', '.tsx': 'tsx', '.jsx': 'jsx' }

const posix = (path: string): string => path.split(sep).join('/')

function real (path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

/** The shim's plugin module and the name of its package, from the shim's folder: its main export, as Node resolves the package's own name there. */
async function shimBundler (shim: string): Promise<{ bundler: ShimBundler, name: string }> {
  try {
    const manifest: unknown = JSON.parse(readFileSync(join(shim, 'package.json'), 'utf8'))
    const name = isFields(manifest) && typeof manifest['name'] === 'string' ? manifest['name'] : ''
    const loaded: unknown = await import(pathToFileURL(createRequire(join(shim, 'package.json')).resolve(name)).href)
    if (isFields(loaded) && typeof loaded['orivonShimPlugin'] === 'function') return { bundler: loaded as unknown as ShimBundler, name }
  } catch {
    // No package.json, no main export or one that does not load: said below, by the folder.
  }
  throw new Error(words.bundleShimNoPlugin(shim))
}

/** An entry that is no file read as it is: its text, and the source file whose folder its imports resolve from. */
interface EntryText { text: string, source: string }

/**
 * The module an entry that holds the SQLite engine is built behind. The engine starts asynchronously and a database opens at once,
 * so the shim's module that waits for the engine is imported first, and the entry, named `from`, after it: whatever the entry's
 * first statement is, the engine is there. What the entry exports is passed on as the entry alone would export it: a CommonJS
 * file's `module.exports` as the default, an ES module's names, with its default where it has one.
 */
function waitingText (from: string, entry: { commonJs: boolean, default: boolean }): string {
  const named = JSON.stringify(from)
  const passedOn = entry.commonJs ? [`export default require(${named})`] : [`export * from ${named}`, ...(entry.default ? [`export { default } from ${named}`] : [])]
  return [`import ${JSON.stringify(SQLITE_READY)}`, ...passedOn, ''].join('\n')
}

/**
 * Answers each entry that is no file read as it is, by its entry name: one whose text was handed in (`written`), and the module one
 * that holds the SQLite engine is built behind (`waiting`), which imports the entry itself, a written one by the name of its
 * entry point.
 */
function entryPlugin (written: ReadonlyMap<string, EntryText>, waiting: ReadonlyMap<string, EntryText>): Plugin {
  return {
    name: WRITTEN,
    setup (build) {
      build.onResolve({ filter: NOT_A_FILE }, (args) => {
        const at = args.path.indexOf(':')
        return args.kind === 'entry-point' || args.namespace === WAITING ? { path: args.path.slice(at + 1), namespace: args.path.slice(0, at) } : undefined
      })
      build.onLoad({ filter: /.*/, namespace: WRITTEN }, (args) => {
        const entry = written.get(args.path)
        return entry === undefined ? undefined : { contents: entry.text, loader: LOADERS[extname(entry.source).toLowerCase()] ?? 'js', resolveDir: dirname(entry.source) }
      })
      build.onLoad({ filter: /.*/, namespace: WAITING }, (args) => {
        const entry = waiting.get(args.path)
        return entry === undefined ? undefined : { contents: entry.text, loader: 'js', resolveDir: dirname(entry.source) }
      })
    }
  }
}

/** `text` with each absolute path it quotes written as a finding shows the file. */
const withShownPaths = (text: string, shown: (file: string) => string): string =>
  text.replace(/"(?:[^"\\\n]|\\.)*"/g, (quoted) => {
    const value = JSON.parse(quoted) as string
    return isAbsolute(value) && existsSync(value) ? JSON.stringify(shown(value)) : quoted
  })

/**
 * The source map esbuild wrote for a script, made the one any computer writes: it names the file the script was renamed to, and each
 * of its sources as `shown` names a file. esbuild writes a source from `from`, the folder of the script, and one on another drive of
 * Windows, which no relative path reaches, as a `file:` address with its whole path on this computer.
 */
export function stableMap (text: string, file: string, from: string, shown: (file: string) => string): string {
  const map = JSON.parse(text) as Record<string, unknown>
  const sources = Array.isArray(map['sources']) ? map['sources'] as string[] : []
  const contents = map['sourcesContent']
  const fileOf = (source: string): string | undefined => source.startsWith('file:') ? fileURLToPath(source) : NAMESPACED.test(source) ? undefined : resolve(from, source)
  const files = sources.map(fileOf)
  return `${JSON.stringify({
    ...map,
    file: basename(file),
    sources: sources.map((source, index) => (files[index] === undefined ? source : shown(files[index]))),
    // A module that is no file is the shim's own text, which names the files it loads by their paths on this computer.
    ...(Array.isArray(contents) ? { sourcesContent: contents.map((content: unknown, index) => (files[index] === undefined && typeof content === 'string' ? withShownPaths(content, shown) : content)) } : {})
  })}\n`
}

/**
 * Whether the shim's plugin takes `replace`: asked of it with a made-up package handed one, never of its version. The same
 * releases take `deferAddons`.
 */
async function takesReplacements (bundler: ShimBundler, engine: Awaited<ReturnType<typeof loadEngine>>): Promise<boolean> {
  const dir = mkdtempSync(join(tmpdir(), 'orivon-sdk-probe-'))
  try {
    writeFileSync(join(dir, 'package.json'), '{"name":"orivon-sdk-probe"}\n')
    writeFileSync(join(dir, 'probe.js'), 'module.exports = "orivon-sdk-probe-taken"\n')
    const built = await engine.esbuild.build({
      stdin: { contents: 'require("orivon-sdk-probe-replaced")', loader: 'js', resolveDir: dir },
      bundle: true,
      write: false,
      format: 'iife',
      logLevel: 'silent',
      plugins: [bundler.orivonShimPlugin({ replace: { 'orivon-sdk-probe-replaced': join(dir, 'probe.js') } })]
    })
    return built.outputFiles?.[0]?.text.includes('orivon-sdk-probe-taken') === true
  } catch {
    return false
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Whether the plugin of the shim at `shim` takes what a project's plugins replace and defer, asked of it with the esbuild a build of `projectDir` uses. */
export async function shimTakesReplacements (shim: string, projectDir: string): Promise<boolean> {
  const { bundler } = await shimBundler(shim)
  return takesReplacements(bundler, await loadEngine(projectDir, shim))
}

/** The bundler for `project`: its own `esbuild` when it resolves one, else `esbuild-wasm`. `shim` is the shim's folder. */
export async function ownBundler (project: Project, shim: string, extras: BundleExtras = {}): Promise<WritingBundler> {
  const asked = extrasOf(extras)
  const { bundler, name: shimName } = await shimBundler(shim)
  const engine = await loadEngine(project.dir, shim)
  const root = real(project.dir)
  const shimDir = real(shim)
  const shimShown = isInside(root, shimDir) ? posix(relative(root, shimDir)) : shimDir
  /** A file as a finding shows it: from the project folder, or by its stable name when it lies outside. */
  const shown = (file: string): string => {
    const path = posix(relative(root, real(file)))
    return stableName(path, root, shimDir, shimName) ?? path
  }
  /** Asked once, and only of a project whose plugins ask for something. */
  let replacing: Promise<boolean> | undefined
  const replaces = (): Promise<boolean> => (replacing ??= takesReplacements(bundler, engine))
  let shared: Promise<boolean> | undefined
  /** Whether the shim's plugin builds a bundle over the shared runtime: asked once, of a bundle of one line. */
  const buildsShared = (): Promise<boolean> => {
    shared ??= engine.esbuild.build({
      stdin: { contents: 'require("path")', loader: 'js', resolveDir: root },
      bundle: true,
      write: false,
      format: 'iife',
      logLevel: 'silent',
      plugins: [bundler.orivonShimPlugin({ modules: 'shared' })]
    }).then((probe) => probe.outputFiles[0]?.text.includes(RUNTIME_REQUIRE) === true, () => false)
    return shared
  }

  /**
   * Writes the helpers `warned` names into `folder`, and answers the warnings that are left. The shim's plugin writes them only
   * when esbuild writes the bundle itself, and asks for them to be listed by hand: here the bundler writes each file, and the
   * site's `assets` is made from the files of its folder.
   */
  const placeSyncHelpers = async (warned: readonly Message[], folders: ReadonlySet<string>): Promise<Message[]> => {
    const left: Message[] = []
    for (const message of warned) {
      if (message.id !== SYNC_WARNING) {
        left.push(message)
      } else if (message.text.includes(SYNC_RUN)) {
        const built = await engine.esbuild.build({ absWorkingDir: root, entryPoints: [join(shimDir, 'src/shim/child-process/sync-run.ts')], bundle: true, write: false, format: 'esm', platform: 'browser', minify: true, legalComments: 'eof', logLevel: 'silent', plugins: [bundler.orivonShimPlugin()] })
        for (const folder of folders) writeFileSync(join(folder, SYNC_RUN), built.outputFiles[0]?.text ?? '')
      } else {
        const agent = bundler.shimAssets?.().find((asset) => asset.name === SYNC_AGENT)
        if (agent === undefined) left.push(message)
        else for (const folder of folders) copyFileSync(agent.path, join(folder, SYNC_AGENT))
      }
    }
    return left
  }

  async function bundle (input: OwnBundleInput, written: Readonly<Record<string, string>> = {}): Promise<OwnBundleResult> {
    const names = Object.keys(input.entries).sort()
    const sources = names.map((name) => real(input.entries[name] as string))
    const first = shown(sources[0] ?? root)
    const notes: BundleNote[] = []
    /** What the parts of an Electron app take that a page's scripts do not: `.wasm` imports, Vite's globs, and pictures (`INLINED`). */
    const wasm = input.role === 'page' ? undefined : wasmImports(root, shown)
    const nothing = (problems: Finding[], topLevelAwait = false, inputs: readonly string[] = sources): OwnBundleResult => ({ files: {}, inputs: [...new Set(inputs)].sort(), topLevelAwait, problems, notes: [...notes] })
    if ((input.shimModules === 'shared' || input.dirname !== null) && !await buildsShared()) return nothing([problem(shimShown, words.bundleShimNotShared(shim))])
    if (Object.keys(asked).length > 0 && !await replaces()) return nothing([problem(shimShown, words.bundleShimNoReplace(shim))])
    const texts = new Map(names.flatMap((name, index) => (written[name] === undefined ? [] : [[name, { text: written[name], source: sources[index] as string }] as const])))
    /** Where a message of esbuild's is about: the file from the project folder and the line; an entry that is no file read as it is is shown as its source file. */
    const placeOf = (message: Message): string => {
      const at = message.location
      if (at === null) return first
      const named = at.namespace === '' || at.namespace === 'file' ? at.file : `${at.namespace}:${at.file}`
      const entry = NOT_A_FILE.test(named) ? sources[names.indexOf(named.replace(NOT_A_FILE, ''))] : undefined
      return `${entry === undefined ? stableName(named, root, shimDir, shimName) ?? named : shown(entry)}:${String(at.line)}`
    }
    const warningsOf = (messages: readonly Message[]): Finding[] => messages.map((message) => warning(placeOf(message), message.text))
    /** The options of one build; `waiting` holds, by entry name, the module each entry that holds the SQLite engine is built behind. */
    const optionsFor = (waiting: ReadonlyMap<string, EntryText>): BuildOptions => {
      const shimPlugin = bundler.orivonShimPlugin({ ...asked, modules: input.shimModules, role: input.role, forks: false, ...(input.dirname === null ? {} : { dirname: input.dirname, appRoot: project.dir }), standIns: notes })
      return {
      absWorkingDir: root,
      entryPoints: names.map((name, index) => ({ in: waiting.has(name) ? `${WAITING}:${name}` : texts.has(name) ? `${WRITTEN}:${name}` : sources[index] as string, out: name })),
      outdir: input.outDir,
      bundle: true,
      write: false,
      metafile: true,
      logLevel: 'silent',
      format: input.format,
      // A page of its own is a web page, so a package gives it the build it gives a browser; the code of an Electron app was written for Node.
      platform: input.role === 'page' && input.shimModules === 'bundled' ? 'browser' : 'node',
      define: input.define,
      alias: input.alias,
      ...(wasm === undefined ? {} : { loader: INLINED }),
      // A script a page forks is bundled by `bundle/forked.ts`, at the address its fork writes, so the shim's plugin is told to
      // bundle none of its own.
      plugins: [entryPlugin(texts, waiting), siteLibrary, ...(input.role === 'page' ? [] : [umdModule]), ...(input.addons === undefined ? [] : [addonStubs(input.addons.stubs, input.addons.loaders)]), ...realBuffer(shimDir), ...(Object.keys(extras.wraps ?? {}).length === 0 ? [] : [wrappedImports(extras.wraps ?? {}, extras.kept ?? {}, shimDir)]), ...(asked.replace === undefined ? [] : [keptImports(asked.replace, extras.kept ?? {})]), ...(wasm === undefined ? [shimPlugin] : [wasm.plugin, withGlobs(shimPlugin, root, input.alias)])],
      // A process runs in a Worker that reads a classic bundle's exports at one global, and whose `require` knows the app's other
      // listed files by path: an `import()` whose path the build cannot read becomes a call of that `require`.
      ...(input.role === 'process' ? { supported: { 'dynamic-import': false }, ...(input.format === 'iife' ? { globalName: PROCESS_EXPORTS } : {}) } : {}),
      // The notice of a package that asks for one stays at the end of the file, as in a bundle that is read.
      ...(input.minify === true ? { minify: true, keepNames: true, legalComments: 'eof' as const } : {}),
      ...(input.sourceMaps === true ? { sourcemap: 'external' as const } : {})
      }
    }
    type Built = { outputFiles: OutputFile[], metafile: Metafile, warnings: Message[] } | { errors: Message[], warnings: Message[] }
    /** One build; `awaits` says whether an `await` outside every function is taken, and esbuild's own parser says where there is one when it is not. */
    const attempt = async (awaits: boolean, waiting: ReadonlyMap<string, EntryText> = new Map()): Promise<Built> => {
      const options = optionsFor(waiting)
      try {
        const built = await engine.esbuild.build({ ...options, ...(awaits ? {} : { supported: { ...options.supported, 'top-level-await': false } }) })
        return { outputFiles: built.outputFiles ?? [], metafile: built.metafile as Metafile, warnings: built.warnings }
      } catch (failure) {
        const { errors, warnings } = failure as Partial<BuildFailure>
        if (!Array.isArray(errors)) throw failure
        return { errors, warnings: warnings ?? [] }
      }
    }
    /** Whether a built module holds an `await` outside every function: what esbuild says when it is told to write none. */
    const holdsAwait = async (text: string): Promise<boolean> => await engine.esbuild.transform(text, { loader: 'js', format: 'esm', supported: { 'top-level-await': false }, logLevel: 'silent' })
      .then(() => false, (failure: unknown) => (failure as Partial<BuildFailure>).errors?.some((error) => error.text.startsWith(words.BUNDLE_AWAIT)) === true)
    /** What a build that failed said, as nothing written: each error but an `await` outside every function, which `topLevelAwait` carries. */
    const refused = (failed: { errors: Message[], warnings: Message[] }, topLevelAwait: boolean): OwnBundleResult => {
      const said = failed.errors.filter((error) => !error.text.startsWith(words.BUNDLE_AWAIT))
      const located = failed.errors.flatMap((error) => (error.location !== null && (error.location.namespace === '' || error.location.namespace === 'file') && !NAMESPACED.test(error.location.file) ? [resolve(root, error.location.file)] : []))
      const problems = said.map((error) => problem(placeOf(error), words.BUNDLE_UNMAPPED.exec(error.text)?.[1] ?? error.text))
      return nothing([...problems, ...warningsOf(failed.warnings)], topLevelAwait, [...sources, ...located])
    }
    /** What a build wrote for the entry `name`, as its metafile tells it. */
    const chunkOf = (metafile: Metafile, name: string): Metafile['outputs'][string] | undefined => metafile.outputs[posix(relative(root, join(input.outDir, `${name}.js`)))]
    const holdsEngine = (metafile: Metafile, name: string): boolean => Object.keys(chunkOf(metafile, name)?.inputs ?? {}).some((held) => `/${held}`.includes(SQLITE_ENGINE))
    // A module may `await` outside every function, and the shim's own wait before a page's program does: it is built once, as it
    // is, and what was written says whether it holds one. A script cannot, and its first build says where the `await` is.
    let built: Built
    try {
      built = await attempt(input.format === 'esm')
    } catch (error) {
      return nothing([problem(first, (error as Error).message)])
    }
    let topLevelAwait = false
    if (input.format === 'esm' && !('errors' in built)) {
      for (const file of built.outputFiles) topLevelAwait ||= file.path.endsWith('.js') && await holdsAwait(file.text)
    } else if ('errors' in built) {
      if (input.format === 'esm') built = await attempt(false) as typeof built
      const failed = built as { errors: Message[], warnings: Message[] }
      const awaiting = failed.errors.filter((error) => error.text.startsWith(words.BUNDLE_AWAIT))
      topLevelAwait = awaiting.length > 0
      if (topLevelAwait && awaiting.length === failed.errors.length && input.format === 'iife') return nothing([problem(placeOf(awaiting[0] as Message), words.bundleAwaitInScript), ...warningsOf(failed.warnings)], true)
    }
    if ('errors' in built) return refused(built, topLevelAwait)
    if (input.format === 'esm') {
      // Which entries hold the engine is known only from a bundle, and so is what each exports: such an entry is built a second time.
      const { metafile } = built
      const waiting = new Map(names.flatMap((name, index) => {
        const chunk = chunkOf(metafile, name)
        if (chunk === undefined || !holdsEngine(metafile, name)) return []
        // The shim's plugin may stand a module of its own in for an entry, which waits and then imports the file: the file is asked.
        const held = metafile.inputs[chunk.entryPoint ?? '']?.imports.find((one) => one.original?.startsWith(SHIM_HELD) === true)
        const entry = { commonJs: metafile.inputs[held?.path ?? chunk.entryPoint ?? '']?.format === 'cjs', default: chunk.exports.includes('default') }
        const source = sources[index] as string
        return [[name, { text: waitingText(texts.has(name) ? `${WRITTEN}:${name}` : `./${basename(source)}`, entry), source }] as const]
      }))
      if (waiting.size > 0) built = await attempt(true, waiting)
      if ('errors' in built) return refused(built, topLevelAwait)
    }

    const { metafile, outputFiles } = built
    const problems: Finding[] = []
    const inputNames = Object.keys(metafile.inputs)
    const scripts = new Map(names.map((name) => [join(input.outDir, `${name}.js`), name]))
    const maps = new Map<string, string>([...scripts].map(([path, name]) => [`${path}.map`, name]))
    const extra = outputFiles.filter((file) => !scripts.has(file.path) && !maps.has(file.path))
    if (extra.length > 0) return nothing(extra.map((file) => problem(first, words.bundleNotScript(posix(relative(input.outDir, file.path))))), topLevelAwait)
    const files: Record<string, string> = {}
    for (const [index, name] of names.entries()) {
      const output = outputFiles.find((file) => scripts.get(file.path) === name)
      if (output === undefined) return nothing([problem(shown(sources[index] as string), words.bundleNoOutput)], topLevelAwait)
      const text = withStableNames(output.text, inputNames, root, shimDir, shimName)
      const file = `${name}.${createHash('sha256').update(text, 'utf8').digest('hex').slice(0, HASH_LENGTH)}.js`
      const map = outputFiles.find((candidate) => maps.get(candidate.path) === name)
      try {
        mkdirSync(dirname(join(input.outDir, file)), { recursive: true })
        writeFileSync(join(input.outDir, file), map === undefined ? text : `${text}${text.endsWith('\n') ? '' : '\n'}//# sourceMappingURL=${basename(file)}.map\n`)
        if (map !== undefined) writeFileSync(join(input.outDir, `${file}.map`), stableMap(map.text, file, dirname(join(input.outDir, `${name}.js`)), shown))
        if (holdsEngine(metafile, name)) {
          if (input.format === 'iife') problems.push(warning(shown(sources[index] as string), words.bundleSqliteInScript))
          else for (const asset of bundler.shimAssets?.() ?? []) copyFileSync(asset.path, join(input.outDir, dirname(file), asset.name))
        }
      } catch (error) {
        return nothing([problem(posix(relative(root, join(input.outDir, file))), words.cannotWrite(file, (error as Error).message))], topLevelAwait)
      }
      files[name] = file
    }
    try {
      const folders = new Set(Object.values(files).map((file) => join(input.outDir, dirname(file))))
      problems.unshift(...warningsOf(await placeSyncHelpers(built.warnings, folders)))
    } catch (error) {
      return nothing([problem(first, (error as Error).message)], topLevelAwait)
    }
    const placed = wasm?.written(metafile, new Set(Object.values(files).map((file) => join(input.outDir, dirname(file)))))
    const inputs = [...sources, ...(placed?.inputs ?? []), ...inputNames.filter((key) => !NAMESPACED.test(key)).map((key) => resolve(root, key))]
    const { startsPrograms, packagedPrograms } = bundler
    const programs = startsPrograms !== undefined && inputs.some((file) => startsPrograms(file)) ? packagedPrograms?.() ?? [] : []
    return {
      files, inputs: [...new Set(inputs)].sort(), edges: edgesOf(metafile, root), topLevelAwait, problems, notes: [...notes],
      ...(placed === undefined || placed.assets.length === 0 ? {} : { assets: placed.assets }),
      ...(programs.length === 0 ? {} : { programs })
    }
  }

  return { bundle, close: () => engine.release() }
}
