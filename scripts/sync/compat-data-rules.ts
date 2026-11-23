// The rules of a manifest's data members that the data templates (catalogue, search, web3-score) depend on, beyond the https
// rule of an address (compat-manifest-rules.ts): the address a catalogue's `feed` and a score provider's `address` may be, the
// content address a feed must be, and the bucket a provider's verdict is filed in.
// Each rule is read from the syntax tree of the sources the sync recorded, as compat-manifest-rules.ts reads its three: the
// statements are compared with the ones the SDK reproduces, the values the browser keeps in them (patterns, a format, a folder, a
// list of subjects, the words of a refusal) are read out, and a statement that changes stops the sync.
import ts from 'typescript'
import { functionStatements, readerOf, readersOf, sameStatements } from './compat-manifest-rules.ts'
import { INTEGRATION_TYPES_SOURCE, INTEGRATION_VALUES_SOURCE, regexPattern } from './compat-sources.ts'
import { constInitializer, fail, literalOf, normalized, parseSource, stringList, unwrap } from './ts-source.ts'

export const PIN_SOURCE = 'src/broker/policy/pin.ts'
export const CATALOGUE_FEED_SOURCE = 'src/integrations/catalogue-feed.ts'
export const PROVIDER_CHECKS_SOURCE = 'src/main/integrations/provider-checks.ts'
export const RUN_REFUSALS_SOURCE = 'src/main/integrations/run-refusals.ts'
export const SCORE_CLIENT_SOURCE = 'src/main/browsing/score-provider-client.ts'
export const SCORE_PROVIDER_SOURCE = 'src/trust/score-provider.ts'

export interface AddressRule {
  /** The pattern of a CIDv1 in its base32 form, after `ipfs://` (`CID_PATTERN`). */
  cid: string
  /** The pattern of a CIDv0 (`CIDV0`). */
  cidV0: string
  /** The pattern of an ENS name (`ETH_NAME`), which an address of at most `maxEthName` characters may be. */
  ethName: string
  maxEthName: number
}

export interface FeedRule {
  /** The `format` a feed file carries. */
  format: string
  /** The most characters a feed file may have. */
  maxBytes: number
  /** The browser's words for a feed that is not at the content identifier of its file. */
  refusal: string
}

export interface ScoreFilesRule {
  /** The folder a provider's files are published in under the address the manifest names, tried after the address itself. */
  folder: string
  /** The subjects a provider's bucket files are asked for, one folder each. */
  subjects: string[]
  /** The lengths of a bucket's name a provider's description may give. */
  hexChars: number[]
  /** The hash a bucket is the start of, over the identifier's UTF-8 bytes, in lower-case hexadecimal. */
  algorithm: string
}

/** Whether `source` imports `name`, written as it is, from `specifier`. */
export function importsFrom (source: ts.SourceFile, specifier: string, name: string): boolean {
  return source.statements.filter(ts.isImportDeclaration).some((statement) => {
    const bindings = statement.importClause?.namedBindings
    return ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === specifier && bindings !== undefined && ts.isNamedImports(bindings) && bindings.elements.some((element) => element.name.text === name && element.propertyName === undefined)
  })
}

function numberOf (node: ts.Expression, file: string, what: string): number {
  const value = unwrap(node)
  if (ts.isNumericLiteral(value)) return Number(value.text)
  if (ts.isBinaryExpression(value) && value.operatorToken.kind === ts.SyntaxKind.AsteriskToken) return numberOf(value.left, file, what) * numberOf(value.right, file, what)
  return fail(file, `${what} is no number or product of numbers (${value.getText()})`)
}

export function constNumber (source: ts.SourceFile, file: string, name: string): number {
  const initializer = constInitializer(source, name)
  return initializer === undefined ? fail(file, `has no \`const ${name}\``) : numberOf(initializer, file, name)
}

export function constString (source: ts.SourceFile, file: string, name: string): string {
  const initializer = constInitializer(source, name)
  const value = initializer === undefined ? fail(file, `has no \`const ${name}\``) : literalOf(initializer, file, name)
  return typeof value === 'string' ? value : fail(file, `${name} is no string`)
}

/** Stops the sync unless the normalized text of the function holds every snippet, for a fact that sits inside a statement that is not worth pinning whole. */
function holdsSnippets (source: ts.SourceFile, file: string, name: string, snippets: readonly string[]): void {
  const text = functionStatements(source, file, name).map((statement) => normalized(statement, source)).join(' ')
  const missing = snippets.find((snippet) => !text.includes(snippet))
  if (missing !== undefined) fail(file, `${name} no longer holds \`${missing}\``)
}

const IPFS_ADDRESS = [
  "if (!value.startsWith('ipfs://')) return false",
  "const cid = value.slice('ipfs://'.length)",
  'return CID_PATTERN.test(cid) || CIDV0.test(cid)'
] as const

const ADDRESS = [
  'const value = present(raw, key)',
  'if (value === undefined) reject(`${path}.${key} is required`)',
  "if (typeof value !== 'string') reject(`${path}.${key} must be a string, got ${describeValue(value)}`)",
  'const named = value.length <= MAX_ETH_NAME && ETH_NAME.test(value)',
  'if (!named && !ipfsAddress(value) && httpsUrlRejection(value) !== null) { reject(`${path}.${key} must be an ipfs:// address, an ENS name or an https: URL, got ${describeValue(value)}`) }',
  'return value'
] as const

const CATALOGUE_READER = "(raw, path) => ({ feed: address(raw, path, 'feed') })"
const SCORE_ADDRESS = "address(raw, path, 'address')"

/** The initializer of the `address` member of the object a reader passes to `compact`, or undefined when the reader is another shape. */
function addressOfScoreReader (reader: ts.Expression, source: ts.SourceFile): string | undefined {
  const arrow = unwrap(reader)
  const body = ts.isArrowFunction(arrow) ? unwrap(arrow.body as ts.Expression) : undefined
  const [argument] = body !== undefined && ts.isCallExpression(body) && ts.isIdentifier(body.expression) && body.expression.text === 'compact' ? body.arguments : []
  const members: readonly ts.ObjectLiteralElementLike[] = argument !== undefined && ts.isObjectLiteralExpression(unwrap(argument)) ? (unwrap(argument) as ts.ObjectLiteralExpression).properties : []
  const member = members.find((property): property is ts.PropertyAssignment => ts.isPropertyAssignment(property) && ts.isIdentifier(property.name) && property.name.text === 'address')
  return member === undefined ? undefined : normalized(member.initializer, source)
}

/**
 * What an `address` the manifest reader takes may be (`address`), after checking the statements of it and of `ipfsAddress`, that the
 * `catalogue` reader asks it of `feed` and the `web3-score` reader of `address`, and that the CID pattern is the one of the pin file.
 */
export function readAddressRule (valuesText: string, typesText: string, pinText: string): AddressRule {
  const values = parseSource(valuesText, INTEGRATION_VALUES_SOURCE)
  sameStatements(INTEGRATION_VALUES_SOURCE, 'ipfsAddress', values, functionStatements(values, INTEGRATION_VALUES_SOURCE, 'ipfsAddress'), IPFS_ADDRESS)
  sameStatements(INTEGRATION_VALUES_SOURCE, 'address', values, functionStatements(values, INTEGRATION_VALUES_SOURCE, 'address'), ADDRESS)
  if (!importsFrom(values, '../../broker/policy/pin.js', 'CID_PATTERN')) fail(INTEGRATION_VALUES_SOURCE, 'no longer imports `CID_PATTERN` from `../../broker/policy/pin.js`')
  const types = parseSource(typesText, INTEGRATION_TYPES_SOURCE)
  if (!importsFrom(types, './integration-values.js', 'address')) fail(INTEGRATION_TYPES_SOURCE, 'no longer imports `address` from `./integration-values.js`')
  const readers = readersOf(types)
  const catalogue = normalized(readerOf(readers, 'catalogue'), types)
  if (catalogue !== CATALOGUE_READER) fail(INTEGRATION_TYPES_SOURCE, `the reader of "catalogue" is no longer \`${CATALOGUE_READER}\``)
  if (addressOfScoreReader(readerOf(readers, 'web3-score'), types) !== SCORE_ADDRESS) fail(INTEGRATION_TYPES_SOURCE, `the reader of "web3-score" no longer holds \`address: ${SCORE_ADDRESS}\` in what it gives \`compact\``)
  return {
    cid: regexPattern(pinText, PIN_SOURCE, 'CID_PATTERN'),
    cidV0: regexPattern(valuesText, INTEGRATION_VALUES_SOURCE, 'CIDV0'),
    ethName: regexPattern(valuesText, INTEGRATION_VALUES_SOURCE, 'ETH_NAME'),
    maxEthName: constNumber(values, INTEGRATION_VALUES_SOURCE, 'MAX_ETH_NAME')
  }
}

/** The statements of `contentAddress`: only `ipfs://` and a CID, either version, is a content address; every other form is one of the four reasons it is not. */
const CONTENT_ADDRESS = [
  "if (typeof address !== 'string') return { ok: false, why: 'invalid' }",
  String.raw`if (address.startsWith('ipfs://')) { const rest = address.slice('ipfs://'.length) if (CID_PATTERN.test(rest) || CIDV0.test(rest)) return { ok: true, cid: rest } return { ok: false, why: ETH_NAME.test(rest.replace(/\/$/, '')) ? 'name' : 'invalid' } }`,
  "if (address.startsWith('ipns://')) return { ok: false, why: 'ipns' }",
  "if (address.startsWith('https://') || address.startsWith('http://')) return { ok: false, why: 'web' }",
  "return { ok: false, why: ETH_NAME.test(address) ? 'name' : 'invalid' }"
] as const

const FEED_CHECK = 'if (!contentAddress(declaration.feed).ok) return refused(feedNotContentAddressed())'
const FEED_FORMAT_CHECKS = [
  "if (!isFields(value)) return { ok: false, reason: 'the feed is not an object' }",
  "if (value['format'] !== CATALOGUE_FORMAT) return { ok: false, reason: `the feed's format is not ${CATALOGUE_FORMAT}` }"
] as const
const FEED_SIZE_CHECK = "if (text.length > MAX_FEED_BYTES) return { ok: false, reason: 'the feed is larger than 1 MiB' }"

/** The words of the refusal `feedNotContentAddressed` makes: the second argument of the `refusal` its arrow function gives. */
function refusalWords (text: string): string {
  const source = parseSource(text, RUN_REFUSALS_SOURCE)
  const initializer = constInitializer(source, 'feedNotContentAddressed')
  const arrow = initializer === undefined ? undefined : unwrap(initializer)
  const body = arrow !== undefined && ts.isArrowFunction(arrow) ? unwrap(arrow.body as ts.Expression) : undefined
  const [code, words] = body !== undefined && ts.isCallExpression(body) && ts.isIdentifier(body.expression) && body.expression.text === 'refusal' ? body.arguments : []
  if (code === undefined || !ts.isStringLiteral(code) || code.text !== 'feed-not-content-addressed' || words === undefined || !ts.isStringLiteral(words) || words.text === '') {
    return fail(RUN_REFUSALS_SOURCE, "feedNotContentAddressed is no longer `() => refusal('feed-not-content-addressed', '<words>')`")
  }
  return words.text
}

/**
 * What a catalogue's `feed` is held to and how a feed file is told: after checking `contentAddress` (against the `CIDV0` the manifest reader
 * holds), that the install asks it first of the feed, and the two places a feed is told by its format and its size.
 */
export function readFeedRule (feedText: string, checksText: string, refusalsText: string, valuesText: string): FeedRule {
  const feed = parseSource(feedText, CATALOGUE_FEED_SOURCE)
  sameStatements(CATALOGUE_FEED_SOURCE, 'contentAddress', feed, functionStatements(feed, CATALOGUE_FEED_SOURCE, 'contentAddress'), CONTENT_ADDRESS)
  if (!importsFrom(feed, '../broker/policy/pin.js', 'CID_PATTERN')) fail(CATALOGUE_FEED_SOURCE, 'no longer imports `CID_PATTERN` from `../broker/policy/pin.js`')
  if (regexPattern(feedText, CATALOGUE_FEED_SOURCE, 'CIDV0') !== regexPattern(valuesText, INTEGRATION_VALUES_SOURCE, 'CIDV0')) fail(CATALOGUE_FEED_SOURCE, 'CIDV0 is no longer the pattern the manifest reader holds')
  const parsed = functionStatements(feed, CATALOGUE_FEED_SOURCE, 'parseCatalogueFeed').slice(0, FEED_FORMAT_CHECKS.length)
  sameStatements(CATALOGUE_FEED_SOURCE, 'the first statements of parseCatalogueFeed', feed, parsed, FEED_FORMAT_CHECKS)
  sameStatements(CATALOGUE_FEED_SOURCE, 'the first statement of parseCatalogueFeedText', feed, functionStatements(feed, CATALOGUE_FEED_SOURCE, 'parseCatalogueFeedText').slice(0, 1), [FEED_SIZE_CHECK])
  const checks = parseSource(checksText, PROVIDER_CHECKS_SOURCE)
  sameStatements(PROVIDER_CHECKS_SOURCE, 'the first statement of checkCatalogueFeed', checks, functionStatements(checks, PROVIDER_CHECKS_SOURCE, 'checkCatalogueFeed').slice(0, 1), [FEED_CHECK])
  return { format: constString(feed, CATALOGUE_FEED_SOURCE, 'CATALOGUE_FORMAT'), maxBytes: constNumber(feed, CATALOGUE_FEED_SOURCE, 'MAX_FEED_BYTES'), refusal: refusalWords(refusalsText) }
}

const BUCKET_OF = /^return createHash\('([a-z0-9]+)'\)\.update\(id, 'utf8'\)\.digest\('hex'\)\.slice\(0, hexChars\)$/

/** The statements of `findEvaluation` that look an identifier up in the bucket file a client fetched, and nowhere else. */
const FIND_EVALUATION = [
  'if (!isFields(file) || file[\'standard\'] !== SCORE_STANDARD) return { kind: \'malformed\', reason: `not an ${SCORE_STANDARD} file` }',
  "if (file['subject'] !== subject || file['bucket'] !== bucket) return { kind: 'malformed', reason: 'it answered for a different bucket' }",
  "const entries = file['entries']",
  "if (!Array.isArray(entries)) return { kind: 'malformed', reason: 'it lists no entries' }",
  "const entry: unknown = entries.find((item) => isFields(item) && item['id'] === id)"
] as const

const HEX_CHARS_CHECK = /^if \(bucketHexChars !== \d+(?: && bucketHexChars !== \d+)*\) return undefined$/

/** The numbers `bucketHexChars` is held to in `parseDescriptor`: `if (bucketHexChars !== 1 && bucketHexChars !== 2) return undefined`. */
function hexCharsOf (source: ts.SourceFile): number[] {
  const written = functionStatements(source, SCORE_PROVIDER_SOURCE, 'parseDescriptor').map((statement) => normalized(statement, source)).find((statement) => statement.startsWith('if (bucketHexChars !=='))
  if (written === undefined || !HEX_CHARS_CHECK.test(written)) return fail(SCORE_PROVIDER_SOURCE, 'parseDescriptor no longer holds `if (bucketHexChars !== <n> && ...) return undefined`')
  return [...written.matchAll(/\d+/g)].map((digits) => Number(digits[0]))
}

/**
 * Where a provider's files are and how a verdict is filed: the folder tried after the address, the subjects asked, the lengths of a bucket
 * and the hash it is the start of, after checking `bucketOf`, that a client looks an identifier up only in the file it fetched for the bucket,
 * and where it fetches the description and the bucket files.
 */
export function readScoreFilesRule (clientText: string, checksText: string, scoreText: string): ScoreFilesRule {
  const client = parseSource(clientText, SCORE_CLIENT_SOURCE)
  const checks = parseSource(checksText, PROVIDER_CHECKS_SOURCE)
  const score = parseSource(scoreText, SCORE_PROVIDER_SOURCE)
  const [bucket, ...rest] = functionStatements(client, SCORE_CLIENT_SOURCE, 'bucketOf')
  const algorithm = bucket === undefined ? undefined : BUCKET_OF.exec(normalized(bucket, client))?.[1]
  if (algorithm === undefined || rest.length > 0) fail(SCORE_CLIENT_SOURCE, "bucketOf is no longer `return createHash('<hash>').update(id, 'utf8').digest('hex').slice(0, hexChars)`")
  if (!importsFrom(client, 'node:crypto', 'createHash')) fail(SCORE_CLIENT_SOURCE, 'no longer imports `createHash` from `node:crypto`')
  sameStatements(SCORE_PROVIDER_SOURCE, 'the first statements of findEvaluation', score, functionStatements(score, SCORE_PROVIDER_SOURCE, 'findEvaluation').slice(0, FIND_EVALUATION.length), FIND_EVALUATION)
  holdsSnippets(checks, PROVIDER_CHECKS_SOURCE, 'readProvider', ['deps.fetchJson(`${typed}/provider.json`)', 'deps.fetchJson(`${typed}/${PUBLISHED_FOLDER}/provider.json`)', 'base = `${typed}/${PUBLISHED_FOLDER}`', 'deps.fetchJson(`${base}/${subject}/${bucket}.json`)'])
  const folder = constString(checks, PROVIDER_CHECKS_SOURCE, 'PUBLISHED_FOLDER')
  if (constString(client, SCORE_CLIENT_SOURCE, 'PUBLISHED_FOLDER') !== folder) fail(SCORE_CLIENT_SOURCE, 'PUBLISHED_FOLDER is no longer the folder the install checks read')
  const initializer = constInitializer(checks, 'SUBJECTS')
  if (initializer === undefined) return fail(PROVIDER_CHECKS_SOURCE, 'has no `const SUBJECTS`')
  return { folder, subjects: stringList(initializer, PROVIDER_CHECKS_SOURCE, 'SUBJECTS'), hexChars: hexCharsOf(score), algorithm }
}
