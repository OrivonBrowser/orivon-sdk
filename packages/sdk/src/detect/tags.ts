// The `<webview>` tags code writes: as JSX, and in a string of HTML, whole or made from parts, that the code puts into the
// page. Each is a use of the web's `webview` whose one argument is the address the tag shows, with a note of the text the
// address starts with when a part of it does not fold.
import ts from 'typescript'
import type { ArgNote } from './args.ts'
import { folded, inner } from './fold.ts'
import type { FoldContext } from './fold.ts'
import { HOLE, webviewTags } from './markup.ts'
import type { Literal } from './types.ts'

export interface Tag { src: Literal, note: ArgNote | undefined, at: number }

const isJoin = (node: ts.Node): node is ts.BinaryExpression => ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken

/** A string of code: a literal, a template, or a `+` (of strings or not: one with no `<webview` in a literal part is passed over). */
export const isString = (node: ts.Node): node is ts.Expression =>
  ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node) || isJoin(node)

/** Whether `node` is a part of a larger string, which is read whole. */
export function inLargerString (node: ts.Node): boolean {
  let at = node.parent
  while (ts.isParenthesizedExpression(at)) at = at.parent
  return isJoin(at) || ts.isTemplateSpan(at)
}

interface Piece { node: ts.Node, text: string | undefined, literal: boolean }

function partOf (node: ts.Expression, ctx: FoldContext): Piece[] {
  const at = inner(node, false)
  const hole = (expression: ts.Expression): Piece => {
    const value = folded(expression, ctx)
    return { node: expression, text: typeof value === 'string' || typeof value === 'number' ? String(value) : undefined, literal: false }
  }
  if (ts.isStringLiteral(at) || ts.isNoSubstitutionTemplateLiteral(at)) return [{ node: at, text: at.text, literal: true }]
  if (ts.isTemplateExpression(at)) {
    return [{ node: at.head, text: at.head.text, literal: true }, ...at.templateSpans.flatMap((span) => [hole(span.expression), { node: span.literal, text: span.literal.text, literal: true }])]
  }
  return [hole(at)]
}

/** The parts of the string `node`, in order: a `+` of any length is taken apart with a list, not by recursion. */
function piecesOf (node: ts.Expression, ctx: FoldContext): Piece[] {
  const pieces: Piece[] = []
  const waiting = [node]
  for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
    const at = inner(next, false)
    if (isJoin(at)) waiting.push(at.right, at.left)
    else for (const piece of partOf(at, ctx)) pieces.push(piece)
  }
  return pieces
}

const WEBVIEW = /<webview/gi

/** The `<webview>` tags of the string `node`, each at the position of its `<` in the source. */
export function stringTags (node: ts.Expression, ctx: FoldContext, tree: ts.SourceFile): Tag[] {
  const pieces = piecesOf(node, ctx)
  if (!pieces.some((piece) => piece.literal && piece.text?.toLowerCase().includes('<webview') === true)) return []
  const starts: number[] = []
  let joined = ''
  for (const piece of pieces) {
    starts.push(joined.length)
    joined += piece.text ?? HOLE
  }
  const seen = new Map<Piece, number>()
  return webviewTags(joined).map((tag) => {
    const index = starts.findLastIndex((start) => start <= tag.at)
    const piece = pieces[index] as Piece
    const before = seen.get(piece) ?? 0
    seen.set(piece, before + 1)
    const raw = piece.literal ? [...piece.node.getText(tree).matchAll(WEBVIEW)][before]?.index : undefined
    return { src: tag.src, note: tag.head === undefined ? undefined : { head: tag.head, built: true }, at: piece.node.getStart(tree) + (raw ?? 0) }
  })
}

/** The tag of a JSX `<webview>`, or undefined for any other element. */
export function jsxTag (node: ts.JsxSelfClosingElement | ts.JsxOpeningElement, ctx: FoldContext, noteOf: (node: ts.Expression) => ArgNote | undefined, tree: ts.SourceFile): Tag | undefined {
  if (!ts.isIdentifier(node.tagName) || node.tagName.text !== 'webview') return undefined
  const attribute = node.attributes.properties.find((property): property is ts.JsxAttribute => ts.isJsxAttribute(property) && property.name.getText(tree) === 'src')
  const value = attribute?.initializer
  const at = node.getStart(tree)
  if (value === undefined) return { src: null, note: undefined, at }
  if (ts.isStringLiteral(value)) return { src: value.text, note: undefined, at }
  const expression = ts.isJsxExpression(value) ? value.expression : undefined
  if (expression === undefined) return { src: null, note: undefined, at }
  const src = folded(expression, ctx)
  return src === undefined ? { src: null, note: noteOf(expression), at } : { src, note: undefined, at }
}
