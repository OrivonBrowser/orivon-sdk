// What a framework that runs its own Vite lacks for the SDK's plugin, read from its configuration before its command runs: one
// problem naming the file, the line where the plugin goes and the line to add, as the Next.js check does. It is asked for
// SvelteKit and React Router (`vite.config`), Nuxt (the `vite` option of `nuxt.config`) and Astro (the `vite` option of
// `astro.config`), when the project's own code (not a package's) imports a Node or Electron module and its commands are the framework's own, so no
// adapter of the SDK adds the plugin. Without it Vite writes an empty module for the import, `build` still ends 0, and the page
// breaks where the import is used.
//
// What is read is the configuration's text, parsed and never run: whether it imports `orivon` from `orivon-sdk/vite` (an
// import, a `require` or an `import()`, under any local name or as a namespace) and calls what it imported. That is enough:
// the import is the line this problem asks for, a call of it is what puts the plugin to use, and where the call stands (a
// `plugins` array, a hook of Nuxt's) is the framework's to read. A configuration that imports a file of the project (one that
// may hold the plugin, or the whole configuration) is not asked: the command runs, and the scripts it wrote are read after.
// The problem names the first import as the code writes it (`node:http`, `fs`, `electron`), read from the file at the place detection found.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type TypeScript from 'typescript'
import { configFiles, configTree, exportedObject, typescript } from '../detect/config-string.ts'
import type { Detection, Use } from '../detect/types.ts'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { frameworkOf, makingOf } from '../project.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import type { PluginFramework } from '../words.ts'

type Ts = typeof TypeScript

const SPECIFIER = 'orivon-sdk/vite'
const NAME = 'orivon'
const EXTENSIONS = ['ts', 'mts', 'js', 'mjs', 'cts', 'cjs']
const configs = (stem: string): string[] => EXTENSIONS.map((extension) => `${stem}.${extension}`)

/** Where each framework's configuration is, the option of it that takes Vite's plugins, and the file a project with none is told to write. */
const ROWS: Readonly<Record<PluginFramework, { names: readonly string[], option: string, none: string }>> = {
  sveltekit: { names: configs('vite.config'), option: 'plugins', none: 'vite.config.ts' },
  'react-router': { names: configs('vite.config'), option: 'plugins', none: 'vite.config.ts' },
  nuxt: { names: configs('nuxt.config'), option: 'vite', none: 'nuxt.config.ts' },
  astro: { names: configs('astro.config'), option: 'vite', none: 'astro.config.mjs' }
}

const isRow = (framework: string | undefined): framework is PluginFramework => framework !== undefined && Object.hasOwn(ROWS, framework)
const isRelative = (specifier: string): boolean => /^(?:\.{1,2}\/|\/|file:)/.test(specifier)

/** What a configuration's text shows of the plugin. */
interface Reading {
  /** The names the file binds the plugin's module's `orivon` to, and the names it binds the whole module to. */
  bound: Set<string>
  namespaces: Set<string>
  called: boolean
  /** Whether the file loads a file of the project, which may carry the plugin or the configuration. */
  elsewhere: boolean
}

/** The module `node` loads by a written name: an import, a `require` or an `import()`. */
function loadOf (ts: Ts, node: TypeScript.Node): string | undefined {
  if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) return node.moduleSpecifier.text
  if (ts.isCallExpression(node) && node.arguments[0] !== undefined && ts.isStringLiteralLike(node.arguments[0])) {
    const callee = node.expression
    if (callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === 'require')) return node.arguments[0].text
  }
  return undefined
}

function readConfig (ts: Ts, tree: TypeScript.SourceFile): Reading {
  const reading: Reading = { bound: new Set(), namespaces: new Set(), called: false, elsewhere: false }
  const bindsFrom = (node: TypeScript.Node): TypeScript.Node => (ts.isAwaitExpression(node.parent) ? node.parent : node)
  const visit = (node: TypeScript.Node): void => {
    const loaded = loadOf(ts, node)
    if (loaded !== undefined && isRelative(loaded)) reading.elsewhere = true
    if (loaded === SPECIFIER) {
      if (ts.isImportDeclaration(node)) {
        const bindings = node.importClause?.namedBindings
        if (bindings !== undefined && ts.isNamespaceImport(bindings)) reading.namespaces.add(bindings.name.text)
        if (bindings !== undefined && ts.isNamedImports(bindings)) for (const element of bindings.elements) if ((element.propertyName ?? element.name).text === NAME) reading.bound.add(element.name.text)
      } else {
        const declaration = bindsFrom(node).parent
        if (ts.isVariableDeclaration(declaration) && ts.isIdentifier(declaration.name)) reading.namespaces.add(declaration.name.text)
        if (ts.isVariableDeclaration(declaration) && ts.isObjectBindingPattern(declaration.name)) {
          for (const element of declaration.name.elements) if (ts.isIdentifier(element.name) && (element.propertyName === undefined ? element.name : element.propertyName).getText(tree) === NAME) reading.bound.add(element.name.text)
        }
      }
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression
      if ((ts.isIdentifier(callee) && reading.bound.has(callee.text)) || (ts.isPropertyAccessExpression(callee) && callee.name.text === NAME && ts.isIdentifier(callee.expression) && reading.namespaces.has(callee.expression.text))) reading.called = true
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return reading
}

/** The line of the configuration where the plugin goes: the option that takes it where the file writes one, else the object it exports. */
function lineOf (ts: Ts, tree: TypeScript.SourceFile, option: string): number | undefined {
  const object = exportedObject(tree)
  if (object === undefined) return undefined
  const property = object.properties.find((one) => one.name !== undefined && (ts.isIdentifier(one.name) || ts.isStringLiteral(one.name)) && one.name.text === option)
  return tree.getLineAndCharacterOfPosition((property ?? object).getStart(tree)).line + 1
}

/**
 * The name the code writes for the module `use` loads, as written at the place the use stands: the first string after it that is the
 * module's name, with or without `node:`, or an Electron name; the module's own name where the place holds none.
 */
function writtenAs (dir: string, use: Use): string {
  try {
    const lines = readFileSync(join(dir, use.file), 'utf8').split('\n')
    const from = [lines[use.line - 1]?.slice(use.column - 1) ?? '', ...lines.slice(use.line)].join('\n')
    const name = /(['"`])([^'"`\n]*)\1/.exec(from)?.[2]
    const electron = use.module === 'electron' && name !== undefined && /^(?:electron|@electron\/remote)(?:\/|$)/.test(name)
    if (name !== undefined && (name === use.module || name === `node:${use.module}` || electron)) return name
  } catch {
    // A file that is not there to read again names the module as detection does.
  }
  return use.module
}

/** The first import of a Node or Electron module in the project's own code that runs in the page, named as the code writes it, and where. */
function importedBy (project: Project, detected: Detection): { module: string, place: string } | undefined {
  const page = detected.uses.filter((one) => one.own && one.role === 'page' && one.module !== 'web' && one.module !== 'orivon')
  const use = page.find((one) => one.member === null) ?? page[0]
  return use === undefined ? undefined : { module: writtenAs(project.dir, use), place: `${use.file}:${String(use.line)}` }
}

/**
 * The problem for a project of SvelteKit, React Router, Nuxt or Astro run by its own commands whose code imports a Node or Electron module and
 * whose configuration does not carry `orivon()` of `orivon-sdk/vite`; none otherwise.
 */
export async function pluginLineMissing (project: Project, detected: Detection): Promise<Finding | undefined> {
  const framework = frameworkOf(project)
  if (!isRow(framework) || makingOf(project)?.maker !== 'command') return undefined
  const imported = importedBy(project, detected)
  if (imported === undefined) return undefined
  const row = ROWS[framework]
  const ts = typescript()
  // A project that holds more than one configuration file may be run with any of them: the plugin is there when one carries it.
  const trees = configFiles(project.dir, row.names).map((file) => ({ name: file.name, tree: configTree(file.name, file.text) }))
  const readings = trees.map((file) => readConfig(ts, file.tree))
  if (readings.some((reading) => reading.called || reading.elsewhere)) return undefined
  const [first] = trees
  const line = first === undefined ? undefined : lineOf(ts, first.tree, row.option)
  const name = first?.name ?? row.none
  return problem(line === undefined ? name : `${name}:${String(line)}`, words.buildPluginLineMissing(framework, imported.module, imported.place))
}
