// Every place a TypeScript source names another module, read with the compiler's parser: a comment, a string, a
// regular expression or a template literal that merely looks like an import is never taken for one, and an import
// the text-level reader would miss (a dynamic one inside a template, a triple-slash directive) is never skipped.
import ts from 'typescript'
import { parseSource } from './ts-source.ts'

export type ReferenceKind =
  'import' | 'export' | 'import-equals' | 'dynamic-import' | 'require' | 'import-type' | 'reference-path' | 'reference-types'

export interface ModuleReference {
  /** The module as written, or `<computed>` when it is not a plain string. */
  specifier: string
  line: number
  kind: ReferenceKind
  /** Where the string literal sits in the text, quotes included. Absent for a computed specifier and for a directive. */
  literal?: { start: number, end: number }
  /** An `import` or `export ... from` that already carries `with { ... }`. */
  hasAttributes?: boolean
}

export const COMPUTED = '<computed>'

/** The module references of `text`, in the order they appear. `file` only names it for the parser. */
export function moduleReferences (text: string, file = 'source.ts'): ModuleReference[] {
  const source = parseSource(text, file)
  const found: ModuleReference[] = []
  const lineAt = (position: number): number => source.getLineAndCharacterOfPosition(position).line + 1

  function add (kind: ReferenceKind, node: ts.Node, expression: ts.Node | undefined, attributes?: boolean): void {
    const extra = attributes === undefined ? {} : { hasAttributes: attributes }
    if (expression !== undefined && (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression))) {
      const start = expression.getStart(source)
      found.push({ specifier: expression.text, line: lineAt(start), kind, literal: { start, end: expression.end }, ...extra })
    } else {
      found.push({ specifier: COMPUTED, line: lineAt(node.getStart(source)), kind, ...extra })
    }
  }

  function visit (node: ts.Node): void {
    if (ts.isImportDeclaration(node)) {
      add('import', node, node.moduleSpecifier, node.attributes !== undefined)
    } else if (ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier !== undefined) add('export', node, node.moduleSpecifier, node.attributes !== undefined)
    } else if (ts.isImportEqualsDeclaration(node)) {
      if (ts.isExternalModuleReference(node.moduleReference)) add('import-equals', node, node.moduleReference.expression)
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) add('dynamic-import', node, node.arguments[0])
      else if (ts.isIdentifier(node.expression) && node.expression.text === 'require') add('require', node, node.arguments[0])
    } else if (ts.isImportTypeNode(node)) {
      add('import-type', node, ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)

  for (const reference of source.referencedFiles) found.push({ specifier: reference.fileName, line: lineAt(reference.pos), kind: 'reference-path' })
  for (const reference of source.typeReferenceDirectives) found.push({ specifier: reference.fileName, line: lineAt(reference.pos), kind: 'reference-types' })
  return found.sort((a, b) => a.line - b.line)
}
