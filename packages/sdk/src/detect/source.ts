// A source file read with TypeScript's parser, by its extension; a page's text is read as JavaScript. And the constants a
// module exports, for a value another module imports from it: `export const`, a `const` exported by name, and `export
// default` of a value, each folded in its own module alone, so that a value is never more than one import away.
import ts from 'typescript'
import { folded } from './fold.ts'
import { scopesOf } from './scope.ts'
import { sourceFileOf } from './parse-file.ts'
import type { Literal } from './types.ts'

function scriptKind (file: string): ts.ScriptKind {
  if (/\.tsx$/i.test(file)) return ts.ScriptKind.TSX
  if (/\.[cm]?ts$/i.test(file)) return ts.ScriptKind.TS
  if (/\.jsx$/i.test(file)) return ts.ScriptKind.JSX
  return ts.ScriptKind.JS
}

export const parseSource = (text: string, file: string): ts.SourceFile => sourceFileOf(ts, file, text, scriptKind(file))

const exported = (statement: ts.Statement): boolean => ts.canHaveModifiers(statement) && (ts.getModifiers(statement) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)

/** The literal each name `text`, the source of `file`, exports as a constant; a name it does not export so is absent. */
export function exportedConstants (text: string, file: string): ReadonlyMap<string, Literal> {
  const tree = parseSource(text, file)
  const ctx = { scopes: scopesOf() }
  const found = new Map<string, Literal>()
  const keep = (name: string, value: Literal | undefined): void => { if (value !== undefined && !found.has(name)) found.set(name, value) }
  for (const statement of tree.statements) {
    if (ts.isVariableStatement(statement) && exported(statement) && (statement.declarationList.flags & ts.NodeFlags.Const) !== 0) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.initializer !== undefined) keep(declaration.name.text, folded(declaration.initializer, ctx))
      }
    } else if (ts.isExportDeclaration(statement) && statement.moduleSpecifier === undefined && !statement.isTypeOnly && statement.exportClause !== undefined && ts.isNamedExports(statement.exportClause)) {
      for (const element of statement.exportClause.elements) {
        const local = element.propertyName ?? element.name
        if (!element.isTypeOnly && ts.isIdentifier(local)) keep(element.name.text, folded(local, ctx))
      }
    } else if (ts.isExportAssignment(statement) && statement.isExportEquals !== true) {
      keep('default', folded(statement.expression, ctx))
    }
  }
  return found
}
