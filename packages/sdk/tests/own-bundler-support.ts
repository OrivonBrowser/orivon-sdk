// What the specs of the SDK's own bundler and of the static adapter share: folders that last a whole file (a bundler is made
// once for it, since the first bundle of `esbuild-wasm` is the slow one), a project in one, stand-ins for the shim's package, and
// a module a bundle wrote loaded as a browser loads one.
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'
import { afterAll } from 'vitest'
import type { AdapterContext } from '../src/adapters/types.ts'
import type { OwnBundleInput } from '../src/bundle/own-bundler.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { shimRoot } from '../src/shim-location.ts'
import { writeFiles } from './bundle-fixtures.ts'

const folders: string[] = []

afterAll(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

/** A new empty folder, by its real path, removed when the file's specs are done. */
export function folder (): string {
  const made = realpathSync(mkdtempSync(join(tmpdir(), 'orivon-sdk-bundle-')))
  folders.push(made)
  return made
}

/** A project folder that holds `files`, read as `loadProject` reads it. */
export function projectOf (files: Readonly<Record<string, string | Buffer>>, dir: string = folder()): Project {
  writeFiles(dir, files)
  const { project, findings } = loadProject(dir)
  if (project === undefined) throw new Error(`the fixture is no project: ${findings.map((finding) => finding.what).join(' | ')}`)
  return project
}

/** The shim the specs bundle with: the one `ORIVON_SHIM_ROOT` names, else the installed one. */
export const SHIM = shimRoot()
export const SHIM_REAL = realpathSync(SHIM)

/** A bundle of a page of its own: an ES module or a script, with the shim's modules inside it. */
export const pageInput = (entries: Record<string, string>, outDir: string, format: OwnBundleInput['format']): OwnBundleInput =>
  ({ entries, outDir, role: 'page', format, shimModules: 'bundled', define: {}, alias: {}, dirname: null })

export const read = (dir: string, file: string | undefined): string => readFileSync(join(dir, file ?? 'no such file'), 'utf8')

/**
 * How many lines of code `script` has: its lines, less the ones a template literal holds. A minifier keeps those, since they are
 * the text of a string (the shim writes warnings and reports with them), so they say nothing of whether a script is minified.
 */
export function linesOfCode (script: string): number {
  const source = ts.createSourceFile('built.js', script, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  let held = 0
  const visit = (node: ts.Node): void => {
    if (ts.isTemplateLiteralToken(node)) held += node.getText(source).split('\n').length - 1
    node.getChildren(source).forEach(visit)
  }
  visit(source)
  return script.trimEnd().split('\n').length - held
}

/** A module the test runner loads as Node does, rewriting nothing in it: its `import()` is Node's own. */
const NODE_IMPORT = 'data:text/javascript,export default (url) => import(url)'

/**
 * What the module a bundle wrote at `file` exports, loaded by Node's own `import()` as a browser loads a module of a site: a name it
 * reads bare is a global. Node reads a `.js` file as a module in a folder whose package.json says `"type": "module"`.
 */
export async function importBuilt (file: string): Promise<Record<string, unknown>> {
  const { default: importFile } = await import(NODE_IMPORT) as { default: (url: string) => Promise<Record<string, unknown>> }
  return await importFile(pathToFileURL(file).href)
}

/** A `fetch` that answers a `file:` address with the bytes of the file, as a site's server answers what lies beside a module; `asked` takes each file asked for. */
export const fetchOfFiles = (asked: string[]) => (address: unknown): Promise<Response> => {
  const file = fileURLToPath(String(address))
  asked.push(file)
  return Promise.resolve(existsSync(file) ? new Response(readFileSync(file), { headers: { 'content-type': 'application/wasm' } }) : new Response(null, { status: 404 }))
}

/** Where the SDK's own `esbuild-wasm` is, for a stand-in of a project's esbuild that runs it. */
export const ESBUILD_WASM = createRequire(import.meta.url).resolve('esbuild-wasm')

/**
 * A stand-in for the shim's package whose plugin has the options: under `modules: 'shared'` each of `fs`, `path` and `electron` is the stub the
 * Electron seam specifies, the free name `process` is the runtime's for the role, a package's `cluster` is a stand-in listed in `standIns`, and
 * the options it was made with are kept on `globalThis.__fixtureShimOptions`. With none, `path` is a module of its own.
 */
export const SHIM_WITH_OPTIONS = `
import { fileURLToPath } from 'node:url'
const PATH_MODULE = fileURLToPath(new URL('./path.cjs', import.meta.url))
export function orivonShimPlugin (options = {}) {
  return {
    name: 'fixture-shim',
    setup (build) {
      globalThis.__fixtureShimOptions = { ...options, standIns: options.standIns !== undefined }
      if (options.standIns !== undefined) build.onStart(() => { options.standIns.length = 0 })
      build.onLoad({ filter: /.*/, namespace: 'fixture-shared' }, (args) => ({ contents: 'module.exports = globalThis.__orivonElectron.runtime.require(' + JSON.stringify(args.path) + ')\\n', loader: 'js' }))
      build.onLoad({ filter: /.*/, namespace: 'fixture-free' }, () => ({ contents: 'export const process = globalThis.__orivonElectron.runtime.process(' + JSON.stringify(options.role ?? 'page') + ')\\n', loader: 'js' }))
      build.onLoad({ filter: /.*/, namespace: 'fixture-stand-in' }, (args) => ({ contents: 'throw new Error(' + JSON.stringify(args.path) + ')\\n', loader: 'js' }))
      if (options.modules === 'shared') {
        build.initialOptions.inject = [...(build.initialOptions.inject ?? []), 'fixture-free-process']
        build.onResolve({ filter: /^fixture-free-process$/ }, () => ({ path: 'process', namespace: 'fixture-free', sideEffects: false }))
      }
      build.onResolve({ filter: /^(?:node:)?(?:fs|path)$|^electron$/ }, (args) => (options.modules === 'shared' ? { path: args.path.replace(/^node:/, ''), namespace: 'fixture-shared' } : { path: PATH_MODULE }))
      build.onResolve({ filter: /^(?:node:)?cluster$/ }, (args) => {
        if (options.standIns === undefined || !/[\\\\/]node_modules[\\\\/]/.test(args.importer)) return { errors: [{ text: "'" + args.path + "' is a Node builtin the Orivon shim has no module for (imported from " + args.importer + '); see src/shim/module-map.ts' }] }
        options.standIns.push({ kind: 'builtin', name: args.path, file: args.importer, line: 1 })
        return { path: args.path, namespace: 'fixture-stand-in' }
      })
    }
  }
}
`

/** A stand-in for a shim whose plugin takes no options, as the first published ones do: whatever it is given, `path` is a module of its own. */
export const SHIM_WITHOUT_OPTIONS = `
import { fileURLToPath } from 'node:url'
const PATH_MODULE = fileURLToPath(new URL('./path.cjs', import.meta.url))
export function orivonShimPlugin () {
  return { name: 'fixture-old-shim', setup (build) { build.onResolve({ filter: /^(?:node:)?path$/ }, () => ({ path: PATH_MODULE })) } }
}
`

/** A folder that holds a package named as the shim is, whose main export is `plugin`. */
export function shimFolder (plugin: string): string {
  return writeFiles(folder(), {
    'package.json': JSON.stringify({ name: 'orivon-shim', version: '0.0.0', type: 'module', exports: { '.': './plugin.js' }, peerDependencies: { esbuild: '>=0.25.0' } }),
    'plugin.js': plugin,
    'path.cjs': 'module.exports = { join: (...parts) => parts.join("/") }\n'
  })
}

/** What an adapter is called with for `project`; every line it logs goes into `lines`. */
export const contextOf = (project: Project, mode: AdapterContext['mode'], lines: string[] = []): AdapterContext => ({ project, mode, shim: SHIM, log: (line) => { lines.push(line) } })

/** A folder of pages that is the project's own folder: a page with a module script written in it that imports a Node module, scripts in files that do and do not need a bundle, and what is no part of a site. */
export const PAGES = {
  'orivon.json': '{ "name": "Notes", "framework": "html" }\n',
  'package.json': '{ "name": "notes", "version": "1.0.0" }\n',
  'index.html': [
    '<!doctype html>',
    '<html>',
    '<head>',
    '<title>Notes</title>',
    '<link rel="stylesheet" href="style.css">',
    '<script src="js/plain.js"></script>',
    '<script src="js/umd.js"></script>',
    '<script src="js/app.js" defer integrity="sha256-abc"></script>',
    '</head>',
    '<body>',
    '<h1>Notes</h1>',
    '<script type="module" nonce="n1">',
    '  import { readFile } from \'node:fs/promises\'',
    '  import { label } from \'./lib/label.js\'',
    '  document.title = label(await readFile(\'/notes.txt\', \'utf8\'))',
    '</script>',
    '<script>document.body.dataset.ready = \'yes\'</script>',
    '</body>',
    '</html>',
    ''
  ].join('\n'),
  'about/index.html': '<!doctype html>\n<title>About</title>\n<script type="module" src="../js/mod.mjs?v=2"></script>\n',
  'js/plain.js': 'window.plain = true\n',
  'js/umd.js': '(function (root, factory) { if (typeof module === \'object\') module.exports = factory(require(\'fs\')); else root.umd = factory() })(this, function () { return 1 })\n',
  'js/app.js': 'const path = require(\'node:path\')\nwindow.joined = path.join(\'a\', \'b\')\n',
  'js/mod.mjs': 'import { host } from \'./dep.mjs\'\ndocument.title = host()\n',
  'js/dep.mjs': 'import os from \'node:os\'\nexport const host = () => os.hostname()\n',
  'lib/label.js': 'export const label = (text) => `Notes: ${text}`\n',
  'style.css': 'body { margin: 0 }\n',
  '.well-known/security.txt': 'Contact: mailto:notes@example.com\n',
  '.git/config': '[core]\n',
  'node_modules/left/index.js': 'module.exports = 1\n',
  'dist/old.html': '<!doctype html>\n<title>Old</title>\n'
}
