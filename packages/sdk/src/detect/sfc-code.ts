// The code of a component's template made part of the one module detection reads of the component, each piece where the
// developer wrote it. Around each, in the blanked markup beside it, a block is written: `{(` and `)}` around a value, `{` and
// `}` around a handler's statements or a declaration, and around a value where the markup leaves room for one character on a
// side. So the file stays one module that parses, and a use in an expression keeps its line and column. A piece that does
// not parse alone, inside its block and as nothing more, is left blank, and the rest of the file is read as it was. A Vue
// template without `<script setup>` reads the names its `setup()` returns (`setupNames`).
import ts from 'typescript'
import { blankedOutside } from './entries.ts'
import { inner } from './fold.ts'
import { parseSource } from './source.ts'

export interface Span { start: number, end: number }

/** A piece of a template's code, where it stands: a value, the statements of a handler, or a declaration (Svelte's `{@const}`). */
export interface TemplateCode extends Span { kind: 'value' | 'statements' | 'declaration' }

type Wrap = readonly [open: string, close: string]

/** The blocks a piece of each kind may stand in, in the order they are tried. */
const WRAPS: Readonly<Record<TemplateCode['kind'], readonly Wrap[]>> = {
  value: [['{(', ')}'], ['{', '}']],
  statements: [['{', '}'], ['{(', ')}']],
  declaration: [['{', '}']]
}

const LINE_BREAK = /[\r\n]/

/** How many errors the parser met in `tree`; one when it does not say. */
const parseErrors = (tree: ts.SourceFile): number => (tree as ts.SourceFile & { parseDiagnostics?: readonly unknown[] }).parseDiagnostics?.length ?? 1

/** Whether `body` in `wrap`, parsed under `parseAs`, is one block that holds it and nothing more, and the code `kind` says. */
function parsesAlone (body: string, kind: TemplateCode['kind'], [open, close]: Wrap, parseAs: string): boolean {
  const whole = `${open}${body}${close}`
  const tree = parseSource(whole, parseAs)
  const block = tree.statements[0]
  if (parseErrors(tree) > 0 || tree.statements.length !== 1 || block === undefined || !ts.isBlock(block) || block.getStart(tree) !== 0) return false
  if (kind === 'statements') return true
  const only = block.statements[0]
  if (block.statements.length !== 1 || only === undefined) return false
  if (kind === 'declaration') return ts.isVariableStatement(only)
  return ts.isExpressionStatement(only) && (open.length === 1 ||
    (ts.isParenthesizedExpression(only.expression) && only.expression.getStart(tree) === 1 && only.expression.end === whole.length - 1))
}

/** Up to `count` places from `from` toward `to`, `to` left out, where a character can be written: not a line break, nor a place written already. */
function room (text: string, from: number, to: number, count: number, written: ReadonlyMap<number, string>): number[] {
  const found: number[] = []
  const step = to < from ? -1 : 1
  for (let at = from; at !== to && found.length < count; at += step) if (!LINE_BREAK.test(text[at] ?? '\n') && !written.has(at)) found.push(at)
  return found
}

/**
 * `text` with its `scripts` and the `code` of its template where they stand, each piece in a block written in the markup
 * beside it, a `;` where each script ends, and every other character a space but line breaks; and the pieces kept.
 */
export function codeInPlace (text: string, scripts: readonly Span[], code: readonly TemplateCode[], parseAs: string): { text: string, kept: TemplateCode[] } {
  const written = new Map<number, string>()
  for (const script of scripts) if (script.end < text.length) written.set(script.end, ';')
  const pieces: (Span & { kind?: TemplateCode['kind'] })[] = [...scripts, ...code].sort((a, b) => a.start - b.start)
  const kept: TemplateCode[] = []
  let floor = 0
  pieces.forEach((piece, index) => {
    if (piece.kind === undefined) {
      floor = piece.end
      return
    }
    if (piece.start < floor) return
    const next = pieces[index + 1]
    const before = room(text, piece.start - 1, floor - 1, 2, written)
    const after = room(text, piece.end, next?.start ?? text.length, 3, written)
    // A piece of code next keeps one place for its own block.
    const spare = after.length - (next?.kind === undefined ? 0 : 1)
    const body = text.slice(piece.start, piece.end)
    const kind = piece.kind
    const wrap = body.trim() === '' ? undefined : WRAPS[kind].find(([open, close]) => open.length <= before.length && close.length <= spare && parsesAlone(body, kind, [open, close], parseAs))
    if (wrap === undefined) return
    const [open, close] = wrap
    for (let at = 0; at < open.length; at += 1) written.set(before[open.length - 1 - at] as number, open[at] as string)
    for (let at = 0; at < close.length; at += 1) written.set(after[at] as number, close[at] as string)
    kept.push({ start: piece.start, end: piece.end, kind })
    floor = piece.end
  })
  const blanked = blankedOutside(text, [...scripts, ...kept].sort((a, b) => a.start - b.start))
  let out = ''
  let at = 0
  for (const [place, char] of [...written].sort((a, b) => a[0] - b[0])) {
    out += blanked.slice(at, place) + char
    at = place + 1
  }
  return { text: out + blanked.slice(at), kept }
}

/** What `body` returns, outside the functions and classes inside it. */
function returnsOf (body: ts.Block): ts.Expression[] {
  const found: ts.Expression[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) || ts.isClassLike(node)) return
    if (ts.isReturnStatement(node) && node.expression !== undefined) found.push(node.expression)
    ts.forEachChild(node, visit)
  }
  ts.forEachChild(body, visit)
  return found
}

/**
 * The names a Vue component's `setup()` returns, each to the place of the expression it stands for, in `code`, the text of
 * its scripts: the object its last `return` gives, of `export default { setup () { ... } }` or that object given to a call
 * such as `defineComponent`.
 */
export function setupNames (code: string, parseAs: string): Map<string, Span> {
  const tree = parseSource(code, parseAs)
  const names = new Map<string, Span>()
  const place = (node: ts.Node): Span => ({ start: node.getStart(tree), end: node.end })
  for (const statement of tree.statements) {
    if (!ts.isExportAssignment(statement) || statement.isExportEquals === true) continue
    const value = inner(statement.expression, false)
    const first = ts.isCallExpression(value) ? value.arguments[0] : value
    const options = first === undefined ? undefined : inner(first, false)
    if (options === undefined || !ts.isObjectLiteralExpression(options)) continue
    const setup = options.properties.find((property) => property.name !== undefined && ts.isIdentifier(property.name) && property.name.text === 'setup')
    const made = setup !== undefined && ts.isPropertyAssignment(setup) ? inner(setup.initializer, false) : setup
    if (made === undefined || !(ts.isMethodDeclaration(made) || ts.isFunctionExpression(made) || ts.isArrowFunction(made)) || made.body === undefined) continue
    const returned = ts.isBlock(made.body) ? returnsOf(made.body).map((expression) => inner(expression, false)).findLast(ts.isObjectLiteralExpression) : inner(made.body, false)
    if (returned === undefined || !ts.isObjectLiteralExpression(returned)) continue
    for (const property of returned.properties) {
      if (ts.isShorthandPropertyAssignment(property)) names.set(property.name.text, place(property.name))
      else if (ts.isPropertyAssignment(property) && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) names.set(property.name.text, place(property.initializer))
    }
  }
  return names
}
