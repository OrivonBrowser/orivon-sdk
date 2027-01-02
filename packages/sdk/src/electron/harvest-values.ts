// What a bundler config replaces a name with, as the SDK's own bundler takes it. A config gives code: webpack's DefinePlugin
// takes any expression, and esbuild's `define` only a value written out or a name. So the code is read with the parser and
// folded to the value it always has; code that is more than that has no value here, and the caller says so.
import ts from 'typescript'
import { folded, inner } from '../detect/fold.ts'
import { scopesOf } from '../detect/scope.ts'
import { parseSource } from '../detect/source.ts'

const NAMES = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/

/** The one expression `code` is, or undefined when it is none, or more than one. */
function expressionOf (code: string): ts.Expression | undefined {
  const tree = parseSource(`(${code}\n)`, 'value.js')
  const broken = (tree as unknown as { parseDiagnostics?: readonly unknown[] }).parseDiagnostics?.length ?? 0
  const [statement] = tree.statements
  return broken > 0 || tree.statements.length !== 1 || statement === undefined || !ts.isExpressionStatement(statement) ? undefined : inner(statement.expression, false)
}

/** A name, `import.meta`, or a member of either. */
function isChain (node: ts.Expression): boolean {
  let at = node
  while (ts.isPropertyAccessExpression(at) && ts.isIdentifier(at.name)) at = at.expression
  return ts.isIdentifier(at) || ts.isMetaProperty(at)
}

/** Names joined by dots, none of them a word of the language: what a name to replace may be, and what may replace one when it is no value. */
export function isEntityName (text: string): boolean {
  if (!NAMES.test(text)) return false
  const expression = expressionOf(text)
  return expression !== undefined && isChain(expression)
}

/**
 * `code` as the text of a `define`: JSON for a value (a string in any quotes, a number, a list or an object of values, a
 * template with nothing computed in it), the name itself for names joined by dots, `undefined` for `void 0`. Undefined for
 * any other code: a call, an operator, a pattern.
 */
export function defineValue (code: string): string | undefined {
  const text = code.trim()
  try {
    return JSON.stringify(JSON.parse(text))
  } catch {
    // Not JSON: read as JavaScript below.
  }
  const expression = expressionOf(text)
  if (expression === undefined) return undefined
  if (NAMES.test(text) && isChain(expression)) return text
  if (ts.isVoidExpression(expression)) return 'undefined'
  const value = folded(expression, { scopes: scopesOf() })
  return value === undefined ? undefined : JSON.stringify(value)
}
