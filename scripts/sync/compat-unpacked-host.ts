// How the browser knows a page is served from a folder loaded for testing, and why it matters to a page: the log of the calls of such an
// integration carries the words its functions gave, and the log of any other integration never does (`isLoadedForTesting`, which asks
// `isUnpackedHost` of the host the page is served at). The page runtime of @orivon/integration keeps the same line for what it writes
// to the console, which the browser relays to the report.
// Both rules are read from the syntax tree of the sources the sync recorded, as compat-manifest-rules.ts reads its three: the statements are
// compared with the ones the SDK reproduces, the values the browser keeps in them (the protocol, the name every folder lies under, the
// numbers its label is cut by) are read out, and a statement that changes stops the sync.
import ts from 'typescript'
import { constNumber, constString, importsFrom } from './compat-data-rules.ts'
import { functionStatements, sameStatements } from './compat-manifest-rules.ts'
import { constInitializer, fail, normalized, parseSource, unwrap } from './ts-source.ts'

export const UNPACKED_ORIGIN_SOURCE = 'src/integrations/unpacked-origin.ts'
export const FAILURE_LOG_SOURCE = 'src/main/integration-host/channel-failure-log.ts'

export interface UnpackedHostRule {
  /** The protocol a page must be served over to be a folder loaded for testing. */
  protocol: string
  /** The name every folder's host lies under (`UNPACKED_HOST`). */
  host: string
  /** The pattern of the label before it: the folder's name, a hyphen and eight hexadecimal digits (`SLUG`). */
  slug: string
}

const MAX_NAME = 'MAX_LABEL - HASH_CHARS - 1'
/** How `SLUG` is built from `MAX_NAME` and `HASH_CHARS`, which `slugPattern` writes out. */
const SLUG_INITIALIZER = 'new RegExp(`^[a-z0-9](?:[a-z0-9-]{0,${String(MAX_NAME - 2)}}[a-z0-9])?-[0-9a-f]{${String(HASH_CHARS)}}$`)'

const slugPattern = (maxName: number, hashChars: number): string => `^[a-z0-9](?:[a-z0-9-]{0,${String(maxName - 2)}}[a-z0-9])?-[0-9a-f]{${String(hashChars)}}$`

/** The statements of `isUnpackedHost`: the host with its case and trailing dot dropped lies under the name, and its label is a slug. */
const IS_UNPACKED_HOST = [
  String.raw`const name = host.toLowerCase().replace(/\.$/, '')`,
  'const suffix = `.${UNPACKED_HOST}`',
  'return name.endsWith(suffix) && SLUG.test(name.slice(0, -suffix.length))'
] as const

const IS_LOADED_FIRST = ['const parsed = parsePrincipal(principal)', "if (parsed?.kind !== 'integration') return false"] as const
const IS_LOADED_ORIGIN = /^try \{ const origin = new URL\(parsed\.origin\) return origin\.protocol === '([a-z]+:)' && isUnpackedHost\(origin\.hostname\) \} catch \{ return false \}$/

const OWN_TEXT = 'const ownText = !privateSession && isLoadedForTesting(principal)'
const OWN_WORDS = 'ownText ? detail : undefined'

/** The `replied` member of what `createFailureLog` returns, which writes the integration's own text only when `ownText` says so. */
function repliedOf (statements: readonly ts.Statement[]): ts.Expression | undefined {
  const given = statements.at(-1)
  const object = given !== undefined && ts.isReturnStatement(given) && given.expression !== undefined ? unwrap(given.expression) : undefined
  const member = object !== undefined && ts.isObjectLiteralExpression(object) ? object.properties.find((property): property is ts.PropertyAssignment => ts.isPropertyAssignment(property) && ts.isIdentifier(property.name) && property.name.text === 'replied') : undefined
  return member?.initializer
}

/**
 * Whether `replied` is an arrow function of `(what, code, detail)` in which `detail`, the integration's own words, is read only as `ownText ? detail : undefined`
 * and is read at least once. The line that carries an install's own check and the one for any other call may be written any way, as long as neither names `detail` unguarded.
 */
function givesOwnWordsOnlyToTestedFolders (replied: ts.Expression, log: ts.SourceFile): boolean {
  if (!ts.isArrowFunction(replied) || replied.parameters.map((parameter) => parameter.name.getText(log)).join(',') !== 'what,code,detail') return false
  let reads = 0
  let unguarded = false
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && node.text === 'detail') {
      reads += 1
      if (!ts.isConditionalExpression(node.parent) || node.parent.whenTrue !== node || normalized(node.parent, log) !== OWN_WORDS) unguarded = true
    }
    ts.forEachChild(node, visit)
  }
  visit(replied.body)
  return reads > 0 && !unguarded
}

/**
 * The protocol, the name and the label's pattern of a folder loaded for testing, after checking that `isLoadedForTesting` asks `isUnpackedHost` of the
 * host of an integration's origin and that the failure log gives an integration's own text only to such a folder, and that the slug is built as the SDK writes it.
 */
export function readUnpackedHostRule (originText: string, logText: string): UnpackedHostRule {
  const origin = parseSource(originText, UNPACKED_ORIGIN_SOURCE)
  sameStatements(UNPACKED_ORIGIN_SOURCE, 'isUnpackedHost', origin, functionStatements(origin, UNPACKED_ORIGIN_SOURCE, 'isUnpackedHost'), IS_UNPACKED_HOST)
  const [maxLabel, hashChars] = [constNumber(origin, UNPACKED_ORIGIN_SOURCE, 'MAX_LABEL'), constNumber(origin, UNPACKED_ORIGIN_SOURCE, 'HASH_CHARS')]
  const [maxName, slug] = [constInitializer(origin, 'MAX_NAME'), constInitializer(origin, 'SLUG')]
  if (maxName === undefined || normalized(maxName, origin) !== MAX_NAME) fail(UNPACKED_ORIGIN_SOURCE, `MAX_NAME is no longer \`${MAX_NAME}\``)
  if (slug === undefined || normalized(slug, origin) !== SLUG_INITIALIZER) fail(UNPACKED_ORIGIN_SOURCE, `SLUG is no longer \`${SLUG_INITIALIZER}\``)

  const log = parseSource(logText, FAILURE_LOG_SOURCE)
  if (!importsFrom(log, '../../integrations/unpacked-origin.js', 'isUnpackedHost')) fail(FAILURE_LOG_SOURCE, 'no longer imports `isUnpackedHost` from `../../integrations/unpacked-origin.js`')
  const loaded = functionStatements(log, FAILURE_LOG_SOURCE, 'isLoadedForTesting')
  sameStatements(FAILURE_LOG_SOURCE, 'the first statements of isLoadedForTesting', log, loaded.slice(0, IS_LOADED_FIRST.length), IS_LOADED_FIRST)
  const protocol = IS_LOADED_ORIGIN.exec(loaded.length === IS_LOADED_FIRST.length + 1 ? normalized(loaded[IS_LOADED_FIRST.length] as ts.Statement, log) : '')?.[1]
  if (protocol === undefined) fail(FAILURE_LOG_SOURCE, "isLoadedForTesting no longer ends with `try { const origin = new URL(parsed.origin) return origin.protocol === '<protocol>' && isUnpackedHost(origin.hostname) } catch { return false }`")
  const writing = functionStatements(log, FAILURE_LOG_SOURCE, 'createFailureLog')
  if (!writing.some((statement) => normalized(statement, log) === OWN_TEXT)) fail(FAILURE_LOG_SOURCE, `createFailureLog no longer holds \`${OWN_TEXT}\``)
  const replied = repliedOf(writing)
  if (replied === undefined || !givesOwnWordsOnlyToTestedFolders(replied, log)) fail(FAILURE_LOG_SOURCE, `createFailureLog no longer returns \`replied: (what, code, detail) => ...\` that reads \`detail\` only as \`${OWN_WORDS}\``)
  return { protocol, host: constString(origin, UNPACKED_ORIGIN_SOURCE, 'UNPACKED_HOST'), slug: slugPattern(maxLabel - hashChars - 1, hashChars) }
}
