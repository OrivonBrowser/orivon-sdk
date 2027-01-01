// The walks over one file of an Electron app that the reading of its expressions (`init-electron-eval.ts`) is made of: what it
// assigns and calls, what a function returns, what a name exports.
import ts from 'typescript'
import { inner, keyOf } from '../detect/fold.ts'
import type { Callable, Module } from './init-electron-eval.ts'

interface Index { assigned: ts.BinaryExpression[], calls: Map<string, ts.CallExpression[]> }
export const indexes = new WeakMap<ts.SourceFile, Index>()

/** The assignments of `tree` and its calls by the name they call, walked once for each file. */
export function indexOf (tree: ts.SourceFile): Index {
  const known = indexes.get(tree)
  if (known !== undefined) return known
  const made: Index = { assigned: [], calls: new Map() }
  const visit = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) made.assigned.push(node)
    if (ts.isCallExpression(node)) {
      const name = ts.isIdentifier(node.expression) ? node.expression.text : ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : undefined
      if (name !== undefined) made.calls.set(name, [...made.calls.get(name) ?? [], node])
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  indexes.set(tree, made)
  return made
}

/** The right side of each assignment of `tree` whose left side is what `holds` for. */
export const assignments = (tree: ts.SourceFile, holds: (left: ts.Expression) => boolean): ts.Expression[] => indexOf(tree).assigned.filter((node) => holds(node.left)).map((node) => node.right)

/** What the calls of its own file give a parameter, where no call is being read. */
export function givenByCalls (parameter: ts.ParameterDeclaration, max: number): ts.Expression[] {
  const callable = parameter.parent
  const index = callable.parameters.indexOf(parameter)
  const name = callable.name !== undefined && ts.isIdentifier(callable.name) ? callable.name.text
    : ts.isVariableDeclaration(callable.parent) && ts.isIdentifier(callable.parent.name) ? callable.parent.name.text : undefined
  if (name === undefined || index === -1) return []
  return (indexOf(parameter.getSourceFile()).calls.get(name) ?? []).flatMap((call) => {
    const arg = call.arguments[index]
    return arg === undefined || ts.isSpreadElement(arg) ? [] : [arg]
  }).slice(0, max)
}

/** The expressions a function returns. */
export function returnsOf (callable: Callable): ts.Expression[] {
  if (callable.body === undefined) return []
  if (!ts.isBlock(callable.body)) return [callable.body]
  const found: ts.Expression[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isReturnStatement(node) && node.expression !== undefined) found.push(node.expression)
    else if (!ts.isFunctionLike(node)) ts.forEachChild(node, visit)
  }
  ts.forEachChild(callable.body, visit)
  return found
}

export function classAround (node: ts.Node): ts.ClassLikeDeclaration | undefined {
  for (let at = node.parent as ts.Node | undefined; at !== undefined; at = at.parent) if (ts.isClassLike(at)) return at
  return undefined
}

/** What the class around `self` gives its field `key`: where it is declared, and each `this.key = ...`. */
export function fieldsOf (self: ts.Node, key: string): ts.Expression[] {
  const owner = classAround(self)
  if (owner === undefined) return []
  const found = owner.members.flatMap((member) => {
    if (member.name === undefined || keyOf(member.name as ts.PropertyName) !== key) return []
    if (ts.isPropertyDeclaration(member)) return member.initializer === undefined ? [] : [member.initializer]
    return ts.isGetAccessorDeclaration(member) ? returnsOf(member) : []
  })
  const visit = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.left) && node.left.expression.kind === ts.SyntaxKind.ThisKeyword && node.left.name.text === key) found.push(node.right)
    ts.forEachChild(node, visit)
  }
  visit(owner)
  return found
}

export const methodsOf = (self: ts.Node, name: string): Callable[] =>
  [...classAround(self)?.members ?? []].filter(ts.isMethodDeclaration).filter((member) => keyOf(member.name) === name)

/** What the names of a file's own scope are given. */
export const topLevel = (tree: ts.SourceFile, name: string): ts.Expression[] => tree.statements.flatMap((statement) => (ts.isVariableStatement(statement) ? statement.declarationList.declarations : []))
  .flatMap((declaration) => (ts.isIdentifier(declaration.name) && declaration.name.text === name && declaration.initializer !== undefined ? [declaration.initializer] : []))

/** The functions a module exports as `name`; a function of that name it declares is taken for it. */
export function functionsNamed (mod: Module, name: string): Callable[] {
  const found: Callable[] = []
  const take = (node: ts.Expression): void => {
    const at = inner(node, false)
    if (ts.isArrowFunction(at) || ts.isFunctionExpression(at)) found.push(at)
    else if (ts.isObjectLiteralExpression(at)) for (const member of at.properties) if (ts.isMethodDeclaration(member) && keyOf(member.name) === name) found.push(member)
  }
  for (const statement of mod.tree.statements) {
    if (ts.isFunctionDeclaration(statement) && (statement.name?.text === name || (name === 'default' && (ts.getModifiers(statement) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword)))) found.push(statement)
    else if (ts.isExpressionStatement(statement) && ts.isBinaryExpression(statement.expression) && [`exports.${name}`, `module.exports.${name}`, 'module.exports'].includes(statement.expression.left.getText())) take(statement.expression.right)
  }
  // `let resolveHtmlPath; if (dev) resolveHtmlPath = (name) => ...` is assigned inside a condition.
  if (found.length === 0) for (const node of [...topLevel(mod.tree, name), ...assignments(mod.tree, (left) => ts.isIdentifier(left) && left.text === name)]) take(node)
  return found
}
