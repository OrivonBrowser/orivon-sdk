// A module read as the code that runs in the page when its framework takes some of its exports out of the page's build: React
// Router removes `loader`, `action`, `middleware` and `headers` of a route module, Gatsby `getServerData` and `config` of a page,
// and each then drops what nothing else uses. `withoutExports` gives the text with those exports, and what only they used,
// blanked in place (every other character stays, so a use keeps the line and column of the file the developer wrote).
//
// What is dropped is what the frameworks drop: an exported function, class or variable of one of the names, a name in an
// `export { ... }` list, an assignment to a property of one of them (`loader.cache = ...`); then each top-level function, class,
// variable and import that the dropped code named and no kept code names any more, until nothing more goes. A name counts as
// written wherever it appears (a property of the same name too), and an import goes only when every name it binds goes, so
// this keeps at least as much as the framework does.
import { readFileSync } from 'node:fs'
import type ts from 'typescript'
import { configTree, typescript } from './config-string.ts'

/** A module of a project to read, with the text to read in place of the file's own when it holds code the framework takes out. */
export interface ModuleText { file: string, text?: string }

/** One part of a top-level statement that stays or goes by itself. */
interface Unit {
  /** Where it is written, and the whole statement it belongs to. */
  span: { start: number, end: number }
  statement: ts.Statement
  /** The names it binds in the module, and the names the module exports it as. */
  declares: string[]
  exports: string[]
  /** Every identifier written in it. */
  mentions: Set<string>
  /** Whether going when nothing names it is its fate: a declaration that is not exported. */
  droppable: boolean
  removed: boolean
}

type Declaration = ts.FunctionDeclaration | ts.ClassDeclaration

const mentionsOf = (t: typeof ts, node: ts.Node | undefined): Set<string> => {
  const names = new Set<string>()
  const visit = (child: ts.Node): void => {
    if (t.isIdentifier(child)) names.add(child.text)
    t.forEachChild(child, visit)
  }
  if (node !== undefined) visit(node)
  return names
}

/** Every name a binding (an identifier, or a destructuring pattern) introduces. */
function boundNames (t: typeof ts, name: ts.BindingName): string[] {
  if (t.isIdentifier(name)) return [name.text]
  return name.elements.flatMap((element) => (t.isOmittedExpression(element) ? [] : boundNames(t, element.name)))
}

/** `text` with every character of `spans` but a line break turned to a space. */
function blanked (text: string, spans: readonly { start: number, end: number }[]): string {
  let out = ''
  let at = 0
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    if (span.start < at) continue
    out += text.slice(at, span.start) + text.slice(span.start, span.end).replace(/[^\r\n]/g, ' ')
    at = span.end
  }
  return out + text.slice(at)
}

/**
 * `text`, the source of `file`, with the exports `names` take out of the page's build gone, and each declaration and import that
 * only they used. The text itself when it names none of them.
 */
export function withoutExports (text: string, file: string, names: readonly string[]): string {
  if (!names.some((name) => text.includes(name))) return text
  const t = typescript()
  const tree = configTree(file, text)
  const goes = new Set(names)
  const isExported = (node: ts.Node): boolean => t.canHaveModifiers(node) && (t.getModifiers(node) ?? []).some((modifier) => modifier.kind === t.SyntaxKind.ExportKeyword)
  const isDefault = (node: ts.Node): boolean => t.canHaveModifiers(node) && (t.getModifiers(node) ?? []).some((modifier) => modifier.kind === t.SyntaxKind.DefaultKeyword)
  const units: Unit[] = []
  /** The names of the dropped exports, as the module writes them: what `loader.cache = ...` and `export { local as loader }` say. */
  const dropped = new Set<string>()
  const add = (statement: ts.Statement, span: { start: number, end: number }, parts: Partial<Unit>): Unit => {
    const unit: Unit = { span, statement, declares: [], exports: [], mentions: new Set(), droppable: false, removed: false, ...parts }
    units.push(unit)
    return unit
  }
  const whole = (statement: ts.Statement): { start: number, end: number } => ({ start: statement.getStart(tree), end: statement.end })

  for (const statement of tree.statements) {
    if (t.isFunctionDeclaration(statement) || t.isClassDeclaration(statement)) {
      const declaration: Declaration = statement
      const name = declaration.name?.text
      const out = isExported(statement) && !isDefault(statement) && name !== undefined ? [name] : []
      const unit = add(statement, whole(statement), { declares: name === undefined ? [] : [name], exports: out, mentions: mentionsOf(t, statement), droppable: !isExported(statement) })
      if (name !== undefined && goes.has(name) && out.length > 0) { unit.removed = true; dropped.add(name) }
    } else if (t.isVariableStatement(statement)) {
      const exported = isExported(statement)
      const { declarations } = statement.declarationList
      declarations.forEach((declaration, index) => {
        const bound = boundNames(t, declaration.name)
        const next = declarations[index + 1]
        const before = declarations[index - 1]
        const span = declarations.length === 1 ? whole(statement) : next !== undefined ? { start: declaration.getStart(tree), end: next.getStart(tree) } : { start: (before as ts.VariableDeclaration).end, end: declaration.end }
        const unit = add(statement, span, { declares: bound, exports: exported ? bound : [], mentions: mentionsOf(t, declaration), droppable: !exported })
        if (exported && bound.some((name) => goes.has(name))) { unit.removed = true; for (const name of bound) dropped.add(name) }
      })
    } else if (t.isImportDeclaration(statement) && statement.importClause !== undefined && !statement.importClause.isTypeOnly) {
      const clause = statement.importClause
      const bindings = clause.namedBindings
      const names = [clause.name, ...(bindings === undefined ? [] : t.isNamespaceImport(bindings) ? [bindings.name] : bindings.elements.filter((element) => !element.isTypeOnly).map((element) => element.name))]
      for (const name of names) if (name !== undefined) add(statement, whole(statement), { declares: [name.text], droppable: true })
    } else if (t.isExportDeclaration(statement) && statement.exportClause !== undefined && t.isNamedExports(statement.exportClause) && !statement.isTypeOnly) {
      const { elements } = statement.exportClause
      elements.forEach((element, index) => {
        const next = elements[index + 1]
        const before = elements[index - 1]
        const span = elements.length === 1 ? whole(statement) : next !== undefined ? { start: element.getStart(tree), end: next.getStart(tree) } : { start: (before as ts.ExportSpecifier).end, end: element.end }
        const local = (element.propertyName ?? element.name).text
        const unit = add(statement, span, { exports: [element.name.text], mentions: statement.moduleSpecifier === undefined ? new Set([local]) : new Set() })
        if (goes.has(element.name.text)) {
          unit.removed = true
          dropped.add(element.name.text)
          if (statement.moduleSpecifier === undefined) dropped.add(local)
        }
      })
    } else {
      add(statement, whole(statement), { mentions: mentionsOf(t, statement) })
    }
  }
  if (units.every((unit) => !unit.removed)) return text
  // `loader.cache = ...`: an assignment to a property of a dropped name goes with it.
  for (const unit of units) {
    const { statement } = unit
    if (!t.isExpressionStatement(statement) || !t.isBinaryExpression(statement.expression) || statement.expression.operatorToken.kind !== t.SyntaxKind.EqualsToken) continue
    let target: ts.Expression = statement.expression.left
    while (t.isPropertyAccessExpression(target) || t.isElementAccessExpression(target)) target = target.expression
    if (t.isIdentifier(target) && dropped.has(target.text)) unit.removed = true
  }
  // Then what only the dropped code used: a declaration or an import whose every name nothing kept writes any more.
  const named = new Set<string>()
  for (const unit of units) if (unit.removed) for (const name of unit.mentions) named.add(name)
  for (const name of dropped) named.add(name)
  for (let changed = true; changed;) {
    changed = false
    for (const unit of units) {
      if (unit.removed || !unit.droppable || unit.declares.length === 0 || !unit.declares.some((name) => named.has(name))) continue
      if (unit.declares.some((name) => units.some((other) => other !== unit && !other.removed && other.mentions.has(name)))) continue
      unit.removed = true
      changed = true
      for (const name of unit.mentions) named.add(name)
    }
  }
  const spans = units.filter((unit) => unit.removed && (!t.isImportDeclaration(unit.statement) || units.filter((other) => other.statement === unit.statement).every((other) => other.removed))).map((unit) => unit.span)
  return blanked(text, spans)
}

/** The module `file` as the page has it: with `text` set when `names` take something out of it. */
export function moduleWithout (file: string, names: readonly string[]): ModuleText {
  const text = readFileSync(file, 'utf8')
  const kept = withoutExports(text, file, names)
  return kept === text ? { file } : { file, text: kept }
}
