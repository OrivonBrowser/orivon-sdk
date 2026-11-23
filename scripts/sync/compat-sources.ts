// The facts of Orivon's source that are code, not data: which hostings a
// build runs for each integration type (`RUNNABLE` in install-plan.ts), how
// a declaration that names none is hosted (`effectiveHosting` in the manifest
// loader), the names and schemes no integration may claim (reserved-names.ts),
// the two-letter labels ISO 3166-1 holds (iso-3166-codes.ts) and the most bytes
// a manifest may have (`MAX_MANIFEST_BYTES` in manifest.ts), what each type may reach
// (reach-tables.ts), the grammar of a namespace the install plan routes (protocol.ts)
// the rule that puts a resolver below the engine (reserved.ts), the rule an https: address of a manifest passes (support.ts)
// and, in compat-manifest-rules.ts, the rules of a search url, a data source's endpoint and the root's `support` (integration-types.ts, support.ts)
// with the reader of an integration's https address (integration-values.ts).
// Each is read from the syntax tree and compared with the exact shape it has
// today; anything else stops the sync.
import ts from 'typescript'
import { constInitializer, fail, literalOf, nameOf, normalized, parseSource, stringList, unwrap } from './ts-source.ts'

export const INSTALL_PLAN = 'src/main/integrations/install-plan.ts'
export const MANIFEST_LOADER = 'src/loader/manifest/integrations.ts'
export const RESERVED_NAMES = 'src/protocols/reserved-names.ts'
export const MANIFEST_PARSER = 'src/loader/manifest/manifest.ts'
export const ISO_CODES = 'src/protocols/iso-3166-codes.ts'
export const REACH_TABLES = 'src/main/integrations/reach-tables.ts'
export const PROTOCOL_SOURCE = 'src/protocols/protocol.ts'
export const ENGINE_RULE_SOURCE = 'src/integrations/reserved.ts'
export const HTTPS_URL_SOURCE = 'src/loader/manifest/support.ts'
export const INTEGRATION_TYPES_SOURCE = 'src/loader/manifest/integration-types.ts'
export const INTEGRATION_VALUES_SOURCE = 'src/loader/manifest/integration-values.ts'
/** Where `MAX_BUNDLE_ENTRIES`, the one name `MAX_MANIFEST_BYTES` takes from another file, is read: the browser's own file, as this repository holds it. */
export const SYNCED_CANONICAL_PATH = 'packages/sdk/src/synced/canonical-path.ts'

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

/** The members of `RESERVED_SCHEME_PREFIXES`: string literals, or the name of a top-level `const` of the file that holds one (`ORVINT_SCHEME`). */
function schemePrefixes (source: ts.SourceFile, prefixes: ts.Expression): string[] {
  const list = unwrap(prefixes)
  if (!ts.isArrayLiteralExpression(list)) return stringList(prefixes, RESERVED_NAMES, 'RESERVED_SCHEME_PREFIXES')
  return list.elements.map((element, index) => {
    const value = unwrap(element)
    const named = ts.isIdentifier(value) ? constInitializer(source, value.text) : undefined
    const text = literalOf(named ?? element, RESERVED_NAMES, `RESERVED_SCHEME_PREFIXES[${String(index)}]`)
    return typeof text === 'string' ? text : fail(RESERVED_NAMES, `RESERVED_SCHEME_PREFIXES[${String(index)}] is not a string literal (${normalized(element, source)})`)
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
    schemePrefixes: unique(schemePrefixes(source, prefixes))
  }
}

type Operator = ts.SyntaxKind.PlusToken | ts.SyntaxKind.MinusToken | ts.SyntaxKind.AsteriskToken

const ARITHMETIC: ReadonlyMap<Operator, (left: number, right: number) => number> = new Map<Operator, (left: number, right: number) => number>([
  [ts.SyntaxKind.PlusToken, (left, right) => left + right],
  [ts.SyntaxKind.MinusToken, (left, right) => left - right],
  [ts.SyntaxKind.AsteriskToken, (left, right) => left * right]
])

/** The number an expression of number literals, `+`, `-`, `*`, parentheses and names of other constants works out to; any other shape stops the sync. */
function evaluate (node: ts.Expression, source: ts.SourceFile, names: (name: string) => number, what: string, depth = 0): number {
  const here = (): never => fail(MANIFEST_PARSER, `${what} is not arithmetic on number literals and constants (${normalized(node, source)})`)
  if (depth > 16) return here()
  const value = unwrap(node)
  if (ts.isNumericLiteral(value)) return Number(value.text.replace(/_/g, ''))
  if (ts.isIdentifier(value)) return names(value.text)
  if (ts.isBinaryExpression(value)) {
    const operation = ARITHMETIC.get(value.operatorToken.kind as Operator)
    if (operation === undefined) return here()
    return operation(evaluate(value.left, source, names, what, depth + 1), evaluate(value.right, source, names, what, depth + 1))
  }
  return here()
}

/** `MAX_MANIFEST_BYTES` as manifest.ts works it out, with `MAX_BUNDLE_ENTRIES` (which it imports) given by the caller. */
export function readManifestBytes (text: string, maxBundleEntries: number): number {
  const source = parseSource(text, MANIFEST_PARSER)
  const resolving = new Set<string>()
  const constant = (name: string): number => {
    if (name === 'MAX_BUNDLE_ENTRIES') return maxBundleEntries
    const initializer = constInitializer(source, name)
    if (initializer === undefined) return fail(MANIFEST_PARSER, `MAX_MANIFEST_BYTES needs \`${name}\`, which is neither a \`const\` of the file nor MAX_BUNDLE_ENTRIES`)
    if (resolving.has(name)) return fail(MANIFEST_PARSER, `${name} is defined in terms of itself`)
    resolving.add(name)
    const value = evaluate(initializer, source, constant, name)
    resolving.delete(name)
    return value
  }
  const value = constant('MAX_MANIFEST_BYTES')
  return Number.isSafeInteger(value) && value > 0 ? value : fail(MANIFEST_PARSER, `MAX_MANIFEST_BYTES is ${String(value)}, which is no byte count`)
}

/** `MAX_BUNDLE_ENTRIES` as the synced canonical-path.ts declares it, a number literal. */
export function readBundleEntries (text: string): number {
  const initializer = constInitializer(parseSource(text, SYNCED_CANONICAL_PATH), 'MAX_BUNDLE_ENTRIES')
  if (initializer === undefined) return fail(SYNCED_CANONICAL_PATH, 'has no `const MAX_BUNDLE_ENTRIES`')
  const value = literalOf(initializer, SYNCED_CANONICAL_PATH, 'MAX_BUNDLE_ENTRIES')
  return typeof value === 'number' ? value : fail(SYNCED_CANONICAL_PATH, 'MAX_BUNDLE_ENTRIES is not a number literal')
}

const WORDS_HELPER = '(text: string): readonly string[] => text.trim().split(/\\s+/)'
const TWO_LETTERS = /^[a-z]{2}$/

/** `items` each put through an arrow that wraps its one parameter in a template, the one mapping the source uses. */
function mappedLabels (items: readonly string[], mapper: ts.Expression, source: ts.SourceFile): string[] {
  const arrow = unwrap(mapper)
  const body = ts.isArrowFunction(arrow) ? unwrap(arrow.body as ts.Expression) : undefined
  const [parameter, ...more] = ts.isArrowFunction(arrow) ? arrow.parameters : []
  const [span, ...spans] = body !== undefined && ts.isTemplateExpression(body) ? body.templateSpans : []
  const bound = parameter !== undefined && more.length === 0 && ts.isIdentifier(parameter.name) ? parameter.name.text : undefined
  if (body === undefined || !ts.isTemplateExpression(body) || span === undefined || spans.length > 0 || bound === undefined || !ts.isIdentifier(span.expression) || span.expression.text !== bound) {
    return fail(ISO_CODES, `a list is mapped by something other than an arrow that puts a template around its one parameter (${normalized(mapper, source)})`)
  }
  return items.map((item) => `${body.head.text}${item}${span.literal.text}`)
}

/** The labels an expression stands for, in the shapes `iso-3166-codes.ts` builds its lists from: `words(\`..\`)`, array literals with spreads, `.concat(list)` and `.map(...)`. */
function labelsOf (node: ts.Expression, source: ts.SourceFile, resolving: ReadonlySet<string>): string[] {
  const value = unwrap(node)
  const stop = (): never => fail(ISO_CODES, `a list is built in a shape this reader does not know (${normalized(value, source)})`)
  if (ts.isIdentifier(value)) {
    const initializer = constInitializer(source, value.text)
    if (initializer === undefined) return fail(ISO_CODES, `has no \`const ${value.text}\``)
    if (resolving.has(value.text)) return fail(ISO_CODES, `${value.text} is defined in terms of itself`)
    return labelsOf(initializer, source, new Set([...resolving, value.text]))
  }
  if (ts.isArrayLiteralExpression(value)) {
    return value.elements.flatMap((element) => {
      if (ts.isStringLiteral(element)) return [element.text]
      if (!ts.isSpreadElement(element)) return stop()
      const spread = unwrap(element.expression)
      return ts.isStringLiteral(spread) ? [...spread.text] : labelsOf(spread, source, resolving)
    })
  }
  const [argument, ...others] = ts.isCallExpression(value) ? value.arguments : []
  if (!ts.isCallExpression(value) || argument === undefined || others.length > 0) return stop()
  const callee = value.expression
  if (ts.isIdentifier(callee) && callee.text === 'words') {
    const helper = constInitializer(source, 'words')
    if (helper === undefined || normalized(helper, source) !== WORDS_HELPER) return fail(ISO_CODES, `\`words\` is no longer \`${WORDS_HELPER}\``)
    const text = unwrap(argument)
    return ts.isStringLiteral(text) || ts.isNoSubstitutionTemplateLiteral(text) ? text.text.trim().split(/\s+/) : stop()
  }
  if (!ts.isPropertyAccessExpression(callee) || (callee.name.text !== 'concat' && callee.name.text !== 'map')) return stop()
  const items = labelsOf(callee.expression, source, resolving)
  return callee.name.text === 'concat' ? [...items, ...labelsOf(argument, source, resolving)] : mappedLabels(items, argument, source)
}

/**
 * The two-letter labels ISO 3166-1 holds, as `ISO_3166_CODES` lists them (a country's own, assigned or not), sorted. The set is read as the
 * source builds it, from its lists; a member that is no two-letter lower-case label, or a list built another way, stops the sync.
 */
export function readTwoLetterLabels (text: string): string[] {
  const source = parseSource(text, ISO_CODES)
  const initializer = constInitializer(source, 'ISO_3166_CODES')
  if (initializer === undefined) return fail(ISO_CODES, 'has no `const ISO_3166_CODES`')
  const created = unwrap(initializer)
  const [list, ...rest] = ts.isNewExpression(created) && ts.isIdentifier(created.expression) && created.expression.text === 'Set' ? created.arguments ?? [] : []
  if (list === undefined || rest.length > 0 || !ts.isArrayLiteralExpression(list)) return fail(ISO_CODES, `ISO_3166_CODES is no longer \`new Set([...])\` of an array literal (${normalized(created, source)})`)
  const labels = labelsOf(list, source, new Set(['ISO_3166_CODES']))
  const odd = labels.find((label) => !TWO_LETTERS.test(label))
  if (odd !== undefined) return fail(ISO_CODES, `ISO_3166_CODES holds ${JSON.stringify(odd)}, which is no two-letter lower-case label`)
  if (labels.length === 0) return fail(ISO_CODES, 'ISO_3166_CODES holds no label')
  return [...new Set(labels)].sort()
}

/** What a type can reach in the browser's own table: `logic` no network of its own, `egress` the network, `open` data or pages that act as a site does. */
export const REACH_CLASSES = ['logic', 'egress', 'open'] as const

/** `REACH_CLASS_BY_TYPE` as reach-tables.ts writes it: each integration type with one of the three classes. */
export function readReachClasses (text: string): Record<string, string> {
  const source = parseSource(text, REACH_TABLES)
  const initializer = constInitializer(source, 'REACH_CLASS_BY_TYPE')
  if (initializer === undefined) return fail(REACH_TABLES, 'has no `const REACH_CLASS_BY_TYPE`')
  const table = unwrap(initializer)
  if (!ts.isObjectLiteralExpression(table)) return fail(REACH_TABLES, `REACH_CLASS_BY_TYPE is not an object literal (${normalized(table, source)})`)
  const classes: Record<string, string> = {}
  for (const property of table.properties) {
    const type = ts.isPropertyAssignment(property) ? nameOf(property.name) : undefined
    const value = ts.isPropertyAssignment(property) ? literalOf(property.initializer, REACH_TABLES, `REACH_CLASS_BY_TYPE.${type ?? '?'}`) : undefined
    if (type === undefined || typeof value !== 'string') return fail(REACH_TABLES, `REACH_CLASS_BY_TYPE has a member that is not \`type: 'class'\` (${normalized(property, source)})`)
    if (!(REACH_CLASSES as readonly string[]).includes(value)) return fail(REACH_TABLES, `REACH_CLASS_BY_TYPE.${type} is "${value}", which is none of ${REACH_CLASSES.join(', ')}`)
    classes[type] = value
  }
  return classes
}

/** The pattern of the regular expression literal `const <name>` in `file`, which must have no flags. */
export function regexPattern (text: string, file: string, name: string): string {
  const initializer = constInitializer(parseSource(text, file), name)
  if (initializer === undefined) return fail(file, `has no \`const ${name}\``)
  const literal = unwrap(initializer)
  const written = ts.isRegularExpressionLiteral(literal) ? /^\/(.*)\/([a-z]*)$/s.exec(literal.text) : null
  if (written === null || written[2] !== '') return fail(file, `${name} is not a regular expression literal with no flags (${literal.getText()})`)
  return written[1] as string
}

/** The pattern the label of a namespace (the text after its dot) must match for the install plan to route it: `TOP_LEVEL_DOMAIN`, anchored at both ends. */
export function readNamespaceLabelPattern (text: string): string {
  const pattern = regexPattern(text, PROTOCOL_SOURCE, 'TOP_LEVEL_DOMAIN')
  return pattern.startsWith('^') && pattern.endsWith('$') ? pattern : fail(PROTOCOL_SOURCE, `TOP_LEVEL_DOMAIN is not anchored at both ends (${pattern})`)
}

/** The characters the manifest reader refuses in a text a person reads: `UNSAFE_TEXT_CHARS`, as the pattern of a regular expression. */
export function readUnsafeTextPattern (text: string): string {
  return regexPattern(text, MANIFEST_PARSER, 'UNSAFE_TEXT_CHARS')
}

/** The statements of `isEngineFirstNamespace` the SDK reproduces: `*` is first, a text that is no namespace is not, and the rest is asked of the public suffix list. */
const ENGINE_FIRST_STATEMENTS = [
  'if (namespace === OTHER_NAMES_KEY) return true',
  "if (typeof namespace !== 'string' || !namespace.startsWith('.')) return false",
  'return parse(`x${namespace}`).isIcann === true'
] as const

/** The package `isEngineFirstNamespace` asks, after checking that the function is the three statements the SDK reproduces. */
export function readEngineFirstRule (text: string): { package: string } {
  const source = parseSource(text, ENGINE_RULE_SOURCE)
  const imports = source.statements.filter(ts.isImportDeclaration).filter((statement) => {
    const bindings = statement.importClause?.namedBindings
    return bindings !== undefined && ts.isNamedImports(bindings) && bindings.elements.some((element) => element.name.text === 'parse' && element.propertyName === undefined)
  })
  const [from, ...others] = imports
  if (from === undefined || others.length > 0 || !ts.isStringLiteral(from.moduleSpecifier)) return fail(ENGINE_RULE_SOURCE, 'no longer imports `parse` from exactly one package')
  const declaration = source.statements.find((statement): statement is ts.FunctionDeclaration => ts.isFunctionDeclaration(statement) && statement.name?.text === 'isEngineFirstNamespace')
  if (declaration?.body === undefined) return fail(ENGINE_RULE_SOURCE, 'has no function `isEngineFirstNamespace`')
  const written = declaration.body.statements.map((statement) => normalized(statement, source))
  if (written.length !== ENGINE_FIRST_STATEMENTS.length || written.some((statement, index) => statement !== ENGINE_FIRST_STATEMENTS[index])) {
    return fail(ENGINE_RULE_SOURCE, `isEngineFirstNamespace is no longer ${ENGINE_FIRST_STATEMENTS.map((statement) => `\`${statement}\``).join(', ')}`)
  }
  return { package: from.moduleSpecifier.text }
}

/** The statements of `httpsUrlRejection` the SDK reproduces: the refusals of an https: address, in the order the manifest reader makes them. */
const HTTPS_URL_STATEMENTS = [
  'if (issues.length === 0 || issues.length > MAX_ISSUES_LENGTH) return `must be 1 to ${MAX_ISSUES_LENGTH} characters`',
  "if (UNSAFE_TEXT_CHARS.test(issues) || /\\s/.test(issues)) return 'must not contain whitespace or an unsafe character (a control code, bidi override or zero-width character)'",
  'let url: URL',
  "try { url = new URL(issues) } catch { return 'is not an absolute URL' }",
  "if (url.protocol !== 'https:' || !issues.startsWith('https://')) return 'must be an https: URL written with \"https://\"'",
  "if (url.username !== '' || url.password !== '') return 'must not carry a user name or password'",
  'return null'
] as const

/**
 * The longest address `httpsUrlRejection` takes (`MAX_ISSUES_LENGTH`), after checking that the function is the statements the SDK reproduces and that
 * its characters are `UNSAFE_TEXT_CHARS` of the manifest reader, the pattern already recorded.
 */
export function readHttpsUrlRule (text: string): { maxLength: number } {
  const source = parseSource(text, HTTPS_URL_SOURCE)
  const declaration = source.statements.find((statement): statement is ts.FunctionDeclaration => ts.isFunctionDeclaration(statement) && statement.name?.text === 'httpsUrlRejection')
  if (declaration?.body === undefined) return fail(HTTPS_URL_SOURCE, 'has no function `httpsUrlRejection`')
  const written = declaration.body.statements.map((statement) => normalized(statement, source))
  if (written.length !== HTTPS_URL_STATEMENTS.length || written.some((statement, index) => statement !== HTTPS_URL_STATEMENTS[index])) {
    return fail(HTTPS_URL_SOURCE, `httpsUrlRejection is no longer ${HTTPS_URL_STATEMENTS.map((statement) => `\`${statement}\``).join(', ')}`)
  }
  const fromManifest = source.statements.filter(ts.isImportDeclaration).some((statement) => {
    const bindings = statement.importClause?.namedBindings
    return ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === './manifest.js' && bindings !== undefined && ts.isNamedImports(bindings) && bindings.elements.some((element) => element.name.text === 'UNSAFE_TEXT_CHARS' && element.propertyName === undefined)
  })
  if (!fromManifest) return fail(HTTPS_URL_SOURCE, 'no longer imports `UNSAFE_TEXT_CHARS` from `./manifest.js`')
  const initializer = constInitializer(source, 'MAX_ISSUES_LENGTH')
  if (initializer === undefined) return fail(HTTPS_URL_SOURCE, 'has no `const MAX_ISSUES_LENGTH`')
  const value = literalOf(initializer, HTTPS_URL_SOURCE, 'MAX_ISSUES_LENGTH')
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? { maxLength: value } : fail(HTTPS_URL_SOURCE, `MAX_ISSUES_LENGTH is ${JSON.stringify(value)}, which is no length`)
}
