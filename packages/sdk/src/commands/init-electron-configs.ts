// The bundler configs of an Electron app, read for where its build writes what: webpack's (the file each entry becomes, the
// pages HtmlWebpackPlugin writes, the port of its dev server), Vite's (the index.html it builds, the port of its dev server)
// and tsconfig.json's (the folder tsc writes each source into). A config is a file a script names with --config, or one at
// its tool's usual name in the project's folder or a folder of it. Its exported object is read as written, with its paths
// resolved as the tool resolves them; a value the code computes some other way is not seen, and a default stands in for it.
import { existsSync, statSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import ts from 'typescript'
import { folded, inner, keyOf } from '../detect/fold.ts'
import type { Literal } from '../detect/types.ts'
import { HOLE, Reader } from './init-electron-eval.ts'
import type { Module } from './init-electron-eval.ts'
import { APART, programOf } from './init-electron-files.ts'
import { boundModule } from './init-electron-paths.ts'

/** `bundle` is electron-vite's config, one file with a Vite config for each of main, preload and renderer. */
export type Tool = 'webpack' | 'vite' | 'tsc' | 'bundle' | 'forge' | 'react' | 'angular' | 'vue' | 'next' | 'quasar' | 'packed' | 'parcel' | 'router'

export interface Config {
  tool: Tool
  /** Project-relative, posix. */
  file: string
  /** Each file an entry becomes, and its source, both project-relative; `preload` when the entry or its config is made for a preload. */
  entries: { built: string, source: string, preload: boolean }[]
  /** The pages it writes, project-relative. */
  pages: string[]
  /** Where its dev server listens. */
  server?: { host: string, port: number }
  /** Whether its dev server, run on this config as it is, starts more than the page: a plugin of the config or the config's own code starts Electron. */
  startsApp?: boolean
  /** The folder Vite has to be told is its root, from the app's, where neither the config nor the folder it runs in says so. */
  runsIn?: string
  /** The folder its pages are written into where the tool that runs it says so, and not the config itself. */
  outDir?: string
  /** tsc's: the source a built file is written from, and the folder a source is written into, both project-relative. */
  sourceOf?: (built: string) => string | undefined
  builtDirOf?: (source: string) => string | undefined
}

/** The name each tool reads its config from when no --config names one. */
export const USUAL_CONFIG: Readonly<Record<'webpack' | 'vite' | 'tsc' | 'bundle', RegExp>> = {
  webpack: /^webpack\.config\.[cm]?[jt]s$/,
  vite: /^vite\.config\.[cm]?[jt]s$/,
  tsc: /^tsconfig\.json$/,
  bundle: /^electron\.vite\.config\.[cm]?[jt]s$/
}
/** A webpack config by its name, in the project's folder or a folder of it: `webpack.main.config.js` as well as `webpack.config.js`. */
const WEBPACK_NAME = /(?:^|\.)(?:webpack|rspack)(?:\.[\w-]+)+\.[cm]?[jt]s$/
/** A Vite config by its name, wherever it is: `vite.renderer.config.ts` as well as `vite.config.ts`. */
const VITE_NAME = /^vite(?:\.[\w-]+)*\.config(?:\.[\w-]+)*\.[cm]?[jt]s$/
/** The plugins that build main and the preload beside a page of Vite, and start Electron when Vite serves. */
const BESIDE_PLUGIN = /^vite-(?:plugin-electron|electron-plugin)(?:\/(?!renderer|plugin)|$)/
const DEFAULT_PORT = { webpack: 8080, vite: 5173 } as const
const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']

/** `path` as written from the project's folder, posix; undefined for a path outside it. */
export function inProject (root: string, path: string): string | undefined {
  const from = relative(root, resolve(root, path))
  return from === '' || from.startsWith('..') || isAbsolute(from) ? undefined : from.split(sep).join('/')
}

export const isFile = (path: string): boolean => existsSync(path) && statSync(path).isFile()

interface Read { object: ts.ObjectLiteralExpression, mod: Module }

/** The objects reached from `from` by the keys `keys`, one after the other. */
export const nested = (reader: Reader, from: readonly Read[], ...keys: readonly string[]): Read[] =>
  keys.reduce<Read[]>((at, key) => at.flatMap((one) => reader.objectsAt(one.object, one.mod, key)), [...from])

/** The texts of the key `key` of any of `from`. */
export const textsOf = (reader: Reader, from: readonly Read[], key: string): string[] => from.flatMap((one) => reader.textsAt(one.object, one.mod, key))

/** The literal the key `key` of any of `from` is written as. */
function literalAt (reader: Reader, from: readonly Read[], key: string): Literal | undefined {
  for (const { object, mod } of from) {
    for (const { node, mod: where } of reader.at(object, mod, key)) {
      const value = folded(node, { scopes: where.scopes })
      if (value !== undefined) return value
    }
  }
  return undefined
}

/** The dev server a config's `devServer` or `server` object describes, over the tool's defaults. */
function serverOf (reader: Reader, from: readonly Read[], port: number): { host: string, port: number } {
  const written = literalAt(reader, from, 'port') ?? textsOf(reader, from, 'port').at(-1)
  const host = literalAt(reader, from, 'host')
  const number = typeof written === 'number' ? written : typeof written === 'string' && /^\d+$/.test(written) ? Number(written) : port
  return { host: typeof host === 'string' && host !== '' && host !== '0.0.0.0' ? host : 'localhost', port: number }
}

/** Each entry of a bundler's `entry` or `input` with its name: a single one is `main`; the last of a list is the one webpack exports. */
function entriesOf (reader: Reader, from: readonly Read[], key: string): { name: string, source: string }[] {
  const sourceOf = (node: ts.Expression, mod: Module): string | undefined => {
    const at = inner(node, true)
    if (ts.isArrayLiteralExpression(at)) {
      const last = at.elements.at(-1)
      return last === undefined || ts.isSpreadElement(last) ? undefined : sourceOf(last, mod)
    }
    if (ts.isObjectLiteralExpression(at)) return reader.textsAt(at, mod, 'import').at(0)
    return reader.texts(at, mod).find((text) => !text.includes(HOLE))
  }
  return from.flatMap(({ object, mod }) => reader.at(object, mod, key)).flatMap(({ node, mod }) => {
    const objects = ts.isArrayLiteralExpression(inner(node, true)) ? [] : reader.objects(node, mod)
    if (objects.length === 0) {
      const source = sourceOf(node, mod)
      return source === undefined ? [] : [{ name: 'main', source }]
    }
    return objects.flatMap((one) => one.object.properties.flatMap((member) => {
      const name = member.name === undefined ? undefined : keyOf(member.name as ts.PropertyName)
      const source = ts.isPropertyAssignment(member) ? sourceOf(member.initializer, one.mod) : undefined
      return name === undefined || source === undefined ? [] : [{ name, source }]
    }))
  })
}

/** Whether `node` makes the plugin that writes a page, by the module its name is bound to or by its own name: HtmlWebpackPlugin, and Rspack's of the same options. */
function isHtmlPlugin (node: ts.Node, mod: Module): node is ts.NewExpression {
  if (!ts.isNewExpression(node)) return false
  if (ts.isPropertyAccessExpression(node.expression)) return node.expression.name.text === 'HtmlRspackPlugin'
  if (!ts.isIdentifier(node.expression)) return false
  const bound = boundModule(node.expression, mod.scopes)
  return bound === undefined ? /^Html(?:Webpack|Rspack)?Plugin$/.test(node.expression.text) : bound.specifier === 'html-webpack-plugin' || bound.member === 'HtmlRspackPlugin'
}

/** Every node of `tree` that `holds` for. */
export function nodesOf<Kind extends ts.Node> (tree: ts.SourceFile, holds: (node: ts.Node) => node is Kind): Kind[] {
  const found: Kind[] = []
  const visit = (node: ts.Node): void => {
    if (holds(node)) found.push(node)
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return found
}

/** Whether the code of a config starts a program itself, or asks for Electron: serving with it as it is may open the app. */
const startsOther = (mod: Module): boolean => /['"](?:node:)?child_process['"]|['"](?:execa|cross-spawn|electron|electron-connect)['"]/.test(mod.tree.text)

/** `path`, a source as a config names it, with the extension of the file it is when it is written without one. */
export function sourceFile (root: string, path: string): string {
  if (isFile(join(root, path))) return path
  return [...SOURCE_EXTENSIONS.map((extension) => path + extension), ...SOURCE_EXTENSIONS.map((extension) => `${path}/index${extension}`)].find((one) => isFile(join(root, one))) ?? path
}

function readWebpack (reader: Reader, mod: Module, file: string, root: string): Pick<Config, 'entries' | 'pages' | 'server' | 'startsApp'> {
  const all = reader.exported(mod)
  const outputs = nested(reader, all, 'output')
  const folderOf = (from: readonly Read[]): string | undefined => textsOf(reader, from, 'path').at(0)
  const shared = folderOf(outputs)
  const placed = (one: Read): { out: string, filename: string } => {
    const output = nested(reader, [one], 'output')
    return { out: resolve(root, folderOf(output) ?? shared ?? 'dist'), filename: textsOf(reader, output, 'filename').at(0) ?? textsOf(reader, outputs, 'filename').at(0) ?? '[name].js' }
  }
  const entries = all.flatMap((one) => {
    const { out, filename } = placed(one)
    if (filename.replace('[name]', '').includes('[')) return []
    const context = resolve(root, textsOf(reader, [one], 'context').at(0) ?? '.')
    const marks = [basename(file), ...textsOf(reader, [one], 'name'), ...textsOf(reader, [one], 'target').filter((target) => target.startsWith('electron-preload'))]
    return entriesOf(reader, [one], 'entry').flatMap(({ name, source }) => {
      const built = inProject(root, join(out, filename.replace('[name]', name)))
      const from = inProject(root, resolve(context, source))
      return built === undefined || from === undefined ? [] : [{ built, source: sourceFile(root, from), preload: marks.some((mark) => /preload/i.test(mark)) || /preload/i.test(name) }]
    })
  })
  // A plugin may stand in a list a condition or a call adds to, so each one the code makes is taken: of the object it stands in, else of the first that writes a folder.
  const modules = [...new Set([mod, ...all.map((one) => one.mod)])]
  const pages = modules.flatMap((where) => nodesOf(where.tree, (node): node is ts.NewExpression => isHtmlPlugin(node, where)).flatMap((plugin) => {
    const owner = all.find((one) => one.mod === where && plugin.pos >= one.object.pos && plugin.end <= one.object.end)
    const out = owner === undefined ? resolve(root, shared ?? 'dist') : placed(owner).out
    const options = plugin.arguments?.[0] === undefined ? [] : reader.objects(plugin.arguments[0], where)
    const named = options.flatMap((one) => reader.at(one.object, one.mod, 'filename')).length > 0
    const names = named ? textsOf(reader, options, 'filename') : ['index.html']
    return names.flatMap((name) => inProject(root, resolve(out, name)) ?? [])
  }))
  const devServer = nested(reader, all, 'devServer')
  return { entries, pages: [...new Set(pages)], ...(devServer.length === 0 ? {} : { server: serverOf(reader, devServer, DEFAULT_PORT.webpack) }), ...(startsOther(mod) ? { startsApp: true } : {}) }
}

/** The inputs of a Vite build, from `build.rollupOptions.input` (or Rolldown's) and `build.lib.entry`. */
const viteInputs = (reader: Reader, build: readonly Read[]): { name: string, source: string }[] => [
  ...entriesOf(reader, [...nested(reader, build, 'rollupOptions'), ...nested(reader, build, 'rolldownOptions')], 'input'),
  ...entriesOf(reader, nested(reader, build, 'lib'), 'entry')
]

const HTML = /\.html?$/i
const stemOfSource = (path: string): string => basename(path).replace(/\.[cm]?[jt]sx?$/, '')

/**
 * What one Vite config writes. `usual` is what stands where the config names no root and no folder to write, and `fromRoot`
 * whether that folder is from the app's (electron-vite's) and not from Vite's own root.
 */
function viteOf (reader: Reader, from: readonly Read[], root: string, usual: { root: string, out: string, fromRoot: boolean }): Pick<Config, 'entries' | 'pages' | 'server'> {
  const viteRoot = resolve(root, textsOf(reader, from, 'root').at(0) ?? usual.root)
  const build = nested(reader, from, 'build')
  const out = resolve(usual.fromRoot ? root : viteRoot, textsOf(reader, build, 'outDir').at(0) ?? usual.out)
  const inputs = viteInputs(reader, build)
  const at = (source: string): string => [resolve(viteRoot, source), resolve(root, source)].find(isFile) ?? resolve(viteRoot, source)
  const html = inputs.filter((one) => HTML.test(one.source)).map((one) => at(one.source))
  const pages = inputs.length > 0 ? html : [join(viteRoot, 'index.html')].filter(isFile)
  return {
    pages: [...new Set(pages.flatMap((page) => {
      const below = relative(viteRoot, page).split(sep).filter((part) => part !== '..').join('/')
      return inProject(root, join(out, below)) ?? []
    }))],
    entries: inputs.filter((one) => !HTML.test(one.source)).flatMap(({ name, source }) => {
      const path = inProject(root, at(source))
      const built = inProject(root, join(out, `${name === 'main' ? stemOfSource(source) : name}.js`))
      return path === undefined || built === undefined ? [] : [{ built, source: sourceFile(root, path), preload: /preload/i.test(path) }]
    }),
    server: serverOf(reader, nested(reader, from, 'server'), DEFAULT_PORT.vite)
  }
}

/** The files the plugin that builds main and the preload beside a Vite page writes, by each form of its options; undefined for a config without it. */
function pluginEntries (reader: Reader, mod: Module, root: string): Config['entries'] | undefined {
  const calls = nodesOf(mod.tree, (node): node is ts.CallExpression => ts.isCallExpression(node) && ts.isIdentifier(node.expression) && BESIDE_PLUGIN.test(boundModule(node.expression, mod.scopes)?.specifier ?? ''))
  if (calls.length === 0) return undefined
  return calls.flatMap((call) => call.arguments.flatMap((arg) => reader.objects(arg, mod))).flatMap((one) => {
    const parts = ['main', 'preload'].flatMap((key) => nested(reader, [one], key))
    return (parts.length > 0 ? parts : [one]).flatMap((part) => {
      const build = [...nested(reader, [part], 'vite', 'build'), ...nested(reader, [part], 'options', 'build')]
      const out = textsOf(reader, build, 'outDir').at(0) ?? 'dist-electron'
      const sources = [...textsOf(reader, [part], 'entry'), ...textsOf(reader, [part], 'input'), ...viteInputs(reader, build).map((input) => input.source)]
      return sources.flatMap((source) => {
        const from = inProject(root, resolve(root, source))
        const built = inProject(root, resolve(root, out, `${stemOfSource(source)}.js`))
        return from === undefined || built === undefined ? [] : [{ built, source: sourceFile(root, from), preload: /preload/i.test(from) }]
      })
    })
  })
}

function readVite (reader: Reader, mod: Module, root: string): Pick<Config, 'entries' | 'pages' | 'server' | 'startsApp' | 'runsIn'> {
  // Vite's root is the folder it runs in, the app's, unless the page lies beside the config alone: it is given that folder then.
  const own = dirname(mod.file)
  const all = reader.exported(mod)
  const alone = own !== root && textsOf(reader, all, 'root').length === 0 && !isFile(join(root, 'index.html')) && isFile(join(own, 'index.html'))
  const read = viteOf(reader, all, root, { root: alone ? own : root, out: 'dist', fromRoot: false })
  const beside = pluginEntries(reader, mod, root)
  return { ...read, ...(alone ? { runsIn: inProject(root, own) ?? '.' } : {}), entries: [...read.entries, ...(beside ?? [])], ...(beside !== undefined || startsOther(mod) ? { startsApp: true } : {}) }
}

/** electron-vite's config: a Vite config each for main, the preload and the renderer, over the folders it takes when one is left out. */
function readBundle (reader: Reader, mod: Module, root: string): Pick<Config, 'entries' | 'pages' | 'server'> {
  const all = reader.exported(mod)
  const part = (key: 'main' | 'preload'): Config['entries'] => {
    const from = nested(reader, all, key)
    const read = viteOf(reader, from, root, { root, out: `out/${key}`, fromRoot: true }).entries
    if (read.length > 0) return read.map((entry) => ({ ...entry, preload: key === 'preload' }))
    const out = textsOf(reader, nested(reader, from, 'build'), 'outDir').at(0) ?? `out/${key}`
    const source = ['index', key].map((name) => sourceFile(root, `src/${key}/${name}`)).find((path) => isFile(join(root, path)))
    const built = source === undefined ? undefined : inProject(root, resolve(root, out, `${stemOfSource(source)}.js`))
    return source === undefined || built === undefined ? [] : [{ built, source, preload: key === 'preload' }]
  }
  const { pages, server } = viteOf(reader, nested(reader, all, 'renderer'), root, { root: 'src/renderer', out: 'out/renderer', fromRoot: true })
  return { entries: [...part('main'), ...part('preload')], pages, ...(server === undefined ? {} : { server }) }
}

function readTsconfig (file: string, root: string): Config | undefined {
  const read = ts.readConfigFile(file, (path) => ts.sys.readFile(path))
  if (read.error !== undefined) return undefined
  const options = ts.parseJsonConfigFileContent(read.config, ts.sys, dirname(file), undefined, file).options
  if (options.outDir === undefined || options.noEmit === true) return undefined
  const outDir = options.outDir
  const rootDir = options.rootDir ?? dirname(file)
  const within = (from: string, path: string): string | undefined => {
    const rel = relative(from, resolve(root, path))
    return rel.startsWith('..') || isAbsolute(rel) ? undefined : rel
  }
  return {
    tool: 'tsc',
    file: inProject(root, file) ?? basename(file),
    entries: [],
    pages: [],
    sourceOf: (built) => {
      const rel = /\.[cm]?js$/.test(built) ? within(outDir, built) : undefined
      const base = rel?.replace(/\.[cm]?js$/, '')
      const found = base === undefined ? undefined : SOURCE_EXTENSIONS.map((extension) => join(rootDir, base + extension)).find(isFile)
      return found === undefined ? undefined : inProject(root, found)
    },
    builtDirOf: (source) => {
      const rel = within(rootDir, source)
      return rel === undefined ? undefined : inProject(root, dirname(join(outDir, rel)))
    }
  }
}

/** The config of `tool` in `file`, read; undefined when it cannot be. */
function readConfig (tool: Tool, file: string, root: string, open: (file: string) => Module | undefined, reader: Reader): Config | undefined {
  if (tool === 'tsc') return readTsconfig(file, root)
  const mod = open(file)
  if (mod === undefined) return undefined
  const read = tool === 'vite' ? readVite(reader, mod, root) : tool === 'bundle' ? readBundle(reader, mod, root) : readWebpack(reader, mod, file, root)
  return { tool, file: inProject(root, file) ?? basename(file), ...read }
}

function toolOf (file: string): Tool | undefined {
  const name = basename(file)
  if (WEBPACK_NAME.test(name)) return 'webpack'
  if (USUAL_CONFIG.bundle.test(name)) return 'bundle'
  if (VITE_NAME.test(name)) return 'vite'
  return file === 'tsconfig.json' ? 'tsc' : undefined
}

/**
 * The configs of the project in `root`: each one `named` (by scripts, project-relative) and each at a usual name among
 * `files` (the project's own), read once, in that order; `main` is the built main, whose own folder may be a package.
 */
export function readConfigs (root: string, files: readonly string[], named: readonly { tool: Tool, file: string }[], main = ''): Config[] {
  const program = programOf(root, new Map(), (file) => dirname(file))
  const reader = new Reader(program)
  // A folder with a package.json of its own is another package, which may write the page for this one.
  const packages = new Set(files.filter((file) => basename(file) === 'package.json' && file.includes('/')).map((file) => dirname(file)))
  const apart = (file: string): boolean => packages.has(dirname(file)) && !main.startsWith(`${dirname(file)}/`)
  const usual = files.filter((file) => !APART.test(file) && !apart(file)).flatMap((file) => {
    const tool = toolOf(file)
    return tool === undefined ? [] : [{ tool, file }]
  })
  const seen = new Set<string>()
  return [...named, ...usual].flatMap(({ tool: said, file }) => {
    const tool = said === 'vite' && USUAL_CONFIG.bundle.test(basename(file)) ? 'bundle' : said
    const key = `${tool}\0${file}`
    if (seen.has(key) || !isFile(join(root, file))) return []
    seen.add(key)
    const config = readConfig(tool, join(root, file), root, program.open, reader)
    return config === undefined ? [] : [config]
  })
}

const stemOf = (path: string): string => path.replace(/\.[cm]?js$/, '')

/** The source the configs build into `built`, and the config that does, when one does; a bundler may write `.cjs` or `.mjs` where its config names no extension. */
export function builtFrom (configs: readonly Config[], built: string): { source: string, config: Config } | undefined {
  for (const same of [(path: string) => path === built, (path: string) => stemOf(path) === stemOf(built)]) {
    for (const config of configs) {
      const source = config.entries.find((entry) => same(entry.built))?.source ?? config.sourceOf?.(built)
      if (source !== undefined) return { source, config }
    }
  }
  return undefined
}
