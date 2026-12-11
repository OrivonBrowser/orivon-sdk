// The names a script reads that nothing declares: no scope of the text, no page, no Worker, not Node. In Electron such a name is
// a constant the app's own build writes into the built file after its bundler ran; bundled from source it is still a bare name,
// and reading it stops the app. The text is read with the SDK's parser and its reading of scopes (`detect/scope.ts`); the names
// a page, a Worker and JavaScript itself have are the ones TypeScript's own library files declare, read once from the installed
// package. A name the code asks about (with `typeof`, with `in`, or as a member of the global object) or assigns is the code's
// own business and is left out.
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import ts from 'typescript'
import { scopesOf } from '../detect/scope.ts'
import { parseSource } from '../detect/source.ts'

/** What Node gives every module, and what JavaScript has that no library file declares as a variable. */
const NODE_NAMES = ['require', 'module', 'exports', '__dirname', '__filename', 'process', 'Buffer', 'global', 'setImmediate', 'clearImmediate', 'arguments', 'undefined', 'globalThis']
/** The names the global object goes by. */
const GLOBAL_OBJECTS = new Set(['globalThis', 'window', 'self', 'global'])
/** The library that describes Windows Script Host, whose globals no page and no Node has. */
const NOT_A_PAGE = 'lib.scripthost.d.ts'
const DECLARED = /^declare (?:var|let|const|function|class|namespace|module) ([A-Za-z_$][\w$]*)/gm
/** Fewer names than this is not the library: nothing is then called free. */
const FEWEST_NAMES = 500

let known: ReadonlySet<string> | null | undefined

/** Every global a page, a Worker, JavaScript or Node has; null when TypeScript's library files cannot be read. */
function knownNames (): ReadonlySet<string> | null {
  if (known !== undefined) return known
  const names = new Set(NODE_NAMES)
  try {
    const lib = dirname(createRequire(import.meta.url).resolve('typescript'))
    for (const file of readdirSync(lib)) {
      if (!/^lib\..*\.d\.ts$/.test(file) || file === NOT_A_PAGE) continue
      for (const match of readFileSync(join(lib, file), 'utf8').matchAll(DECLARED)) names.add(match[1] as string)
    }
  } catch {
    // Counted below: a library that was not read declares too few names.
  }
  known = names.size < FEWEST_NAMES ? null : names
  return known
}

/** Whether `node` reads a variable: not the name of a declaration, of a member, of a property or of a label. */
function reads (node: ts.Identifier): boolean {
  const parent = node.parent as ts.Node & { name?: ts.Node, propertyName?: ts.Node, label?: ts.Node }
  if (parent.propertyName === node || parent.label === node) return false
  if (ts.isShorthandPropertyAssignment(parent)) return true
  return parent.name !== node && !ts.isQualifiedName(parent) && !ts.isTypeReferenceNode(parent) && !ts.isExportSpecifier(parent) && !ts.isJsxAttribute(parent)
}

const ASSIGNS = new Set([ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken])

function skipParens (node: ts.Node): ts.Node {
  let at = node
  while (ts.isParenthesizedExpression(at)) at = at.expression
  return at
}

/** The names an assignment writes: its target, or each name of a target that takes a value apart. */
function written (target: ts.Node, into: Set<string>): void {
  const at = skipParens(target)
  if (ts.isIdentifier(at)) into.add(at.text)
  else if (ts.isArrayLiteralExpression(at)) for (const element of at.elements) written(ts.isSpreadElement(element) ? element.expression : element, into)
  else if (ts.isBinaryExpression(at) && at.operatorToken.kind === ts.SyntaxKind.EqualsToken) written(at.left, into)
  else if (ts.isObjectLiteralExpression(at)) {
    for (const member of at.properties) {
      if (ts.isShorthandPropertyAssignment(member)) into.add(member.name.text)
      else if (ts.isPropertyAssignment(member)) written(member.initializer, into)
      else if (ts.isSpreadAssignment(member)) written(member.expression, into)
    }
  }
}

/**
 * Each free name of `tree` to the offset it is first read at. A function declared in a block is known to the whole function
 * around it, as a script that is no module has it.
 */
function freeReads (tree: ts.SourceFile): Map<string, number> {
  const names = knownNames()
  const found = new Map<string, number>()
  if (names === null) return found
  const scopes = scopesOf()
  const left = new Set<string>()
  const candidates: ts.Identifier[] = []
  const lifted = new Map<ts.Node, Set<string>>()
  const stack: ts.Node[] = [tree]
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (ts.isTypeOfExpression(node)) {
      const asked = skipParens(node.expression)
      if (ts.isIdentifier(asked)) left.add(asked.text)
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
      written(node.left, left)
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.InKeyword && ts.isStringLiteralLike(node.left)) {
      left.add(node.left.text)
    } else if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && GLOBAL_OBJECTS.has(node.expression.text)) {
      left.add(node.name.text)
    } else if ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) && ASSIGNS.has(node.operator)) {
      const target = skipParens(node.operand)
      if (ts.isIdentifier(target)) left.add(target.text)
    } else if (ts.isFunctionDeclaration(node) && node.name !== undefined && !ts.isSourceFile(node.parent) && !(ts.isBlock(node.parent) && ts.isFunctionLike(node.parent.parent))) {
      let owner: ts.Node = node.parent
      while (!ts.isSourceFile(owner) && !ts.isFunctionLike(owner)) owner = owner.parent
      const inside = lifted.get(owner) ?? new Set<string>()
      inside.add(node.name.text)
      lifted.set(owner, inside)
    } else if (ts.isIdentifier(node) && node.text !== '' && !names.has(node.text) && reads(node)) {
      candidates.push(node)
    }
    ts.forEachChild(node, (child) => { stack.push(child) })
  }
  const isLifted = (node: ts.Identifier): boolean => {
    for (let at: ts.Node | undefined = node.parent; at !== undefined; at = at.parent) if (lifted.get(at)?.has(node.text) === true) return true
    return false
  }
  for (const node of candidates) {
    if (left.has(node.text) || scopes.declarationOf(node) !== undefined || isLifted(node)) continue
    const at = node.getStart(tree)
    const first = found.get(node.text)
    if (first === undefined || at < first) found.set(node.text, at)
  }
  return found
}

function parsed (text: string, file: string): ts.SourceFile | undefined {
  try {
    return parseSource(text, file)
  } catch {
    return undefined
  }
}

/** The free names of `text`, a script, in the order it first reads each. */
export function freeNamesIn (text: string, file = 'bundle.js'): string[] {
  const tree = parsed(text, file)
  return tree === undefined ? [] : [...freeReads(tree)].sort((one, other) => one[1] - other[1]).map(([name]) => name)
}

/** Each free name of `text`, the source of `file`, to the line that first reads it, from 1. */
export function freeLinesIn (text: string, file: string): Map<string, number> {
  const tree = parsed(text, file)
  if (tree === undefined) return new Map()
  return new Map([...freeReads(tree)].map(([name, at]) => [name, tree.getLineAndCharacterOfPosition(at).line + 1]))
}
