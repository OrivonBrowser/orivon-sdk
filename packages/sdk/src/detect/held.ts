// What a property holds where the file itself puts it there, for the scanner to follow a socket or a server the code keeps
// on a property and opens later, within one file. A property is a path of names read from an object the reader can be sure
// of, and the same path read from the same object is the same property:
// - `this` in a member of a class (its constructor, a method, an accessor or a field, not a static one) is an instance of
//   the class; `this` in a function, and in a function the file assigns to `<that function>.prototype.<name>`, is an
//   instance of that function; `this` in an arrow function is the one around it.
// - A name is the object its declaration holds, while the file gives the name no other value; a name declared with `this`
//   is that `this`.
// - A name declared with the cell Vue's `ref` or `shallowRef` or React's `useRef` makes (`cells.ts`) is the cell, which holds
//   its value at `value` or at `current`. A cell declared `const` is followed whatever binds its name elsewhere (a
//   template's `v-model`), where any other name a template may bind is not.
// The values the file puts at a path are those assigned to it (`=`, `||=`, `??=`), a class's field, what the declaration of a
// cell gives it, and what an object written in place gives each path below it (`this.pool = { server: ... }`,
// `const pool = { server: ... }`, `ref({ server: ... })`). Not followed: `this` in any other function or in a static member,
// a subclass's or another file's read, a computed key, a name assigned again, an import, a cell that a function makes or is
// given (the file does not show what it holds), a name a template reads where Vue unwraps a cell, and what `reactive` wraps.
import ts from 'typescript'
import { cellKey } from './cells.ts'
import { inner, keyOf } from './fold.ts'
import type { Scopes } from './scope.ts'

/** A property read: `a.b`, `a?.b` or `a['b']`. */
export type Chain = ts.PropertyAccessExpression | ts.ElementAccessExpression

export const isChain = (node: ts.Node): node is Chain => ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)

/** The member a chain reads: its name, or a key written as a string. */
export function chainKey (chain: Chain): string | undefined {
  if (ts.isPropertyAccessExpression(chain)) return keyOf(chain.name)
  const key = inner(chain.argumentExpression, false)
  return ts.isStringLiteral(key) || ts.isNoSubstitutionTemplateLiteral(key) ? key.text : undefined
}

/** An instance of a class or of a function, as `this` is in its members. */
interface Instance { of: ts.Node }

/** The object a property is read from: an instance, or the value a declaration holds. */
type Owner = ts.Node | Instance

export interface Held {
  /** Each value the file puts at the property `chain` reads, on the same object by the same path; none where the object is not one the reader can be sure of. */
  valuesAt: (chain: Chain) => readonly ts.Expression[]
}

const ASSIGNS: ReadonlySet<ts.SyntaxKind> = new Set([ts.SyntaxKind.EqualsToken, ts.SyntaxKind.BarBarEqualsToken, ts.SyntaxKind.QuestionQuestionEqualsToken])

const isStatic = (node: ts.Node): boolean => (ts.getCombinedModifierFlags(node as ts.Declaration) & ts.ModifierFlags.Static) !== 0

/** The node a declaration names as a constructor: a function or a class, declared or held by a variable. */
function constructorOf (declaration: ts.Node | undefined): ts.Node | undefined {
  if (declaration === undefined) return undefined
  if (ts.isFunctionDeclaration(declaration) || ts.isClassDeclaration(declaration)) return declaration
  const value = ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined ? inner(declaration.initializer, false) : undefined
  return value !== undefined && (ts.isFunctionExpression(value) || ts.isClassExpression(value)) ? value : undefined
}

/** The properties of the file `tree` and what the file puts at each, read once, when the first is asked for. */
export function heldIn (tree: ts.SourceFile, scopes: Scopes): Held {
  const instances = new Map<ts.Node, Instance>()
  const instanceOf = (node: ts.Node): Instance => {
    const found = instances.get(node) ?? { of: node }
    instances.set(node, found)
    return found
  }

  /** The constructor a function is a member of: itself as a declaration or a variable's value, or the one whose prototype it is assigned to. */
  const ownFunction = (fn: ts.FunctionDeclaration | ts.FunctionExpression): ts.Node | undefined => {
    if (ts.isFunctionDeclaration(fn)) return fn
    let at: ts.Node = fn
    while (ts.isParenthesizedExpression(at.parent)) at = at.parent
    const parent = at.parent
    if (ts.isVariableDeclaration(parent)) return constructorOf(parent)
    if (!ts.isBinaryExpression(parent) || parent.right !== at || parent.operatorToken.kind !== ts.SyntaxKind.EqualsToken || !isChain(parent.left)) return undefined
    const prototype = inner(parent.left.expression, false)
    if (!isChain(prototype) || chainKey(prototype) !== 'prototype') return undefined
    const named = inner(prototype.expression, false)
    return ts.isIdentifier(named) ? constructorOf(scopes.declarationOf(named)) : undefined
  }

  /** The instance `this` is at `node`, or none. */
  const thisAt = (node: ts.Node): Instance | undefined => {
    for (let at = node.parent; !ts.isSourceFile(at); at = at.parent) {
      if (ts.isArrowFunction(at)) continue
      if (ts.isPropertyDeclaration(at) && ts.isClassLike(at.parent)) return isStatic(at) ? undefined : instanceOf(at.parent)
      if (ts.isConstructorDeclaration(at) || ts.isMethodDeclaration(at) || ts.isGetAccessorDeclaration(at) || ts.isSetAccessorDeclaration(at)) {
        return ts.isClassLike(at.parent) && !isStatic(at) ? instanceOf(at.parent) : undefined
      }
      if (ts.isFunctionDeclaration(at) || ts.isFunctionExpression(at)) {
        const own = ownFunction(at)
        return own === undefined ? undefined : instanceOf(own)
      }
      if (ts.isFunctionLike(at) || ts.isClassStaticBlockDeclaration(at)) return undefined
    }
    return undefined
  }

  /** What a declaration of a cell gives it: the property it holds its value at, and the value it is made with, if any. */
  const cellOf = (declaration: ts.Node): { key: string, given: ts.Expression | undefined } | undefined => {
    const value = ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined ? inner(declaration.initializer, false) : undefined
    const key = value !== undefined && ts.isCallExpression(value) ? cellKey(value, scopes) : undefined
    const given = value !== undefined && ts.isCallExpression(value) ? value.arguments[0] : undefined
    return key === undefined ? undefined : { key, given: given === undefined || ts.isSpreadElement(given) ? undefined : given }
  }

  /** Whether the code gives the name `declaration` declares another value: never for a cell declared `const`, which a template's own binding of its name does not replace. */
  const assignedAgain = (declaration: ts.Node): boolean =>
    scopes.assignedAgain(declaration) && !(cellOf(declaration) !== undefined && (ts.getCombinedNodeFlags(declaration as ts.VariableDeclaration) & ts.NodeFlags.Const) !== 0)

  /** The object `expression` is, as a property is read from it, or none. */
  const ownerOf = (expression: ts.Expression): Owner | undefined => {
    const at = inner(expression, false)
    if (at.kind === ts.SyntaxKind.ThisKeyword) return thisAt(at)
    if (!ts.isIdentifier(at)) return undefined
    const declaration = scopes.declarationOf(at)
    if (declaration === undefined || !(ts.isVariableDeclaration(declaration) || ts.isParameter(declaration)) || assignedAgain(declaration)) return undefined
    const value = declaration.initializer === undefined ? undefined : inner(declaration.initializer, false)
    return value?.kind === ts.SyntaxKind.ThisKeyword ? thisAt(value) : declaration
  }

  /** The object a chain is read from and the path of names it reads, or none. */
  const placeOf = (chain: Chain): { owner: Owner, path: string } | undefined => {
    const keys: string[] = []
    let at: ts.Expression = chain
    while (isChain(at)) {
      const key = chainKey(at)
      if (key === undefined) return undefined
      keys.unshift(key)
      at = inner(at.expression, false)
    }
    const owner = ownerOf(at)
    return owner === undefined ? undefined : { owner, path: keys.join('\0') }
  }

  /** Each value the file puts at each path, by the object it is put on. */
  const valuesOf = (): Map<Owner, Map<string, ts.Expression[]>> => {
    const all = new Map<Owner, Map<string, ts.Expression[]>>()
    const put = (owner: Owner, path: readonly string[], value: ts.Expression): void => {
      if (path.length > 0) {
        const paths = all.get(owner) ?? new Map<string, ts.Expression[]>()
        all.set(owner, paths)
        paths.set(path.join('\0'), [...(paths.get(path.join('\0')) ?? []), value])
      }
      const written = inner(value, false)
      if (!ts.isObjectLiteralExpression(written)) return
      for (const property of written.properties) {
        const key = ts.isPropertyAssignment(property) ? keyOf(property.name) : undefined
        if (key !== undefined && ts.isPropertyAssignment(property)) put(owner, [...path, key], property.initializer)
        else if (ts.isShorthandPropertyAssignment(property)) put(owner, [...path, property.name.text], property.name)
      }
    }
    const read = (node: ts.Node): void => {
      if (ts.isBinaryExpression(node) && ASSIGNS.has(node.operatorToken.kind) && isChain(node.left)) {
        const place = placeOf(node.left)
        if (place !== undefined) put(place.owner, place.path.split('\0'), node.right)
      } else if (ts.isPropertyDeclaration(node) && ts.isClassLike(node.parent) && !isStatic(node) && node.initializer !== undefined) {
        const key = keyOf(node.name)
        if (key !== undefined) put(instanceOf(node.parent), [key], node.initializer)
      } else if (ts.isVariableDeclaration(node) && node.initializer !== undefined) {
        const cell = cellOf(node)
        if (ts.isObjectLiteralExpression(inner(node.initializer, false))) put(node, [], node.initializer)
        else if (cell?.given !== undefined) put(node, [cell.key], cell.given)
      }
      ts.forEachChild(node, read)
    }
    read(tree)
    return all
  }
  let values: Map<Owner, Map<string, ts.Expression[]>> | undefined

  return {
    valuesAt (chain) {
      const place = placeOf(chain)
      if (place === undefined) return []
      values ??= valuesOf()
      return values.get(place.owner)?.get(place.path) ?? []
    }
  }
}
