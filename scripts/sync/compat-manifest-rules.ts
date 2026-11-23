// Three rules of a manifest that the browser applies beyond the https rule of an address (`httpsUrlRejection`, read in
// compat-sources.ts, with `httpsUrl`, the reader that puts an integration's address through it, checked here): a search `url` holds its placeholder once, a data source's `endpoint` is an origin alone when it
// gathers `ipfs` or `bzz` records, and the manifest root's `support.issues` is one https address.
// Each rule is read from the syntax tree of the source the sync recorded: the statements of the function are compared with the
// ones the SDK reproduces, with the values the browser keeps in them (a placeholder, a list of record types or hosts) read
// out and written into the expected text, so a value that changes flows to the SDK and a statement that changes stops the sync.
import ts from 'typescript'
import { HTTPS_URL_SOURCE, INTEGRATION_TYPES_SOURCE, INTEGRATION_VALUES_SOURCE, MANIFEST_PARSER, regexPattern } from './compat-sources.ts'
import { constInitializer, fail, nameOf, normalized, parseSource, unwrap } from './ts-source.ts'

export interface EndpointOriginRule {
  /** The pattern an address must match to be the address of a server alone, as the source writes it. */
  pattern: string
  /** The record types whose sources are asked for blocks at paths of their own, so their declaration names a server alone. */
  records: string[]
  /** The hosts on this computer, which may name a port. */
  localHosts: string[]
}

export function functionStatements (source: ts.SourceFile, file: string, name: string): readonly ts.Statement[] {
  const declaration = source.statements.find((statement): statement is ts.FunctionDeclaration => ts.isFunctionDeclaration(statement) && statement.name?.text === name)
  return declaration?.body === undefined ? fail(file, `has no function \`${name}\``) : declaration.body.statements
}

/** Stops the sync unless the statements are exactly `wanted`, saying what the function was meant to be. */
export function sameStatements (file: string, what: string, source: ts.SourceFile, statements: readonly ts.Statement[], wanted: readonly string[]): void {
  const written = statements.map((statement) => normalized(statement, source))
  if (written.length !== wanted.length || written.some((statement, index) => statement !== wanted[index])) {
    fail(file, `${what} is no longer ${wanted.map((statement) => `\`${statement}\``).join(', ')}`)
  }
}

/** The members of an `a && b && c` (or `||`) chain, parentheses stripped. */
export function operands (node: ts.Expression, join: ts.SyntaxKind): ts.Expression[] {
  const value = unwrap(node)
  return ts.isBinaryExpression(value) && value.operatorToken.kind === join ? [...operands(value.left, join), ...operands(value.right, join)] : [value]
}

/** The string literal `name <comparison> 'literal'` compares `name` with, or undefined when the expression is another shape. */
function comparedTo (node: ts.Expression, name: string, comparison: ts.SyntaxKind): string | undefined {
  const value = unwrap(node)
  if (!ts.isBinaryExpression(value) || value.operatorToken.kind !== comparison) return undefined
  const [left, right] = [unwrap(value.left), unwrap(value.right)]
  return ts.isIdentifier(left) && left.text === name && ts.isStringLiteral(right) ? right.text : undefined
}

export function readersOf (source: ts.SourceFile): ts.ObjectLiteralExpression {
  const initializer = constInitializer(source, 'TYPE_READERS')
  const table = initializer === undefined ? undefined : unwrap(initializer)
  if (table === undefined || !ts.isObjectLiteralExpression(table)) return fail(INTEGRATION_TYPES_SOURCE, 'has no `const TYPE_READERS` that is an object literal')
  return table
}

export function readerOf (table: ts.ObjectLiteralExpression, type: string): ts.Expression {
  const property = table.properties.find((candidate) => ts.isPropertyAssignment(candidate) && nameOf(candidate.name) === type)
  return property !== undefined && ts.isPropertyAssignment(property) ? property.initializer : fail(INTEGRATION_TYPES_SOURCE, `TYPE_READERS has no reader of "${type}"`)
}

/** The statements of `httpsUrl`: an integration's address is required where the reader says so, text, and one `httpsUrlRejection` accepts. */
const HTTPS_URL_READER = [
  'const value = present(raw, key)',
  'if (value === undefined) return required ? reject(`${path}.${key} is required`) : undefined',
  'if (typeof value !== \'string\') reject(`${path}.${key} must be a string, got ${describeValue(value)}`)',
  'const problem = httpsUrlRejection(value)',
  'if (problem !== null) reject(`${path}.${key} ${problem}: ${describeValue(value)}`)',
  'return value'
] as const

/** Stops the sync unless `httpsUrl`, which the `url`, `suggest` and `endpoint` of an integration are read with, is the statements the SDK reproduces and asks `httpsUrlRejection`. */
export function checkHttpsUrlReader (text: string): void {
  const source = parseSource(text, INTEGRATION_VALUES_SOURCE)
  sameStatements(INTEGRATION_VALUES_SOURCE, 'httpsUrl', source, functionStatements(source, INTEGRATION_VALUES_SOURCE, 'httpsUrl'), HTTPS_URL_READER)
  const fromSupport = source.statements.filter(ts.isImportDeclaration).some((statement) => {
    const bindings = statement.importClause?.namedBindings
    return ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === './support.js' && bindings !== undefined && ts.isNamedImports(bindings) && bindings.elements.some((element) => element.name.text === 'httpsUrlRejection' && element.propertyName === undefined)
  })
  if (!fromSupport) fail(INTEGRATION_VALUES_SOURCE, 'no longer imports `httpsUrlRejection` from `./support.js`')
}

const SEARCH_READER = "(raw, path) => compact({ url: searchUrl(raw, path), suggest: httpsUrl(raw, path, 'suggest') })"

/** The placeholder a search `url` must carry exactly once, after checking `searchUrl` and that the `search` reader asks it of `url` and only holds `suggest` to the https rule. */
export function readSearchUrlRule (text: string): { placeholder: string } {
  const source = parseSource(text, INTEGRATION_TYPES_SOURCE)
  const reader = readerOf(readersOf(source), 'search')
  if (normalized(reader, source) !== SEARCH_READER) return fail(INTEGRATION_TYPES_SOURCE, `the reader of "search" is no longer \`${SEARCH_READER}\``)
  const statements = functionStatements(source, INTEGRATION_TYPES_SOURCE, 'searchUrl')
  const check = statements[1]
  const condition = check !== undefined && ts.isIfStatement(check) ? unwrap(check.expression) : undefined
  const count = condition !== undefined && ts.isBinaryExpression(condition) ? unwrap(condition.left) : undefined
  const split = count !== undefined && ts.isPropertyAccessExpression(count) ? unwrap(count.expression) : undefined
  const [argument] = split !== undefined && ts.isCallExpression(split) ? split.arguments : []
  if (argument === undefined || !ts.isStringLiteral(argument) || argument.text === '') return fail(INTEGRATION_TYPES_SOURCE, `searchUrl no longer counts a placeholder with \`url.split('...')\` (${normalized(check ?? source, source)})`)
  const placeholder = argument.text
  sameStatements(INTEGRATION_TYPES_SOURCE, 'searchUrl', source, statements, [
    "const url = httpsUrl(raw, path, 'url', true) as string",
    `if (url.split('${placeholder}').length !== 2) reject(\`\${path}.url must carry the query exactly once, as ${placeholder}: \${describeValue(url)}\`)`,
    'return url'
  ])
  return { placeholder }
}

const LOCAL_PORT = "port !== ''"

function localHostsOf (source: ts.SourceFile): string[] {
  const statements = functionStatements(source, INTEGRATION_TYPES_SOURCE, 'nonDefaultPortOffComputer')
  const [declaration, giveBack, ...rest] = statements
  const members = giveBack !== undefined && ts.isReturnStatement(giveBack) && giveBack.expression !== undefined ? operands(giveBack.expression, ts.SyntaxKind.AmpersandAmpersandToken) : []
  const [first, ...hosts] = members
  const names = hosts.map((host) => comparedTo(host, 'hostname', ts.SyntaxKind.ExclamationEqualsEqualsToken))
  const wanted = 'const { port, hostname } = new URL(endpoint)'
  if (declaration === undefined || normalized(declaration, source) !== wanted || rest.length > 0 || first === undefined || normalized(first, source) !== LOCAL_PORT || names.length === 0 || names.some((host) => host === undefined)) {
    return fail(INTEGRATION_TYPES_SOURCE, `nonDefaultPortOffComputer is no longer \`${wanted}\` and \`return ${LOCAL_PORT} && hostname !== '<host>' && ...\``)
  }
  return names as string[]
}

/** The statements of the `data-gathering` reader after its list of records: the endpoint is read, held to the origin rule and given back. */
function endpointStatements (records: readonly string[]): string[] {
  const asked = records.map((record) => `record === '${record}'`).join(' || ')
  return [
    "const endpoint = httpsUrl(raw, path, 'endpoint')",
    `if (endpoint !== undefined && records?.some((record) => ${asked}) && (!ORIGIN_ONLY.test(endpoint) || nonDefaultPortOffComputer(endpoint))) reject(\`\${path}.endpoint must be the address of a server alone on the default port, such as https://host, got \${describeValue(endpoint)}\`)`,
    'return compact({ records, endpoint })'
  ]
}

function endpointRecordsOf (check: ts.Statement | undefined): string[] {
  const asked = check !== undefined && ts.isIfStatement(check) ? operands(check.expression, ts.SyntaxKind.AmpersandAmpersandToken)[1] : undefined
  const callback = asked !== undefined && ts.isCallExpression(asked) ? asked.arguments[0] : undefined
  const body = callback !== undefined && ts.isArrowFunction(callback) && !ts.isBlock(callback.body) ? callback.body : undefined
  const records = body === undefined ? [] : operands(body, ts.SyntaxKind.BarBarToken).map((record) => comparedTo(record, 'record', ts.SyntaxKind.EqualsEqualsEqualsToken))
  if (records.length === 0 || records.some((record) => record === undefined)) return fail(INTEGRATION_TYPES_SOURCE, 'the reader of "data-gathering" no longer asks `records?.some((record) => record === \'...\' || ...)` before holding an endpoint to the origin rule')
  return records as string[]
}

/** What an endpoint of a data source must be when it gathers the records the browser asks blocks of at paths of their own, after checking the reader of `data-gathering`. */
export function readEndpointOriginRule (text: string): EndpointOriginRule {
  const source = parseSource(text, INTEGRATION_TYPES_SOURCE)
  const reader = unwrap(readerOf(readersOf(source), 'data-gathering'))
  const block = ts.isArrowFunction(reader) && ts.isBlock(reader.body) ? reader.body : undefined
  const [list, ...after] = block?.statements ?? []
  if (block === undefined || list === undefined || !normalized(list, source).startsWith("const records = stringList(raw, path, 'records',")) {
    return fail(INTEGRATION_TYPES_SOURCE, 'the reader of "data-gathering" is no longer a block that starts with `const records = stringList(raw, path, \'records\', ...)`')
  }
  const records = endpointRecordsOf(after[1])
  sameStatements(INTEGRATION_TYPES_SOURCE, 'the reader of "data-gathering", after its list of records,', source, after, endpointStatements(records))
  return { pattern: regexPattern(text, INTEGRATION_TYPES_SOURCE, 'ORIGIN_ONLY'), records, localHosts: localHostsOf(source) }
}

/** The statements of `readSupport`: the root's `support` is absent, or an object whose `issues` is a string that `httpsUrlRejection` accepts. */
const SUPPORT_STATEMENTS = [
  "const raw = ownProperty(value, 'support', isAny)",
  'if (raw === undefined) return undefined',
  'if (!isRecord(raw)) reject(`support must be an object, got ${describeValue(raw)}`)',
  "const issues = ownProperty(raw, 'issues', isAny)",
  "if (issues === undefined) reject('support.issues is required when support is present')",
  'if (typeof issues !== \'string\') reject(`support.issues must be a string, got ${describeValue(issues)}`)',
  'const problem = httpsUrlRejection(issues)',
  'if (problem !== null) reject(`support.issues ${problem}: ${describeValue(issues)}`)',
  'return { issues }'
] as const

function callsOf (node: ts.Node, name: string): ts.CallExpression[] {
  const found: ts.CallExpression[] = []
  const visit = (child: ts.Node): void => {
    if (ts.isCallExpression(child) && ts.isIdentifier(child.expression) && child.expression.text === name) found.push(child)
    ts.forEachChild(child, visit)
  }
  visit(node)
  return found
}

/** Whether the browser holds `support.issues` to the https rule at the root of a manifest: `readSupport` is the statements the SDK reproduces and the manifest parser calls it once, on the root. */
export function readSupportIssuesRule (supportText: string, manifestText: string): true {
  const support = parseSource(supportText, HTTPS_URL_SOURCE)
  sameStatements(HTTPS_URL_SOURCE, 'readSupport', support, functionStatements(support, HTTPS_URL_SOURCE, 'readSupport'), SUPPORT_STATEMENTS)
  const manifest = parseSource(manifestText, MANIFEST_PARSER)
  const calls = callsOf(manifest, 'readSupport')
  const [call, ...others] = calls
  let statement: ts.Node | undefined = call
  while (statement !== undefined && !ts.isVariableStatement(statement)) statement = statement.parent
  if (call === undefined || others.length > 0 || statement === undefined || normalized(statement, manifest) !== 'const support = readSupport(value)') {
    return fail(MANIFEST_PARSER, `no longer calls readSupport exactly once, as \`const support = readSupport(value)\` (${String(calls.length)} calls)`)
  }
  return true
}
