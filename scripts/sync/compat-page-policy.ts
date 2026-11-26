// What a registered site's pages are told to run: the sources of the `script-src` the browser serves them with. A page
// that carries an inline script, an `on...=` attribute or a script from another host is dead in Orivon, silently, so
// `check` must know the list the browser holds and not guess it.
// The list is read from the syntax tree of the file the sync recorded, and the one statement that writes it into the
// header is compared with the one the SDK relies on: `'unsafe-inline'` follows only the option a granted local file
// sets, so the list is what an ordinary site is held to. A list that moves or a statement that changes stops the sync.
import ts from 'typescript'
import { functionStatements } from './compat-manifest-rules.ts'
import { constInitializer, fail, normalized, parseSource, stringList } from './ts-source.ts'

export const CSP_SOURCE = 'src/loader/serve/csp.ts'

export interface PagePolicy {
  /** The sources the `script-src` of a registered site's pages lists (`SCRIPT_SOURCES`), in the order the browser writes them. */
  scriptSources: string[]
}

const SELF = "'self'"
const UNSAFE_INLINE = "'unsafe-inline'"
/** The element of the header's directives that writes `script-src`: the list, and `'unsafe-inline'` after it only for a document no extension runs in. */
const SCRIPT_DIRECTIVE = `directive('script-src', options.inlineScripts === true ? [...SCRIPT_SOURCES, "'unsafe-inline'"] : SCRIPT_SOURCES)`

/** The calls inside `node` whose text, with its whitespace collapsed, is `wanted`. */
function callsWriting (node: ts.Node, source: ts.SourceFile, wanted: string): ts.CallExpression[] {
  const found: ts.CallExpression[] = []
  const visit = (child: ts.Node): void => {
    if (ts.isCallExpression(child) && normalized(child, source) === wanted) found.push(child)
    ts.forEachChild(child, visit)
  }
  visit(node)
  return found
}

/** The script sources of a registered site's pages, after checking that `cspHeaderValue` writes them as the SDK reads them. */
export function readPagePolicy (text: string): PagePolicy {
  const source = parseSource(text, CSP_SOURCE)
  const initializer = constInitializer(source, 'SCRIPT_SOURCES')
  if (initializer === undefined) return fail(CSP_SOURCE, 'has no `const SCRIPT_SOURCES`, the sources of the `script-src` a registered site\'s pages are served with')
  const scriptSources = stringList(initializer, CSP_SOURCE, 'SCRIPT_SOURCES')
  if (!scriptSources.includes(SELF)) return fail(CSP_SOURCE, `SCRIPT_SOURCES no longer lists "${SELF}", so a script file of the site is not admitted`)
  if (scriptSources.includes(UNSAFE_INLINE)) return fail(CSP_SOURCE, `SCRIPT_SOURCES now lists "${UNSAFE_INLINE}", which every page rule takes as never admitted`)
  const writing = functionStatements(source, CSP_SOURCE, 'cspHeaderValue').flatMap((statement) => callsWriting(statement, source, SCRIPT_DIRECTIVE))
  if (writing.length !== 1) return fail(CSP_SOURCE, `cspHeaderValue no longer writes script-src as \`${SCRIPT_DIRECTIVE}\``)
  return { scriptSources }
}
