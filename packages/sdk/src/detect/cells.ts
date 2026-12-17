// The calls that make a cell: an object that holds one value at a property of its own, which is where a component keeps what
// it opens (a server, a socket) between renders. Vue's `ref` and `shallowRef` hold it at `value`, React's `useRef` at
// `current`. A call is one by where its name comes from: an import from `vue` or `react` (a named one, or the module as a
// namespace or a default import that the call reads the name off), a `require` of either, or, for Vue's two, the name Nuxt
// imports into a file that declares none. A name the file declares itself, one imported as a type, and one of another module
// make no cell: what they return is not known to hold its value at that property. Svelte 5's runes `$state` and `$state.raw`
// make a cell that is the variable itself, with no property: Svelte reads them in a `.svelte` component and in a `.svelte.js`
// or `.svelte.ts` module and nowhere else (`isStateRune`).
import ts from 'typescript'
import { inner, keyOf } from './fold.ts'
import type { Scopes } from './scope.ts'

/** The property each cell function of each module holds its value at. */
const CELLS: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map([
  ['vue', new Map([['ref', 'value'], ['shallowRef', 'value']])],
  ['react', new Map([['useRef', 'current']])]
])

/** What a name is bound to in another module: the module, and the export it is (`name`), or null where it is the whole module. */
interface Binding { module: string, name: string | null }

/** The module `require('x')` loads, where `expression` is that call. */
function requiredModule (expression: ts.Expression | undefined): string | undefined {
  const call = expression === undefined ? undefined : inner(expression, false)
  const first = call !== undefined && ts.isCallExpression(call) && ts.isIdentifier(call.expression) && call.expression.text === 'require' ? call.arguments[0] : undefined
  return first !== undefined && ts.isStringLiteralLike(first) ? first.text : undefined
}

/** The module a value import (not a type) names, or none. */
function importedModule (declaration: ts.ImportDeclaration | ts.JSDocImportTag): string | undefined {
  return ts.isImportDeclaration(declaration) && ts.isStringLiteral(declaration.moduleSpecifier) ? declaration.moduleSpecifier.text : undefined
}

/** What the name `declaration` declares is bound to: an import or a require of a module, or of one of its exports. */
function bindingOf (declaration: ts.Node): Binding | undefined {
  if (ts.isImportClause(declaration) || ts.isNamespaceImport(declaration)) {
    const clause = ts.isImportClause(declaration) ? declaration : declaration.parent
    const module = clause.isTypeOnly ? undefined : importedModule(clause.parent)
    return module === undefined ? undefined : { module, name: null }
  }
  if (ts.isImportSpecifier(declaration)) {
    const clause = declaration.parent.parent
    const module = declaration.isTypeOnly || clause.isTypeOnly ? undefined : importedModule(clause.parent)
    return module === undefined ? undefined : { module, name: (declaration.propertyName ?? declaration.name).text }
  }
  if (ts.isVariableDeclaration(declaration)) {
    const module = requiredModule(declaration.initializer)
    return module === undefined ? undefined : { module, name: null }
  }
  if (ts.isBindingElement(declaration) && ts.isObjectBindingPattern(declaration.parent) && declaration.dotDotDotToken === undefined) {
    const owner = declaration.parent.parent
    const module = ts.isVariableDeclaration(owner) ? requiredModule(owner.initializer) : undefined
    const name = declaration.propertyName === undefined ? (ts.isIdentifier(declaration.name) ? declaration.name.text : undefined) : keyOf(declaration.propertyName)
    return module === undefined || name === undefined ? undefined : { module, name }
  }
  return undefined
}

/** The property the cell `call` makes holds its value at, or undefined for a call that makes none. */
export function cellKey (call: ts.CallExpression, scopes: Scopes): string | undefined {
  const callee = inner(call.expression, false)
  if (ts.isIdentifier(callee)) {
    const declaration = scopes.declarationOf(callee)
    if (declaration === undefined) return CELLS.get('vue')?.get(callee.text)
    const bound = bindingOf(declaration)
    return bound === undefined || bound.name === null ? undefined : CELLS.get(bound.module)?.get(bound.name)
  }
  if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression)) {
    const declaration = scopes.declarationOf(callee.expression)
    const bound = declaration === undefined ? undefined : bindingOf(declaration)
    return bound === undefined || bound.name !== null ? undefined : CELLS.get(bound.module)?.get(callee.name.text)
  }
  return undefined
}

/** The files Svelte reads runes in: a component, whose script the scan names `<file>.svelte.<ext>`, and a module `<name>.svelte.js` or `.svelte.ts`. */
const RUNE_FILE = /\.svelte\.[cm]?[jt]sx?$/i

/**
 * Whether `call` is Svelte's `$state(...)` or `$state.raw(...)`, which make the variable, class field or property they are
 * written for hold the value they are given and each value the code assigns it, with no property of their own to read it at.
 * It is one in a file Svelte reads runes in, where the file declares no `$state` itself.
 */
export function isStateRune (call: ts.CallExpression, scopes: Scopes): boolean {
  if (!RUNE_FILE.test(call.getSourceFile().fileName)) return false
  const callee = inner(call.expression, false)
  const name = ts.isPropertyAccessExpression(callee) && callee.name.text === 'raw' ? inner(callee.expression, false) : callee
  return ts.isIdentifier(name) && name.text === '$state' && scopes.declarationOf(name) === undefined
}
