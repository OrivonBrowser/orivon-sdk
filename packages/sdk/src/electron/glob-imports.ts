// Vite's `import.meta.glob` in the source of an app that Vite builds: Vite replaces the call, when it builds, by an object of the
// files that match, so a bundle made from source has to. Each call is replaced by what the app's own Vite writes for it (its
// `vite:import-glob` plugin), so every form Vite takes is taken; the call alone is replaced, and the lines of the file stay where
// they are. The shim's plugin answers `onLoad` for the app's files itself, so this wraps that plugin and rewrites what it would
// hand the bundler. `?raw`, which such a call asks for its files as text, is answered here too.
import { readFileSync } from 'node:fs'
import { findPackageJSON } from 'node:module'
import { dirname, extname, isAbsolute, join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Loader, OnLoadArgs, OnLoadResult, Plugin, PluginBuild } from 'esbuild-wasm'
import ts from 'typescript'
import { parseSource } from '../detect/source.ts'
import { walk } from '../detect/walk.ts'
import { entryOf } from './harvest-child.ts'
import * as words from '../words.ts'

const RAW = 'orivon-raw'
const SOURCES = /\.(?:[cm]?[jt]s|[jt]sx)$/
/** What the shim's pass names `import.meta` in a file it has rewritten, which is the text this is then given. */
const SHIM_META = '__orivonImportMeta'
const MENTIONED = new RegExp(`(?:\\bimport\\.meta|${SHIM_META})\\.glob`)
const LOADERS: Readonly<Record<string, Loader>> = { '.ts': 'ts', '.mts': 'ts', '.cts': 'ts', '.tsx': 'tsx', '.jsx': 'jsx' }
const posix = (path: string): string => path.split(sep).join('/')

interface Transform {
  (this: unknown, code: string, id: string): Promise<{ code: string } | null | undefined>
}
type Glob = (code: string, id: string, resolve: (id: string) => string) => Promise<string>

/** The glob transform of the Vite installed where `from` or the project can import it; else why there is none, as a problem says it. */
async function viteGlob (root: string, from: string): Promise<Glob | string> {
  let broken: string | undefined
  for (const at of [from, join(root, '_')]) {
    try {
      const manifest = findPackageJSON('vite', pathToFileURL(at))
      const entry = manifest === undefined ? undefined : entryOf(JSON.parse(readFileSync(manifest, 'utf8')) as Record<string, unknown>)
      if (manifest === undefined || entry === undefined) continue
      const vite = await import(pathToFileURL(join(manifest, '..', entry)).href) as { resolveConfig (config: unknown, command: string): Promise<{ plugins: readonly { name: string, transform?: unknown }[] }> }
      // Vite sets this when it builds; the SDK's own process keeps what it had.
      const before = process.env['NODE_ENV']
      const config = await vite.resolveConfig({ configFile: false, root, logLevel: 'silent' }, 'build')
      if (before === undefined) delete process.env['NODE_ENV']
      else process.env['NODE_ENV'] = before
      const found = config.plugins.find((one) => one.name === 'vite:import-glob')?.transform
      const transform = (typeof found === 'object' && found !== null ? (found as { handler?: unknown }).handler : found) as Transform | undefined
      if (typeof transform !== 'function') {
        broken ??= 'it has no transform of import.meta.glob'
        continue
      }
      return async (code, id, resolve) => {
        const context = { resolve: (asked: string) => Promise.resolve({ id: resolve(asked) }), environment: {}, error: (error: unknown) => { throw error }, warn: () => {} }
        return (await transform.call(context, code, id))?.code ?? code
      }
    } catch (error) {
      // The next place is asked; none is a problem at the line that calls. `findPackageJSON` throws where there is no Vite at all.
      if ((error as NodeJS.ErrnoException).code !== 'ERR_MODULE_NOT_FOUND' || installed(at)) broken ??= (error as Error).message.split('\n')[0]
    }
  }
  return broken === undefined ? words.electronGlobNoVite : words.electronGlobViteBroken(broken)
}

/** Whether a Vite is installed where `from` can import one. */
function installed (from: string): boolean {
  try {
    return findPackageJSON('vite', pathToFileURL(from)) !== undefined
  } catch {
    return false
  }
}

const isMeta = (node: ts.Expression): boolean =>
  (ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword) || (ts.isIdentifier(node) && node.text === SHIM_META)

/** Each `import.meta.glob(...)` call of `tree`, outermost first, in the order they are written. */
function callsIn (tree: ts.SourceFile): ts.CallExpression[] {
  const calls: ts.CallExpression[] = []
  walk(tree, (node) => {
    if (!(ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'glob' && isMeta(node.expression.expression))) return undefined
    calls.push(node)
    return 'skip'
  })
  return calls
}

/** The name a config's aliases give `asked`, which Vite resolves a pattern by; `asked` where none does. */
function aliased (aliases: Readonly<Record<string, string>>, asked: string): string {
  for (const [name, to] of Object.entries(aliases)) {
    if (asked === name || asked.startsWith(`${name}/`)) return posix(to + asked.slice(name.length))
  }
  return asked
}

interface Rewritten { text: string, errors: { line: number, text: string }[] }

/** `text`, the source of `file`, with each glob call replaced; `undefined` where it holds none. */
export async function globbed (text: string, file: string, root: string, aliases: Readonly<Record<string, string>>): Promise<Rewritten | undefined> {
  if (!MENTIONED.test(text)) return undefined
  const tree = parseSource(text, file)
  const calls = callsIn(tree)
  if (calls.length === 0) return undefined
  const glob = await viteGlob(root, file)
  const errors: Rewritten['errors'] = []
  const imports: string[] = []
  const edits: { from: number, to: number, with: string }[] = []
  for (const [index, call] of calls.entries()) {
    const line = tree.getLineAndCharacterOfPosition(call.getStart(tree)).line + 1
    if (typeof glob === 'string') {
      errors.push({ line, text: glob })
      continue
    }
    try {
      const args = call.arguments.map((one) => one.getText(tree)).join(', ')
      const written = await glob(`export default import.meta.glob(${args})`, posix(file), (asked) => aliased(aliases, asked))
      const made = parseSource(written, 'glob.js')
      const value = made.statements.find(ts.isExportAssignment)?.expression
      if (value === undefined) throw new Error(words.electronGlobUnwritten)
      const renamed = (one: string): string => one.replace(/__vite_glob_\d+_/g, `__orivon_glob_${String(index)}_`)
      for (const one of made.statements.filter(ts.isImportDeclaration)) {
        const asked = (one.moduleSpecifier as ts.StringLiteral).text
        const query = asked.indexOf('?')
        if (query !== -1 && asked.slice(query) !== '?raw') throw new Error(words.electronGlobQuery(asked.slice(query)))
        imports.push(renamed(one.getText(made)))
      }
      const lazy = /import\(\s*"[^"]*(\?[^"]*)"/.exec(written)
      if (lazy !== null && lazy[1] !== '?raw') throw new Error(words.electronGlobQuery(lazy[1] as string))
      const value_ = renamed(value.getText(made)).replace(/\n/g, ' ')
      const lines = text.slice(call.getStart(tree), call.end).split('\n').length - 1
      edits.push({ from: call.getStart(tree), to: call.end, with: `(${value_}${'\n'.repeat(lines)})` })
    } catch (error) {
      errors.push({ line, text: words.electronGlobRefused((error as Error).message.split('\n')[0] ?? '') })
    }
  }
  let out = text
  for (const edit of edits.reverse()) out = out.slice(0, edit.from) + edit.with + out.slice(edit.to)
  // Imports are hoisted wherever they stand: on the first line they move no line of the file.
  const head = imports.length === 0 ? '' : `${imports.map((one) => (one.endsWith(';') ? one : `${one};`)).join('')} `
  const shebang = /^#![^\n]*\n/.exec(out)?.[0] ?? ''
  return { text: shebang + head + out.slice(shebang.length), errors }
}

/** `inner`, the shim's plugin, with the glob calls of the app's own files replaced in what it hands the bundler. */
export function withGlobs (inner: Plugin, root: string, aliases: Readonly<Record<string, string>>): Plugin {
  const own = (path: string): boolean => !path.split(sep).includes('node_modules')
  const rewrite = async (args: OnLoadArgs, answered: OnLoadResult | null | undefined): Promise<OnLoadResult | null | undefined> => {
    if (args.namespace !== 'file' || !SOURCES.test(args.path) || !own(args.path)) return answered
    const given = answered?.contents
    if (answered != null && given === undefined) return answered
    const text = given === undefined ? readFileSync(args.path, 'utf8') : typeof given === 'string' ? given : Buffer.from(given).toString('utf8')
    const rewritten = await globbed(text, args.path, root, aliases)
    if (rewritten === undefined) return answered
    const errors = rewritten.errors.map((one) => ({ text: one.text, location: { file: args.path.startsWith(`${root}${sep}`) ? posix(args.path.slice(root.length + 1)) : args.path, namespace: 'file', line: one.line } }))
    return {
      loader: LOADERS[extname(args.path).toLowerCase()] ?? 'js',
      resolveDir: dirname(args.path),
      ...answered,
      contents: rewritten.text,
      errors: [...(answered?.errors ?? []), ...errors]
    }
  }
  return {
    name: inner.name,
    async setup (build) {
      build.onResolve({ filter: /\?raw$/ }, async (args) => {
        const asked = args.path.slice(0, -'?raw'.length)
        const at = isAbsolute(asked) ? { path: asked, errors: [] } : await build.resolve(asked, { resolveDir: args.resolveDir, importer: args.importer, kind: args.kind })
        return at.errors.length > 0 ? { errors: at.errors } : { path: at.path, namespace: RAW }
      })
      build.onLoad({ filter: /.*/, namespace: RAW }, (args) => ({ contents: readFileSync(args.path), loader: 'text' }))
      const wrapped: PluginBuild = {
        ...build,
        onLoad: (options, callback) => {
          build.onLoad(options, async (args) => {
            const answered = await callback(args)
            // Nothing answered is left to the handlers after this one, the shim's own among them.
            return answered === undefined || answered === null ? answered : await rewrite(args, answered)
          })
        }
      }
      await inner.setup(wrapped)
      // A file the shim's plugin hands back to the bundler is read here.
      build.onLoad({ filter: SOURCES, namespace: 'file' }, async (args) => await rewrite(args, undefined))
    }
  }
}
