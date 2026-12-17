// An expression folded to the value it always has, when the code writes that value out: a number, a string, a template
// whose holes fold, a string joined with `+`, `true`, `false`, `null`, a `const` of the file in scope (or a `let` or `var`
// no code of the file assigns again, as a bundler writes a module's constant) or one a module of the project exports,
// `new URL(...)` of strings, and arrays and objects of those. Anything else, a variable the code assigns, a call or a sum of
// numbers, has no literal value.
import ts from 'typescript'
import type { Scopes } from './scope.ts'
import type { Literal } from './types.ts'

/** How many constants one value may pass through: a constant that names itself ends here. */
const MAX_DEPTH = 8

export interface FoldContext {
  scopes: Scopes
  /** The literal a module of the project exports under `name` (`default` for its default export), folded in that module alone. */
  imported?: ((specifier: string, name: string) => Literal | undefined) | undefined
}

/** The expression inside parentheses, a type assertion, `satisfies` and `!`, and `await` too when `throughAwait`. */
export function inner (node: ts.Expression, throughAwait: boolean): ts.Expression {
  let at = node
  while (ts.isParenthesizedExpression(at) || ts.isAsExpression(at) || ts.isSatisfiesExpression(at) || ts.isNonNullExpression(at) ||
    ts.isTypeAssertionExpression(at) || (throughAwait && ts.isAwaitExpression(at))) at = at.expression
  return at
}

/** Whether `node` empties what it is put in: `null`, `undefined` or `void 0`. */
export function empties (node: ts.Expression): boolean {
  const at = inner(node, false)
  return at.kind === ts.SyntaxKind.NullKeyword || ts.isVoidExpression(at) || (ts.isIdentifier(at) && at.text === 'undefined')
}

/** The name of a property as written, or undefined for a computed one. */
export function keyOf (name: ts.PropertyName): string | undefined {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name) || ts.isPrivateIdentifier(name) ? name.text : undefined
}

/** The value of a constant `name` stands for: a `const` of the file or a name it never assigns again, or a value bound by an import from a module of the project. */
function constant (name: ts.Identifier, ctx: FoldContext, depth: number): Literal | undefined {
  const declaration = ctx.scopes.declarationOf(name)
  if (declaration === undefined) return undefined
  if (ts.isImportSpecifier(declaration) || ts.isImportClause(declaration)) return importedValue(declaration, ctx)
  if (!ts.isVariableDeclaration(declaration) || !ts.isIdentifier(declaration.name) || declaration.initializer === undefined) return undefined
  if ((declaration.parent.flags & ts.NodeFlags.Const) === 0 && ctx.scopes.assignedAgain(declaration)) return undefined
  return folded(declaration.initializer, ctx, depth + 1)
}

function importedValue (declaration: ts.ImportSpecifier | ts.ImportClause, ctx: FoldContext): Literal | undefined {
  const clause = ts.isImportClause(declaration) ? declaration : declaration.parent.parent
  const specifier = clause.parent.moduleSpecifier
  if (ctx.imported === undefined || clause.isTypeOnly || (ts.isImportSpecifier(declaration) && declaration.isTypeOnly) || !ts.isStringLiteral(specifier)) return undefined
  return ctx.imported(specifier.text, ts.isImportClause(declaration) ? 'default' : (declaration.propertyName ?? declaration.name).text)
}

function object (node: ts.ObjectLiteralExpression, ctx: FoldContext, depth: number): Literal | undefined {
  const entries: [string, Literal][] = []
  for (const property of node.properties) {
    if (ts.isSpreadAssignment(property)) return undefined
    const key = keyOf(property.name)
    if (key === undefined) return undefined
    const value = ts.isPropertyAssignment(property) ? folded(property.initializer, ctx, depth + 1)
      : ts.isShorthandPropertyAssignment(property) ? constant(property.name, ctx, depth)
        : undefined
    entries.push([key, value ?? null])
  }
  return Object.fromEntries(entries)
}

const isText = (value: Literal | undefined): value is string | number | boolean => typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'

function template (node: ts.TemplateExpression, ctx: FoldContext, depth: number): string | undefined {
  let text = node.head.text
  for (const span of node.templateSpans) {
    const value = folded(span.expression, ctx, depth + 1)
    if (!isText(value)) return undefined
    text += String(value) + span.literal.text
  }
  return text
}

/** `a + b` where either side is a string: the two joined. A sum of numbers is not folded. */
function joined (node: ts.BinaryExpression, ctx: FoldContext, depth: number): string | undefined {
  const left = folded(node.left, ctx, depth + 1)
  const right = folded(node.right, ctx, depth + 1)
  return isText(left) && isText(right) && (typeof left === 'string' || typeof right === 'string') ? String(left) + String(right) : undefined
}

/** `new URL(address)` or `new URL(address, base)` of strings that make an address: its `href`. */
function url (node: ts.NewExpression, ctx: FoldContext, depth: number): string | undefined {
  if (!ts.isIdentifier(node.expression) || node.expression.text !== 'URL' || ctx.scopes.declarationOf(node.expression) !== undefined) return undefined
  const [address, base, ...rest] = (node.arguments ?? []).map((arg) => folded(arg, ctx, depth + 1))
  if (typeof address !== 'string' || (base !== undefined && typeof base !== 'string') || rest.length > 0) return undefined
  return URL.canParse(address, base) ? new URL(address, base).href : undefined
}

/** The literal `node` always is, or undefined when it is not one. */
export function folded (node: ts.Expression, ctx: FoldContext, depth = 0): Literal | undefined {
  if (depth > MAX_DEPTH) return undefined
  const at = inner(node, false)
  if (ts.isNumericLiteral(at)) return Number(at.text)
  if (ts.isStringLiteral(at) || ts.isNoSubstitutionTemplateLiteral(at)) return at.text
  if (ts.isTemplateExpression(at)) return template(at, ctx, depth)
  if (at.kind === ts.SyntaxKind.TrueKeyword) return true
  if (at.kind === ts.SyntaxKind.FalseKeyword) return false
  if (at.kind === ts.SyntaxKind.NullKeyword) return null
  if (ts.isPrefixUnaryExpression(at) && (at.operator === ts.SyntaxKind.MinusToken || at.operator === ts.SyntaxKind.PlusToken)) {
    const value = folded(at.operand, ctx, depth + 1)
    return typeof value === 'number' ? (at.operator === ts.SyntaxKind.MinusToken ? -value : value) : undefined
  }
  if (ts.isBinaryExpression(at) && at.operatorToken.kind === ts.SyntaxKind.PlusToken) return joined(at, ctx, depth)
  if (ts.isNewExpression(at)) return url(at, ctx, depth)
  if (ts.isIdentifier(at)) return constant(at, ctx, depth)
  if (ts.isArrayLiteralExpression(at)) {
    if (at.elements.some((element) => ts.isSpreadElement(element))) return undefined
    return at.elements.map((element) => folded(element, ctx, depth + 1) ?? null)
  }
  if (ts.isObjectLiteralExpression(at)) return object(at, ctx, depth)
  return undefined
}
