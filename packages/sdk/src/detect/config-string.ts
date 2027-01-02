// A framework's configuration file read before the framework runs: the file is parsed, never run. The object it exports is the
// one `defineNuxtConfig({ ... })`, `defineConfig({ ... })`, `export default { ... }`, a name declared in the file that holds the
// object, or `module.exports = { ... }` gives. `configString` is a setting written as a string (Nuxt's and Astro's `srcDir`); one
// a function returns, a spread brings in or that is not a string written out is not read, and the framework's default stands.
// TypeScript is loaded when a file is read for a name it may hold.
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { sourceFileOf } from './parse-file.ts'
import type ts from 'typescript'

let loaded: typeof ts | undefined
export const typescript = (): typeof ts => (loaded ??= createRequire(import.meta.url)('typescript') as typeof ts)

/** The expression under any parentheses, `as`, `satisfies` and `!` around it. */
function inner (node: ts.Expression): ts.Expression {
  const { isParenthesizedExpression, isAsExpression, isSatisfiesExpression, isNonNullExpression } = typescript()
  let found = node
  while (isParenthesizedExpression(found) || isAsExpression(found) || isSatisfiesExpression(found) || isNonNullExpression(found)) found = found.expression
  return found
}

/** The object a file exports as its configuration, as far as the file shows it: a call's first argument, or a name's declaration, followed once. */
export function exportedObject (tree: ts.SourceFile): ts.ObjectLiteralExpression | undefined {
  const t = typescript()
  const declared = new Map<string, ts.Expression>()
  for (const statement of tree.statements) {
    if (!t.isVariableStatement(statement)) continue
    for (const declaration of statement.declarationList.declarations) if (t.isIdentifier(declaration.name) && declaration.initializer !== undefined) declared.set(declaration.name.text, declaration.initializer)
  }
  let exported: ts.Expression | undefined
  for (const statement of tree.statements) {
    if (t.isExportAssignment(statement)) exported = statement.expression
    else if (t.isExpressionStatement(statement) && t.isBinaryExpression(statement.expression) && statement.expression.operatorToken.kind === t.SyntaxKind.EqualsToken && statement.expression.left.getText(tree) === 'module.exports') exported = statement.expression.right
  }
  if (exported === undefined) return undefined
  let value = inner(exported)
  for (let step = 0; step < 2; step += 1) {
    if (t.isCallExpression(value)) {
      const [first] = value.arguments
      if (first === undefined) return undefined
      value = inner(first)
    } else if (t.isIdentifier(value)) {
      const named = declared.get(value.text)
      if (named === undefined) return undefined
      value = inner(named)
    }
  }
  return t.isObjectLiteralExpression(value) ? value : undefined
}

/** The configuration files of `names` that `dir` holds, in the order of `names`, each with its text. */
export function configFiles (dir: string, names: readonly string[]): { name: string, text: string }[] {
  return names.filter((name) => existsSync(join(dir, name))).map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }))
}

/** The tree of a file read as the language its name says: TypeScript, TSX, JSX or JavaScript. */
export function configTree (name: string, text: string): ts.SourceFile {
  const t = typescript()
  const kind = /\.[cm]?ts$/i.test(name) ? t.ScriptKind.TS : /\.tsx$/i.test(name) ? t.ScriptKind.TSX : /\.jsx$/i.test(name) ? t.ScriptKind.JSX : t.ScriptKind.JS
  return sourceFileOf(t, name, text, kind)
}

/** The string the first of the configuration files `names` that `dir` holds sets `key` to, on the object it exports. */
export function configString (dir: string, names: readonly string[], key: string): string | undefined {
  const [file] = configFiles(dir, names)
  if (file === undefined || !file.text.includes(key)) return undefined
  const t = typescript()
  const property = exportedObject(configTree(file.name, file.text))?.properties.find((one) => one.name !== undefined && (t.isIdentifier(one.name) || t.isStringLiteral(one.name)) && one.name.text === key)
  const value = property !== undefined && t.isPropertyAssignment(property) ? inner(property.initializer) : undefined
  return value !== undefined && t.isStringLiteralLike(value) ? value.text : undefined
}
