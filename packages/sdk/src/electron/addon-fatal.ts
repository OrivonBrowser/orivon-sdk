// Which loads of a native addon stop the app as it starts, read from the source. A file is one when it calls a loader
// outside every function and every `try`, and an entry reaches it by loads that are also outside both: a throw there ends
// the app today, so the file can be given a stub and nothing that worked stops working. A file some `try` loads, directly or
// through others, is not one: that is a package with a way of its own for a missing addon, which the throw has to reach.
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import type { Edge } from '../bundle/addon-graph.ts'
import { parseSource } from '../detect/source.ts'
import { walk } from '../detect/walk.ts'

/** How a file writes one load: `eager` outside every function, so it runs as the module does; `tried` where a failure is caught. */
interface Site { eager: boolean, tried: boolean }
interface Read { loads: Map<string, Site[]>, calls: Site[] }

/** Whether what `node` does as it runs is caught: a `try` with a `catch` around it, or, for an `import()`, a `.catch` or a second `.then` on it. */
function siteOf (node: ts.Node): Site {
  let eager = true
  let tried = false
  for (let child = node, parent = node.parent as ts.Node | undefined; parent !== undefined; child = parent, parent = parent.parent as ts.Node | undefined) {
    if (ts.isFunctionLike(parent)) eager = false
    if (ts.isTryStatement(parent) && parent.tryBlock === child && parent.catchClause !== undefined) tried = true
    if (ts.isPropertyAccessExpression(parent) && ts.isCallExpression(parent.parent) && (parent.name.text === 'catch' || (parent.name.text === 'then' && parent.parent.arguments.length > 1))) tried = true
  }
  return { eager, tried }
}

/** The name a `require('x')` or an `import('x')` asks for. */
function asked (node: ts.Node): string | undefined {
  if (!ts.isCallExpression(node)) return undefined
  const callee = node.expression
  const loads = callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === 'require')
  const [first] = node.arguments
  return loads && first !== undefined && ts.isStringLiteralLike(first) ? first.text : undefined
}

/** What `file` loads, and where it calls one of `loaders`. */
function readFile (file: string, loaders: readonly string[]): Read {
  const found: Read = { loads: new Map(), calls: [] }
  let tree: ts.SourceFile
  try {
    tree = parseSource(readFileSync(file, 'utf8'), file)
  } catch {
    return found
  }
  const load = (name: string, site: Site): void => { found.loads.set(name, [...(found.loads.get(name) ?? []), site]) }
  /** The names a loader package is held under. */
  const held = new Set<string>()
  const isLoader = (node: ts.Expression): boolean => {
    const name = asked(node)
    return (name !== undefined && loaders.includes(name)) || (ts.isIdentifier(node) && held.has(node.text))
  }
  walk(tree, (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) {
      const name = node.moduleSpecifier.text
      load(name, { eager: true, tried: false })
      const clause = ts.isImportDeclaration(node) ? node.importClause : undefined
      if (clause?.name !== undefined && loaders.includes(name)) held.add(clause.name.text)
    }
    const name = asked(node)
    if (name !== undefined) load(name, siteOf(node))
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer !== undefined && isLoader(node.initializer)) held.add(node.name.text)
    if (ts.isCallExpression(node) && isLoader(node.expression)) found.calls.push(siteOf(node))
  })
  return found
}

/** The files among those of `edges` whose load of an addon, by one of `loaders`, stops the app as it starts. */
export function fatalLoads (edges: readonly Edge[], entries: readonly string[], loaders: readonly string[]): string[] {
  const read = new Map<string, Read>()
  const of = (file: string): Read => {
    let one = read.get(file)
    if (one === undefined) read.set(file, one = readFile(file, loaders))
    return one
  }
  const sites = (edge: Edge): Site[] => of(edge.from).loads.get(edge.specifier) ?? []
  const into = new Map<string, Edge[]>()
  for (const edge of edges) into.set(edge.to, [...(into.get(edge.to) ?? []), edge])

  const reached = new Set(entries)
  for (const file of reached) {
    for (const edge of edges) if (edge.from === file && sites(edge).some((site) => site.eager && !site.tried)) reached.add(edge.to)
  }
  const caught = (file: string): boolean => {
    const seen = new Set([file])
    for (const one of seen) {
      for (const edge of into.get(one) ?? []) {
        if (sites(edge).some((site) => site.tried)) return true
        seen.add(edge.from)
      }
    }
    return false
  }
  return [...reached].filter((file) => {
    const { calls } = of(file)
    return calls.some((call) => call.eager && !call.tried) && !calls.some((call) => call.tried) && !caught(file)
  })
}
