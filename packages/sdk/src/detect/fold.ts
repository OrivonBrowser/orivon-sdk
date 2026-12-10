// An expression folded to the value it always has, when the code writes that value out: a number, a string, a template
// whose holes fold, `true`, `false`, `null`, a `const` of the file in scope, and arrays and objects of those. Anything else,
// a variable, a call or a sum, has no literal value.
import ts from 'typescript'
import type { Scopes } from './scope.ts'
import type { Literal } from './types.ts'

/** How many constants one value may pass through: a constant that names itself ends here. */
const MAX_DEPTH = 8

/** The expression inside parentheses, a type assertion, `satisfies` and `!`, and `await` too when `throughAwait`. */
export function inner (node: ts.Expression, throughAwait: boolean): ts.Expression {
  let at = node
  while (ts.isParenthesizedExpression(at) || ts.isAsExpression(at) || ts.isSatisfiesExpression(at) || ts.isNonNullExpression(at) ||
    ts.isTypeAssertionExpression(at) || (throughAwait && ts.isAwaitExpression(at))) at = at.expression
  return at
}

/** The name of a property as written, or undefined for a computed one. */
export function keyOf (name: ts.PropertyName): string | undefined {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name) || ts.isPrivateIdentifier(name) ? name.text : undefined
}

function constant (name: ts.Identifier, scopes: Scopes, depth: number): Literal | undefined {
  const declaration = scopes.declarationOf(name)
  if (declaration === undefined || !ts.isVariableDeclaration(declaration) || !ts.isIdentifier(declaration.name) || declaration.initializer === undefined) return undefined
  if ((declaration.parent.flags & ts.NodeFlags.Const) === 0) return undefined
  return folded(declaration.initializer, scopes, depth + 1)
}

function object (node: ts.ObjectLiteralExpression, scopes: Scopes, depth: number): Literal | undefined {
  const entries: [string, Literal][] = []
  for (const property of node.properties) {
    if (ts.isSpreadAssignment(property)) return undefined
    const key = keyOf(property.name)
    if (key === undefined) return undefined
    const value = ts.isPropertyAssignment(property) ? folded(property.initializer, scopes, depth + 1)
      : ts.isShorthandPropertyAssignment(property) ? constant(property.name, scopes, depth)
        : undefined
    entries.push([key, value ?? null])
  }
  return Object.fromEntries(entries)
}

function template (node: ts.TemplateExpression, scopes: Scopes, depth: number): string | undefined {
  let text = node.head.text
  for (const span of node.templateSpans) {
    const value = folded(span.expression, scopes, depth + 1)
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') return undefined
    text += String(value) + span.literal.text
  }
  return text
}

/** The literal `node` always is, or undefined when it is not one. */
export function folded (node: ts.Expression, scopes: Scopes, depth = 0): Literal | undefined {
  if (depth > MAX_DEPTH) return undefined
  const at = inner(node, false)
  if (ts.isNumericLiteral(at)) return Number(at.text)
  if (ts.isStringLiteral(at) || ts.isNoSubstitutionTemplateLiteral(at)) return at.text
  if (ts.isTemplateExpression(at)) return template(at, scopes, depth)
  if (at.kind === ts.SyntaxKind.TrueKeyword) return true
  if (at.kind === ts.SyntaxKind.FalseKeyword) return false
  if (at.kind === ts.SyntaxKind.NullKeyword) return null
  if (ts.isPrefixUnaryExpression(at) && (at.operator === ts.SyntaxKind.MinusToken || at.operator === ts.SyntaxKind.PlusToken)) {
    const value = folded(at.operand, scopes, depth + 1)
    return typeof value === 'number' ? (at.operator === ts.SyntaxKind.MinusToken ? -value : value) : undefined
  }
  if (ts.isIdentifier(at)) return constant(at, scopes, depth)
  if (ts.isArrayLiteralExpression(at)) {
    if (at.elements.some((element) => ts.isSpreadElement(element))) return undefined
    return at.elements.map((element) => folded(element, scopes, depth + 1) ?? null)
  }
  if (ts.isObjectLiteralExpression(at)) return object(at, scopes, depth)
  return undefined
}
