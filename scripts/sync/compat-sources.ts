// The facts of Orivon's source that are code, not data: which hostings a
// build runs for each integration type (`RUNNABLE` in install-plan.ts), how
// a declaration that names none is hosted (`effectiveHosting` in the manifest
// loader) and the names and schemes no integration may claim (reserved-names.ts).
// Each is read from the syntax tree and compared with the exact shape it has
// today; anything else stops the sync.
import ts from 'typescript'
import { constInitializer, fail, nameOf, normalized, parseSource, stringList, unwrap } from './ts-source.ts'

export const INSTALL_PLAN = 'src/main/integrations/install-plan.ts'
export const MANIFEST_LOADER = 'src/loader/manifest/integrations.ts'
export const RESERVED_NAMES = 'src/protocols/reserved-names.ts'

/** Recorded for a type that is hosted as a page when the declaration has an entry or a module, and as plain data when it has neither. */
export const DATA_WHEN_NO_CODE = 'data-when-no-entry-or-module'

const EXTENSION_GUARD = "if (declaration.type === 'extension') return undefined"
const EXPLICIT_HOSTING = 'if (declaration.hosting !== undefined) return declaration.hosting'
const NO_CODE_TEST = 'declaration.entry === undefined && declaration.module === undefined'
const SUFFIX_SPREAD = "...HOME_NETWORK_SUFFIXES.filter((suffix) => !suffix.includes('.'))"

/** The hostings a build runs, by integration type, in the order the source lists them. */
export function readRunnable (text: string): Record<string, string[]> {
  const source = parseSource(text, INSTALL_PLAN)
  const initializer = constInitializer(source, 'RUNNABLE')
  if (initializer === undefined) return fail(INSTALL_PLAN, 'has no `const RUNNABLE`')
  const table = unwrap(initializer)
  if (!ts.isObjectLiteralExpression(table)) return fail(INSTALL_PLAN, `RUNNABLE is not an object literal (${normalized(table, source)})`)
  const runnable: Record<string, string[]> = {}
  for (const property of table.properties) {
    const type = ts.isPropertyAssignment(property) ? nameOf(property.name) : undefined
    if (!ts.isPropertyAssignment(property) || type === undefined) return fail(INSTALL_PLAN, `RUNNABLE has a member that is not \`type: [hostings]\` (${normalized(property, source)})`)
    runnable[type] = stringList(property.initializer, INSTALL_PLAN, `RUNNABLE.${type}`)
  }
  return runnable
}

export interface HostingRule {
  /** The hosting each named type gets when the declaration says none; a data gatherer's is `DATA_WHEN_NO_CODE`. */
  byType: Record<string, string>
  /** What every other type gets. */
  fallback: string
}

function literalReturn (clause: ts.CaseClause | ts.DefaultClause, source: ts.SourceFile, label: string): { value: string } | { conditional: ts.ConditionalExpression } {
  const [statement, ...rest] = clause.statements
  if (statement === undefined || rest.length > 0 || !ts.isReturnStatement(statement) || statement.expression === undefined) {
    return fail(MANIFEST_LOADER, `effectiveHosting: ${label} is not a single \`return\` (${normalized(clause, source)})`)
  }
  const returned = statement.expression
  if (ts.isStringLiteral(returned)) return { value: returned.text }
  if (ts.isConditionalExpression(returned)) return { conditional: returned }
  return fail(MANIFEST_LOADER, `effectiveHosting: ${label} does not return a string literal (${normalized(returned, source)})`)
}

function noCodeBranch (conditional: ts.ConditionalExpression, source: ts.SourceFile): void {
  const isData = ts.isStringLiteral(conditional.whenTrue) && conditional.whenTrue.text === 'data'
  const isPage = ts.isStringLiteral(conditional.whenFalse) && conditional.whenFalse.text === 'page'
  if (normalized(conditional.condition, source) !== NO_CODE_TEST || !isData || !isPage) {
    fail(MANIFEST_LOADER, `effectiveHosting: the data-gathering case is no longer "'data' with no entry and no module, else 'page'" (${normalized(conditional, source)})`)
  }
}

/** How `effectiveHosting` hosts a declaration that names no hosting: the cases of its switch and its default. */
export function readHostingRule (text: string): HostingRule {
  const source = parseSource(text, MANIFEST_LOADER)
  const declaration = source.statements.find((statement): statement is ts.FunctionDeclaration => ts.isFunctionDeclaration(statement) && statement.name?.text === 'effectiveHosting')
  if (declaration?.body === undefined) return fail(MANIFEST_LOADER, 'has no function `effectiveHosting`')
  const [guard, explicit, choice, ...rest] = declaration.body.statements
  const expected = [[guard, EXTENSION_GUARD], [explicit, EXPLICIT_HOSTING]] as const
  for (const [statement, wanted] of expected) {
    if (statement === undefined || normalized(statement, source) !== wanted) return fail(MANIFEST_LOADER, `effectiveHosting no longer starts with \`${wanted}\``)
  }
  if (choice === undefined || rest.length > 0 || !ts.isSwitchStatement(choice) || normalized(choice.expression, source) !== 'declaration.type') {
    return fail(MANIFEST_LOADER, 'effectiveHosting is no longer those two statements and a `switch (declaration.type)`')
  }
  const byType: Record<string, string> = {}
  let fallback: string | undefined
  let pending: string[] = []
  for (const clause of choice.caseBlock.clauses) {
    if (ts.isCaseClause(clause)) {
      if (!ts.isStringLiteral(clause.expression)) return fail(MANIFEST_LOADER, `effectiveHosting has a case that is not a string literal (${normalized(clause.expression, source)})`)
      pending.push(clause.expression.text)
      if (clause.statements.length === 0) continue
    } else if (pending.length > 0 || fallback !== undefined) {
      return fail(MANIFEST_LOADER, 'effectiveHosting: `default` shares a branch with a case, or comes twice')
    }
    const returned = literalReturn(clause, source, ts.isCaseClause(clause) ? `the case "${pending.join('", "')}"` : 'the default')
    if ('conditional' in returned) {
      if (pending.length !== 1 || pending[0] !== 'data-gathering') return fail(MANIFEST_LOADER, `effectiveHosting: only the data-gathering case may choose by a condition, not "${pending.join('", "')}"`)
      noCodeBranch(returned.conditional, source)
    }
    const hosting = 'value' in returned ? returned.value : DATA_WHEN_NO_CODE
    if (ts.isDefaultClause(clause)) fallback = hosting
    for (const type of pending) byType[type] = hosting
    pending = []
  }
  if (pending.length > 0) return fail(MANIFEST_LOADER, 'effectiveHosting ends with a case that has no body')
  if (fallback === undefined) return fail(MANIFEST_LOADER, 'effectiveHosting has no `default`')
  return { byType, fallback }
}

export interface ReservedNames {
  /** The top-level domains no resolver may claim, without the leading dot, sorted. */
  topLevelDomains: string[]
  /** The address schemes the browser means something by, sorted. */
  schemes: string[]
  /** A scheme starting with one of these is Orivon's or Chromium's own. */
  schemePrefixes: string[]
}

function newSetItems (source: ts.SourceFile, name: string, suffixes: readonly string[] | undefined): string[] {
  const initializer = constInitializer(source, name)
  if (initializer === undefined) return fail(RESERVED_NAMES, `has no \`const ${name}\``)
  const created = unwrap(initializer)
  const items = ts.isNewExpression(created) && ts.isIdentifier(created.expression) && created.expression.text === 'Set' ? created.arguments : undefined
  const [list, ...rest] = items ?? []
  if (list === undefined || rest.length > 0 || !ts.isArrayLiteralExpression(list)) return fail(RESERVED_NAMES, `${name} is no longer \`new Set([...])\` of an array literal (${normalized(created, source)})`)
  return list.elements.flatMap((element) => {
    if (ts.isStringLiteral(element)) return [element.text]
    if (suffixes !== undefined && ts.isSpreadElement(element) && normalized(element, source) === SUFFIX_SPREAD) return suffixes.filter((suffix) => !suffix.includes('.'))
    return fail(RESERVED_NAMES, `${name} has a member that is neither a string literal${suffixes === undefined ? '' : ` nor \`${SUFFIX_SPREAD}\``} (${normalized(element, source)})`)
  })
}

/** The reserved top-level domains, address schemes and scheme prefixes, each as the source's own literal lists them. */
export function readReservedNames (text: string): ReservedNames {
  const source = parseSource(text, RESERVED_NAMES)
  const home = constInitializer(source, 'HOME_NETWORK_SUFFIXES')
  if (home === undefined) return fail(RESERVED_NAMES, 'has no `const HOME_NETWORK_SUFFIXES`')
  const prefixes = constInitializer(source, 'RESERVED_SCHEME_PREFIXES')
  if (prefixes === undefined) return fail(RESERVED_NAMES, 'has no `const RESERVED_SCHEME_PREFIXES`')
  const unique = (items: readonly string[]): string[] => [...new Set(items)].sort()
  return {
    topLevelDomains: unique(newSetItems(source, 'RESERVED_TOP_LEVEL_DOMAINS', stringList(home, RESERVED_NAMES, 'HOME_NETWORK_SUFFIXES'))),
    schemes: unique(newSetItems(source, 'RESERVED_SCHEMES', undefined)),
    schemePrefixes: unique(stringList(prefixes, RESERVED_NAMES, 'RESERVED_SCHEME_PREFIXES'))
  }
}
