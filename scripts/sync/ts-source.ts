// Reading facts out of Orivon's TypeScript with the compiler's own parser, so a
// constant is read as the compiler reads it. Every reader here is strict: a
// node of a shape it does not know fails with the file and what it found,
// because a refactor on the Orivon side must be noticed, never half understood.
import ts from 'typescript'
import { SyncError } from './sync-error.ts'

export const RESYNC_ADVICE = 'the generator in scripts/sync/ has to learn the new shape'

export function parseSource (text: string, file: string): ts.SourceFile {
  return ts.createSourceFile(file, text, ts.ScriptTarget.ES2023, true, ts.ScriptKind.TS)
}

export function fail (file: string, what: string): never {
  throw new SyncError(`${file}: ${what}: ${RESYNC_ADVICE}`)
}

/** The text of a node with its whitespace collapsed and no closing semicolon, for comparing a statement with the one expected. */
export function normalized (node: ts.Node, source: ts.SourceFile): string {
  return node.getText(source).replace(/\s+/g, ' ').replace(/;$/, '').trim()
}

/** Strips parentheses, `as const` and `satisfies`, which change what the compiler thinks of a value and not the value. */
export function unwrap (node: ts.Expression): ts.Expression {
  let current = node
  while (ts.isParenthesizedExpression(current) || ts.isAsExpression(current) || ts.isSatisfiesExpression(current)) current = current.expression
  return current
}

/** The name of a property or member when it is an identifier or a string literal. */
export function nameOf (name: ts.PropertyName | undefined): string | undefined {
  if (name === undefined) return undefined
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : undefined
}

/** The initializer of a top-level `const <name> = ...`, or undefined when the file declares none. */
export function constInitializer (source: ts.SourceFile, name: string): ts.Expression | undefined {
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement) || (statement.declarationList.flags & ts.NodeFlags.Const) === 0) continue
    for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.name.text === name && declaration.initializer !== undefined) return declaration.initializer
    }
  }
  return undefined
}

export type Literal = string | number | boolean | null | Literal[] | { [key: string]: Literal }

/** The value of an expression made only of literals: strings, numbers, booleans, null, arrays and objects of those. */
export function literalOf (node: ts.Expression, file: string, what: string): Literal {
  const value = unwrap(node)
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) return value.text
  if (ts.isNumericLiteral(value)) return Number(value.text)
  if (ts.isPrefixUnaryExpression(value) && value.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(value.operand)) return -Number(value.operand.text)
  if (value.kind === ts.SyntaxKind.TrueKeyword) return true
  if (value.kind === ts.SyntaxKind.FalseKeyword) return false
  if (value.kind === ts.SyntaxKind.NullKeyword) return null
  if (ts.isArrayLiteralExpression(value)) return value.elements.map((element, index) => literalOf(element, file, `${what}[${String(index)}]`))
  if (ts.isObjectLiteralExpression(value)) {
    const entries = value.properties.map((property): [string, Literal] => {
      const key = ts.isPropertyAssignment(property) ? nameOf(property.name) : undefined
      if (!ts.isPropertyAssignment(property) || key === undefined) return fail(file, `${what} has a member that is not \`name: literal\` (${normalized(property, value.getSourceFile())})`)
      return [key, literalOf(property.initializer, file, `${what}.${key}`)]
    })
    return Object.fromEntries(entries)
  }
  return fail(file, `${what} is not made of literals (${normalized(value, value.getSourceFile())})`)
}

/** `literalOf` for an array of strings, which the caller names in `what`. */
export function stringList (node: ts.Expression, file: string, what: string): string[] {
  const value = literalOf(node, file, what)
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) return fail(file, `${what} is not an array of string literals`)
  return value as string[]
}

/** `literalOf` for an object whose values are all numbers. */
export function numberRecord (node: ts.Expression, file: string, what: string): Record<string, number> {
  const value = literalOf(node, file, what)
  if (typeof value !== 'object' || value === null || Array.isArray(value) || !Object.values(value).every((item) => typeof item === 'number')) {
    return fail(file, `${what} is not an object of number literals`)
  }
  return value as Record<string, number>
}
