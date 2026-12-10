// What one source file uses of Node's and Electron's modules, read with TypeScript's parser so that a comment, a string or
// a type never counts: the load of each module where it is written, each member where the code reads it, and the
// arguments of a call as the literals they fold to. It also lists the other modules the file loads, for the crawl to
// follow. A static read: a computed key, a require of a variable or a module passed in as a parameter is not seen.
import { builtinModules } from 'node:module'
import ts from 'typescript'
import { folded, inner, keyOf } from './fold.ts'
import { scopesOf } from './scope.ts'
import type { Literal } from './types.ts'

export interface ScannedUse {
  module: string
  member: string | null
  args: Literal[]
  /** From 1, as an editor counts them. */
  line: number
  column: number
}

/** A module the file loads that is neither Node's nor Electron's, where it is loaded. */
export interface ScannedImport { specifier: string, line: number, column: number }

export interface FileScan { uses: ScannedUse[], imports: ScannedImport[] }

export interface ScanOptions {
  /** The packages the project depends on: a bare `buffer` among them is that package, not Node's module. */
  packages?: ReadonlySet<string>
}

/** What a name stands for: a module as the code names it, the members read off it, and whether it is an object a call made. */
interface Ref { specifier: string, path: readonly string[], made: boolean }

const NODE_BUILTINS = new Set(builtinModules.map((name) => name.replace(/^node:/, '')))
const PROMISES = new Set(['fs', 'dns', 'stream', 'timers', 'readline'])
const ELECTRON = /^(?:electron(?:\/(?:main|renderer|common|utility))?|@electron\/remote(?:\/.*)?)$/
const ELECTRON_DEPTH = 4
const MAX_DEPTH = 32

/** Calls and constructors whose answer has methods of its own, by module and member: `http.createServer()` answers a `Server`, so its `listen` is `Server.listen`. */
const MADE: Readonly<Record<string, string>> = {
  'net.createServer': 'Server',
  'net.Server': 'Server',
  'http.createServer': 'Server',
  'http.Server': 'Server',
  'https.createServer': 'Server',
  'https.Server': 'Server'
}

/** The module a use names for a specifier: Node's without `node:` (`fs`, `fs/promises`), `electron` for each of Electron's, undefined for anything else. */
export function moduleOf (specifier: string, packages: ReadonlySet<string>): string | undefined {
  if (specifier.startsWith('node:')) return specifier.slice('node:'.length)
  if (ELECTRON.test(specifier)) return 'electron'
  return NODE_BUILTINS.has(specifier) && !specifier.startsWith('_') && !packages.has(specifier) ? specifier : undefined
}

/** The module and member a use of `ref` is: `fs.promises.readFile` is the `readFile` of `fs/promises`, a method of a made object carries its class. */
function memberOf (module: string, ref: Ref): { module: string, member: string } | undefined {
  const [first, second] = ref.path
  if (first === undefined || (ref.made && second === undefined)) return undefined
  if (module === 'electron') return { module, member: ref.path.slice(0, ELECTRON_DEPTH).join('.') }
  if (ref.made) return { module, member: `${first}.${second ?? ''}` }
  if (first === 'promises' && second !== undefined && PROMISES.has(module)) return { module: `${module}/promises`, member: second }
  return { module, member: first }
}

type Chain = ts.PropertyAccessExpression | ts.ElementAccessExpression

const isChain = (node: ts.Node): node is Chain => ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)

/** The member a chain reads: its name, or a key written as a string. */
function chainKey (chain: Chain): string | undefined {
  if (ts.isPropertyAccessExpression(chain)) return keyOf(chain.name)
  const key = inner(chain.argumentExpression, false)
  return ts.isStringLiteral(key) || ts.isNoSubstitutionTemplateLiteral(key) ? key.text : undefined
}

/** `require('x')`, `window.require('x')` or `import('x')`: the specifier, and whether it is an `import()`. */
function loadOf (call: ts.CallExpression): { specifier: string, dynamic: boolean } | undefined {
  const callee = call.expression
  const dynamic = callee.kind === ts.SyntaxKind.ImportKeyword
  const required = (ts.isIdentifier(callee) && callee.text === 'require') ||
    (ts.isPropertyAccessExpression(callee) && callee.name.text === 'require' && ts.isIdentifier(callee.expression) && ['window', 'global', 'globalThis'].includes(callee.expression.text))
  const first = call.arguments[0]
  if ((!dynamic && !required) || first === undefined || !(ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first))) return undefined
  return { specifier: first.text, dynamic }
}

/** An import or re-export that brings in types alone, which the build erases. */
function typesOnly (node: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
  if (ts.isExportDeclaration(node)) {
    const clause = node.exportClause
    return node.isTypeOnly || (clause !== undefined && ts.isNamedExports(clause) && clause.elements.length > 0 && clause.elements.every((element) => element.isTypeOnly))
  }
  const clause = node.importClause
  if (clause === undefined) return false
  const named = clause.namedBindings
  return clause.isTypeOnly || (clause.name === undefined && named !== undefined && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every((element) => element.isTypeOnly))
}

/** The module an import names; a JSDoc `@import` brings in types alone. */
const moduleRef = (declaration: ts.ImportDeclaration | ts.JSDocImportTag): Ref | undefined =>
  ts.isImportDeclaration(declaration) && ts.isStringLiteral(declaration.moduleSpecifier) ? { specifier: declaration.moduleSpecifier.text, path: [], made: false } : undefined

/** Whether `name` stands where a value is read: not a declaration's or a property's own name, and not the start of a chain, which is read whole. */
function readAsValue (name: ts.Identifier): boolean {
  const parent = name.parent
  if (isChain(parent) && parent.expression === name) return false
  if ('name' in parent && parent.name === name && !ts.isShorthandPropertyAssignment(parent)) return false
  if ((ts.isBindingElement(parent) || ts.isImportSpecifier(parent)) && parent.propertyName === name) return false
  return !ts.isExportSpecifier(parent) && !ts.isQualifiedName(parent)
}

/** Whether `node` is written inside a type, which the build erases. */
function inType (node: ts.Node): boolean {
  for (let at = node.parent; !ts.isSourceFile(at); at = at.parent) if (ts.isTypeNode(at) && !ts.isExpressionWithTypeArguments(at)) return true
  return false
}

function scriptKind (file: string): ts.ScriptKind {
  if (/\.tsx$/i.test(file)) return ts.ScriptKind.TSX
  if (/\.[cm]?ts$/i.test(file)) return ts.ScriptKind.TS
  if (/\.jsx$/i.test(file)) return ts.ScriptKind.JSX
  return ts.ScriptKind.JS
}

/** The uses and loads of `text`, the source of `file`, whose extension says how it is parsed (a page's text is read as JavaScript). */
export function scanSource (text: string, file: string, options: ScanOptions = {}): FileScan {
  const packages = options.packages ?? new Set<string>()
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file))
  const scopes = scopesOf()
  const uses: ScannedUse[] = []
  const imports: ScannedImport[] = []
  const declared = new Map<ts.Node, Ref | null>()
  /** The first value assigned to a variable declared with none. */
  const assigned = new Map<ts.Node, ts.Expression>()

  const place = (node: ts.Node): { line: number, column: number } => {
    const { line, character } = tree.getLineAndCharacterOfPosition(node.getStart(tree))
    return { line: line + 1, column: character + 1 }
  }

  const madeBy = (callee: Ref | undefined): Ref | undefined => {
    if (callee === undefined || callee.made) return undefined
    const module = moduleOf(callee.specifier, packages)
    const made = module === undefined ? undefined : MADE[`${module}.${callee.path.join('.')}`]
    return made === undefined ? undefined : { specifier: callee.specifier, path: [made], made: true }
  }

  const refOf = (expression: ts.Expression, depth: number): Ref | undefined => {
    if (depth > MAX_DEPTH) return undefined
    const at = inner(expression, true)
    if (ts.isCallExpression(at)) {
      const load = loadOf(at)
      if (load === undefined) return madeBy(refOf(at.expression, depth + 1))
      // An import() is a promise: only an awaited one stands for the module.
      return load.dynamic && !ts.isAwaitExpression(inner(expression, false)) ? undefined : { specifier: load.specifier, path: [], made: false }
    }
    if (ts.isNewExpression(at)) return madeBy(refOf(at.expression, depth + 1))
    if (ts.isIdentifier(at)) {
      const declaration = scopes.declarationOf(at)
      return declaration === undefined ? undefined : refOfDeclaration(declaration, depth + 1)
    }
    if (isChain(at)) {
      const base = refOf(at.expression, depth + 1)
      const key = chainKey(at)
      return base === undefined || key === undefined ? undefined : { ...base, path: [...base.path, key] }
    }
    return undefined
  }

  const fromDeclaration = (declaration: ts.Node, depth: number): Ref | undefined => {
    if (ts.isImportClause(declaration)) return declaration.isTypeOnly ? undefined : moduleRef(declaration.parent)
    if (ts.isNamespaceImport(declaration)) return declaration.parent.isTypeOnly ? undefined : moduleRef(declaration.parent.parent)
    if (ts.isImportSpecifier(declaration)) {
      const clause = declaration.parent.parent
      const base = declaration.isTypeOnly || clause.isTypeOnly ? undefined : moduleRef(clause.parent)
      return base === undefined ? undefined : { ...base, path: [(declaration.propertyName ?? declaration.name).text] }
    }
    if (ts.isImportEqualsDeclaration(declaration)) {
      const reference = declaration.moduleReference
      if (declaration.isTypeOnly || !ts.isExternalModuleReference(reference) || !ts.isStringLiteral(reference.expression)) return undefined
      return { specifier: reference.expression.text, path: [], made: false }
    }
    if (ts.isVariableDeclaration(declaration)) {
      const value = declaration.initializer ?? assigned.get(declaration)
      return value === undefined ? undefined : refOf(value, depth)
    }
    if (ts.isBindingElement(declaration) && ts.isObjectBindingPattern(declaration.parent) && declaration.dotDotDotToken === undefined) {
      const key = declaration.propertyName === undefined ? (ts.isIdentifier(declaration.name) ? declaration.name.text : undefined) : keyOf(declaration.propertyName)
      const owner = declaration.parent.parent
      const base = ts.isVariableDeclaration(owner) && owner.initializer !== undefined ? refOf(owner.initializer, depth)
        : ts.isBindingElement(owner) ? refOfDeclaration(owner, depth) : undefined
      return base === undefined || key === undefined ? undefined : { ...base, path: [...base.path, key] }
    }
    return undefined
  }

  const refOfDeclaration = (declaration: ts.Node, depth: number): Ref | undefined => {
    const known = declared.get(declaration)
    if (known !== undefined) return known ?? undefined
    declared.set(declaration, null)
    const ref = fromDeclaration(declaration, depth)
    declared.set(declaration, ref ?? null)
    return ref
  }

  const loaded = (specifier: string, at: ts.Node): void => {
    const module = moduleOf(specifier, packages)
    if (module === undefined) imports.push({ specifier, ...place(at) })
    else uses.push({ module, member: null, args: [], ...place(at) })
  }

  /** A use of the member `ref` names, written at `at`, called with the arguments of `call` when it is one. */
  const used = (ref: Ref | undefined, at: ts.Node, callee: ts.Expression): void => {
    const module = ref === undefined ? undefined : moduleOf(ref.specifier, packages)
    const named = ref === undefined || module === undefined ? undefined : memberOf(module, ref)
    if (named === undefined) return
    const call = callee.parent
    const args = (ts.isCallExpression(call) || ts.isNewExpression(call)) && call.expression === callee ? [...(call.arguments ?? [])] : []
    uses.push({ ...named, args: args.map((arg) => (ts.isSpreadElement(arg) ? null : folded(arg, scopes) ?? null)), ...place(at) })
  }

  const assignments = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(node.left)) {
      const declaration = scopes.declarationOf(node.left)
      if (declaration !== undefined && ts.isVariableDeclaration(declaration) && declaration.initializer === undefined && !assigned.has(declaration)) assigned.set(declaration, node.right)
    }
    ts.forEachChild(node, assignments)
  }

  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) {
      if (!typesOnly(node)) loaded(node.moduleSpecifier.text, node)
    } else if (ts.isImportEqualsDeclaration(node) && !node.isTypeOnly && ts.isExternalModuleReference(node.moduleReference) && ts.isStringLiteral(node.moduleReference.expression)) {
      loaded(node.moduleReference.expression.text, node)
    } else if (ts.isCallExpression(node)) {
      const load = loadOf(node)
      if (load !== undefined) loaded(load.specifier, node)
    }
    if (isChain(node) && !(isChain(node.parent) && node.parent.expression === node)) {
      used(refOf(node, 0), ts.isPropertyAccessExpression(node) ? node.name : node.argumentExpression, node)
    } else if (ts.isIdentifier(node) && readAsValue(node)) {
      const ref = refOf(node, 0)
      if (ref !== undefined && !inType(node)) used(ref, node, node)
    }
    ts.forEachChild(node, visit)
  }

  assignments(tree)
  visit(tree)
  const byPlace = (a: { line: number, column: number }, b: { line: number, column: number }): number => a.line - b.line || a.column - b.column
  return { uses: uses.sort(byPlace), imports: imports.sort(byPlace) }
}
