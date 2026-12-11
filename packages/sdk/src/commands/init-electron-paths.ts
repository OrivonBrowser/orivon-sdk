// The paths an expression of an Electron app's code or of its bundler's config stands for, read from the parser's tree: a
// string, `__dirname` (the folder the running file sits in, which the caller says), `path.join` and `path.resolve`, a
// template or a `+` of those, `process.cwd()` and `app.getAppPath()` (the app's folder), `process.resourcesPath` where the
// caller says what it is, a constant of the file, and both sides of a `?:` (the one side, where the caller can decide its
// condition). Anything else stands for nothing, so a path built at run time is never guessed.
import { join, resolve } from 'node:path'
import ts from 'typescript'
import { folded, inner, keyOf } from '../detect/fold.ts'
import type { Scopes } from '../detect/scope.ts'

export interface PathContext {
  /** The folder `__dirname` stands for. */
  dirname: string
  /** The app's folder: what `process.cwd()` and `app.getAppPath()` answer, and where `path.resolve` of a relative path starts. */
  root: string
  scopes: Scopes
  /** What `process.resourcesPath` stands for; nothing when left out. */
  resources?: string
  /** Whether the condition of a `?:` holds where the caller knows; undefined, and both sides are taken, where it does not. */
  decide?: (condition: ts.Expression) => boolean | undefined
}

/** How many values one expression may stand for, and how deep a constant may lead, before it stands for nothing. */
const MAX_VALUES = 8
const MAX_DEPTH = 8
const PATH_MODULES = new Set(['path', 'node:path', 'path/posix', 'node:path/posix'])

/** The module a name is bound to by an import or a `require`, and the member it takes from it when it takes one. */
export function boundModule (name: ts.Identifier, scopes: Scopes): { specifier: string, member?: string } | undefined {
  const declaration = scopes.declarationOf(name)
  if (declaration === undefined) return undefined
  const from = (node: ts.ImportDeclaration | ts.JSDocImportTag): string | undefined => (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : undefined)
  let specifier: string | undefined
  let member: string | undefined
  if (ts.isImportClause(declaration)) specifier = from(declaration.parent)
  else if (ts.isNamespaceImport(declaration)) specifier = from(declaration.parent.parent)
  else if (ts.isImportSpecifier(declaration)) {
    specifier = from(declaration.parent.parent.parent)
    member = (declaration.propertyName ?? declaration.name).text
  } else if (ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined) {
    specifier = requiredBy(declaration.initializer)
  } else if (ts.isBindingElement(declaration) && ts.isObjectBindingPattern(declaration.parent) && ts.isVariableDeclaration(declaration.parent.parent)) {
    const owner = declaration.parent.parent
    specifier = owner.initializer === undefined ? undefined : requiredBy(owner.initializer)
    member = declaration.propertyName === undefined ? (ts.isIdentifier(declaration.name) ? declaration.name.text : undefined) : keyOf(declaration.propertyName)
  }
  return specifier === undefined ? undefined : { specifier, ...(member === undefined ? {} : { member }) }
}

/** The specifier of `require('x')`. */
export function requiredBy (node: ts.Expression): string | undefined {
  const at = inner(node, false)
  if (!ts.isCallExpression(at) || !ts.isIdentifier(at.expression) || at.expression.text !== 'require') return undefined
  const first = at.arguments[0]
  return first !== undefined && (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first)) ? first.text : undefined
}

/** `join` or `resolve` when `callee` is that function of Node's `path` module, as `path.join`, `join` or `require('path').join`. */
function pathCall (callee: ts.Expression, scopes: Scopes): 'join' | 'resolve' | undefined {
  const at = inner(callee, false)
  let base: string | undefined
  let member: string | undefined
  if (ts.isIdentifier(at)) {
    const bound = boundModule(at, scopes)
    base = bound?.specifier
    member = bound?.member
  } else if (ts.isPropertyAccessExpression(at)) {
    member = at.name.text
    const owner = inner(at.expression, false)
    if (ts.isIdentifier(owner)) {
      // A `path` no scope declares is read as the module, as Node's REPL has it.
      const bound = boundModule(owner, scopes) ?? (owner.text === 'path' && scopes.declarationOf(owner) === undefined ? { specifier: 'path' } : undefined)
      base = bound?.member === undefined || bound.member === 'posix' ? bound?.specifier : undefined
    } else {
      base = requiredBy(owner)
    }
  }
  return base !== undefined && PATH_MODULES.has(base) && (member === 'join' || member === 'resolve') ? member : undefined
}

/** Every way of joining one value of each list, in order: at most `MAX_VALUES`. */
function product (lists: readonly (readonly string[])[], join: (parts: string[]) => string): string[] {
  let made: string[][] = [[]]
  for (const list of lists) made = made.flatMap((parts) => list.map((value) => [...parts, value])).slice(0, MAX_VALUES)
  return made.map(join)
}

const isGlobal = (name: ts.Identifier, ctx: PathContext): boolean => ctx.scopes.declarationOf(name) === undefined

/** Each value `node` stands for, as text: an absolute path where `__dirname` or the app's folder starts it; none when it is not one the code writes out. */
export function pathsOf (node: ts.Expression, ctx: PathContext, depth = 0): string[] {
  if (depth > MAX_DEPTH) return []
  const at = inner(node, false)
  if (ts.isStringLiteral(at) || ts.isNoSubstitutionTemplateLiteral(at)) return [at.text]
  if (ts.isIdentifier(at)) {
    if (at.text === '__dirname' && isGlobal(at, ctx)) return [ctx.dirname]
    const declaration = ctx.scopes.declarationOf(at)
    if (declaration !== undefined && ts.isVariableDeclaration(declaration) && ts.isIdentifier(declaration.name) && declaration.initializer !== undefined) return pathsOf(declaration.initializer, ctx, depth + 1)
    return []
  }
  if (ts.isPropertyAccessExpression(at) && ts.isMetaProperty(at.expression) && at.name.text === 'dirname') return [ctx.dirname]
  if (ctx.resources !== undefined && ts.isPropertyAccessExpression(at) && at.name.text === 'resourcesPath' && ts.isIdentifier(at.expression) && at.expression.text === 'process' && isGlobal(at.expression, ctx)) return [ctx.resources]
  if (ts.isConditionalExpression(at)) {
    const holds = ctx.decide?.(at.condition)
    if (holds !== undefined) return pathsOf(holds ? at.whenTrue : at.whenFalse, ctx, depth + 1)
    return [...pathsOf(at.whenTrue, ctx, depth + 1), ...pathsOf(at.whenFalse, ctx, depth + 1)].slice(0, MAX_VALUES)
  }
  if (ts.isTemplateExpression(at)) {
    const lists = [[at.head.text], ...at.templateSpans.flatMap((span) => [pathsOf(span.expression, ctx, depth + 1), [span.literal.text]])]
    return product(lists, (parts) => parts.join(''))
  }
  if (ts.isBinaryExpression(at) && at.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    return product([pathsOf(at.left, ctx, depth + 1), pathsOf(at.right, ctx, depth + 1)], (parts) => parts.join(''))
  }
  if (ts.isCallExpression(at)) {
    const callee = inner(at.expression, false)
    if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'getAppPath' && at.arguments.length === 0) return [ctx.root]
    if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'cwd' && ts.isIdentifier(callee.expression) && callee.expression.text === 'process' && isGlobal(callee.expression, ctx)) return [ctx.root]
    const op = pathCall(callee, ctx.scopes)
    if (op === undefined || at.arguments.length === 0) return []
    const lists = at.arguments.map((arg) => pathsOf(arg, ctx, depth + 1))
    return product(lists, (parts) => (op === 'join' ? join(...parts) : resolve(ctx.root, ...parts)))
  }
  const value = folded(at, { scopes: ctx.scopes })
  return typeof value === 'string' ? [value] : []
}
