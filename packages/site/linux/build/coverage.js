// @ts-check
// Counting what ran, for the tests (ORIVON_LINUX_COVERAGE=1): a counter at the start of every function body, `if` and
// `else` branch, `case` clause and `catch` of src/. Each realm says an id on its console the first time it passes it,
// so nothing is lost in a Worker that is then blocked or ended. The ids name places in coverage-map.json.
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SRC = join(ROOT, 'src')
/** What a runner takes for a count and keeps out of the program's output. */
export const COVER_PREFIX = '__orivon_cov '
const PER_FILE = 100000

export const RUNTIME = `;(()=>{if(globalThis.__cov)return;const seen=new Set();globalThis.__cov=(id)=>{if(!seen.has(id)){seen.add(id);console.debug(${JSON.stringify(COVER_PREFIX)}+id)}}})();`

/** @returns {string[]} the sources, in an order that gives each its number */
const sources = (/** @type {string} */ dir = SRC) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name)
  if (entry.isDirectory()) return sources(path)
  return /\.ts$/.test(entry.name) && !/\.(d|test)\.ts$/.test(entry.name) ? [path] : []
}).sort()

function nameOf (/** @type {ts.Node} */ node) {
  for (let at = /** @type {ts.Node | undefined} */ (node); at !== undefined; at = at.parent) {
    if (ts.isConstructorDeclaration(at)) return 'constructor'
    if ((ts.isFunctionDeclaration(at) || ts.isMethodDeclaration(at) || ts.isAccessor(at) || ts.isFunctionExpression(at)) && at.name !== undefined) return at.name.getText()
    if ((ts.isArrowFunction(at) || ts.isFunctionExpression(at)) && at.parent !== undefined && (ts.isVariableDeclaration(at.parent) || ts.isPropertyAssignment(at.parent) || ts.isPropertyDeclaration(at.parent))) return at.parent.name.getText()
  }
  return '(top)'
}

/**
 * @param {string} text @param {number} file its number
 * @returns {{ code: string, places: Record<number, { file: string, line: number, name: string, kind: string }> }}
 */
export function instrument (text, file, shown = `${file}.ts`) {
  const source = ts.createSourceFile(shown, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  /** @type {{ at: number, what: string, order: number }[]} */
  const edits = []
  /** @type {Record<number, { file: string, line: number, name: string, kind: string }>} */
  const places = {}
  let count = 0
  const place = (/** @type {ts.Node} */ node, /** @type {string} */ kind) => {
    const id = file * PER_FILE + count++
    places[id] = { file: shown, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, name: nameOf(node), kind }
    return id
  }
  // At one position, what closes comes out in the reverse of what opened.
  const insert = (/** @type {number} */ at, /** @type {string} */ what, /** @type {number} */ order = 0) => { edits.push({ at, what, order }) }
  const inBlock = (/** @type {ts.Block} */ block, /** @type {string} */ kind) => {
    let after = block.getStart() + 1
    // A directive keeps its place, and `super()` stays first.
    for (const statement of block.statements) {
      const lead = ts.isExpressionStatement(statement) && (ts.isStringLiteral(statement.expression) || (ts.isCallExpression(statement.expression) && statement.expression.expression.kind === ts.SyntaxKind.SuperKeyword))
      if (!lead) break
      after = statement.end
    }
    insert(after, `;__cov(${place(block, kind)});`)
  }
  const branch = (/** @type {ts.Statement} */ statement, /** @type {string} */ kind) => {
    if (ts.isBlock(statement)) { inBlock(statement, kind); return }
    const id = place(statement, kind)
    insert(statement.getStart(), `{__cov(${id});`)
    insert(statement.end, '}', -1)
  }
  const visit = (/** @type {ts.Node} */ node) => {
    if (ts.isFunctionLike(node) && 'body' in node && node.body !== undefined) {
      const body = /** @type {ts.ConciseBody} */ (node.body)
      if (ts.isBlock(body)) inBlock(body, 'function')
      else {
        insert(body.getStart(), `(__cov(${place(body, 'function')}),`)
        insert(body.end, ')', -1)
      }
    }
    if (ts.isIfStatement(node)) {
      branch(node.thenStatement, 'if')
      if (node.elseStatement !== undefined) branch(node.elseStatement, 'else')
    }
    if (ts.isCaseClause(node) || ts.isDefaultClause(node)) {
      const colon = node.getChildren().find((child) => child.kind === ts.SyntaxKind.ColonToken)
      if (colon !== undefined) insert(colon.end, `__cov(${place(node, 'case')});`)
    }
    if (ts.isCatchClause(node)) inBlock(node.block, 'catch')
    ts.forEachChild(node, visit)
  }
  visit(source)
  // From the end, so that positions before an edit stay true; an inner close lands before an outer one.
  const sorted = edits.map((edit, i) => ({ ...edit, i })).sort((a, b) => b.at - a.at || a.order - b.order || (a.order < 0 ? a.i - b.i : b.i - a.i))
  let code = text
  for (const { at, what } of sorted) code = code.slice(0, at) + what + code.slice(at)
  return { code, places }
}

/** Every place of src/, by id. */
export function coverageMap () {
  /** @type {Record<number, { file: string, line: number, name: string, kind: string }>} */
  const map = {}
  for (const [i, path] of sources().entries()) Object.assign(map, instrument(readFileSync(path, 'utf8'), i, relative(ROOT, path).split(sep).join('/')).places)
  return map
}

/** An esbuild plugin, and the banner its bundles need. */
export function coveragePlugin () {
  const all = sources()
  return {
    name: 'orivon-coverage',
    setup (/** @type {import('esbuild-wasm').PluginBuild} */ build) {
      build.onLoad({ filter: /\.ts$/ }, (args) => {
        const i = all.indexOf(args.path)
        if (i < 0) return undefined
        return { contents: instrument(readFileSync(args.path, 'utf8'), i).code, loader: 'ts' }
      })
    }
  }
}
