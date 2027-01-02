// `fork(path.join(__dirname, 'child.js'))`, as a program written for Node names the script beside it. A page has no folder, so
// the build writes the call with the script's address on the site, which is its path in the project, and puts the script's
// bundle there. Read here: the shapes of such a path, and the rewrite of the calls that hold one.
import { existsSync } from 'node:fs'
import { dirname, join, posix, relative, sep } from 'node:path'
import ts from 'typescript'

const JOINS = new Set(['join', 'resolve'])

const plain = (node: ts.Expression): string | undefined => (ts.isStringLiteralLike(node) ? node.text : undefined)

/** `__dirname` or `import.meta.dirname`. */
function isFolder (node: ts.Expression): boolean {
  if (ts.isIdentifier(node)) return node.text === '__dirname'
  return ts.isPropertyAccessExpression(node) && node.name.text === 'dirname' && ts.isMetaProperty(node.expression) && node.expression.keywordToken === ts.SyntaxKind.ImportKeyword
}

/**
 * The path `node` names from the folder of the file that holds it, with its parts written out: `path.join(__dirname, 'a', 'b.js')`,
 * `__dirname + '/b.js'` or `` `${__dirname}/b.js` ``; undefined for any other expression.
 */
export function fromDirname (node: ts.Expression): string | undefined {
  let parts: Array<string | undefined> | undefined
  if (ts.isCallExpression(node)) {
    const callee = node.expression
    const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : ''
    const [first, ...rest] = node.arguments
    if (JOINS.has(name) && first !== undefined && rest.length > 0 && isFolder(first)) parts = rest.map(plain)
  } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken && isFolder(node.left)) {
    const tail = plain(node.right)
    parts = tail?.startsWith('/') === true ? [tail.slice(1)] : undefined
  } else if (ts.isTemplateExpression(node) && node.head.text === '' && node.templateSpans.length === 1) {
    const [span] = node.templateSpans
    if (span !== undefined && isFolder(span.expression) && span.literal.text.startsWith('/')) parts = [span.literal.text.slice(1)]
  }
  if (parts === undefined || parts.some((part) => part === undefined)) return undefined
  const path = posix.join(...parts as string[])
  return path === '.' ? undefined : path
}

const isFork = (call: ts.CallExpression): boolean => {
  const callee = call.expression
  return (ts.isIdentifier(callee) && callee.text === 'fork') || (ts.isPropertyAccessExpression(callee) && callee.name.text === 'fork')
}

/** Whether a text can hold such a call, which spares a parse of every other. */
export const mayForkBeside = (code: string): boolean => code.includes('fork') && (code.includes('__dirname') || code.includes('import.meta.dirname'))

/**
 * `code`, the text of `file`, with each path a `fork` takes from the file's folder written as the script's address on the site
 * (its path in the project at `root`), whether the call holds the path or a constant it was given; undefined when there is none.
 */
export function rewriteDirnameForks (code: string, file: string, root: string): string | undefined {
  if (!mayForkBeside(code)) return undefined
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true)
  const declared: Array<[string, ts.Expression]> = []
  const taken: ts.Expression[] = []
  let ownDirname = false
  const walk = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      ownDirname ||= node.name.text === '__dirname'
      if (node.initializer !== undefined) declared.push([node.name.text, node.initializer])
    }
    const first = ts.isCallExpression(node) && isFork(node) ? node.arguments[0] : undefined
    if (first !== undefined) taken.push(first)
    ts.forEachChild(node, walk)
  }
  walk(source)
  // A file that makes its own `__dirname` means what it says by it.
  if (ownDirname) return undefined
  // A name given to `fork` stands for each constant of that name: two functions may each have their own.
  const held = taken.flatMap((argument) => (ts.isIdentifier(argument) ? declared.filter(([name]) => name === argument.text).map(([, value]) => value) : [argument]))
  const folder = posix.dirname(relative(root, file).split(sep).join('/'))
  const writes = new Map<number, { end: number, text: string }>()
  for (const at of held) {
    const path = fromDirname(at)
    if (path !== undefined && existsSync(join(dirname(file), path))) writes.set(at.getStart(source), { end: at.end, text: JSON.stringify(posix.join('/', folder, path)) })
  }
  if (writes.size === 0) return undefined
  let written = code
  for (const [start, { end, text }] of [...writes].sort((a, b) => b[0] - a[0])) written = written.slice(0, start) + text + written.slice(end)
  return written
}
