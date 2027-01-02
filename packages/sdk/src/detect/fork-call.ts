// The script a `child_process.fork` call starts, as the code writes it. The shim runs a forked module in a Worker at an address of
// the site's own origin, taking the path as the site's root gives it, so the call's first argument is read as a path the code
// writes out (a string, or a constant that folds to one) from the site's root, or as `new URL('./x.js', import.meta.url)`,
// which stands for the file beside the code that forks (a bundler turns it into the address of the file it ships). A name that
// holds either is followed to the constant it was given. Anything else is a path the code does not write.
import ts from 'typescript'
import { fromDirname } from './dirname-fork.ts'
import { folded, inner } from './fold.ts'
import type { FoldContext } from './fold.ts'

/** The script a `fork` starts: its path as the code writes it, and what the path is counted from; no path where the code does not write one. */
export interface ForkScript {
  path: string | null
  /** `site`: the site's root. `file`: the file that holds the call. `dirname`: that file's folder, by Node's `__dirname`, which the build writes as an address (`dirname-fork.ts`). */
  from: 'site' | 'file' | 'dirname'
}

/** A `fork` call of a file, at its place. */
export type ScannedFork = ForkScript & { line: number, column: number }

const UNWRITTEN: ForkScript = { path: null, from: 'site' }
const MAX_DEPTH = 8

/** `import.meta.url`. */
function isMetaUrl (node: ts.Expression): boolean {
  const at = inner(node, false)
  return ts.isPropertyAccessExpression(at) && at.name.text === 'url' && ts.isMetaProperty(at.expression) && at.expression.keywordToken === ts.SyntaxKind.ImportKeyword
}

function read (node: ts.Expression, fold: FoldContext, depth: number): ForkScript {
  const at = inner(node, false)
  if (ts.isIdentifier(at) && depth < MAX_DEPTH) {
    const declaration = fold.scopes.declarationOf(at)
    const constant = declaration !== undefined && ts.isVariableDeclaration(declaration) && ts.isIdentifier(declaration.name) && declaration.initializer !== undefined &&
      ((declaration.parent.flags & ts.NodeFlags.Const) !== 0 || !fold.scopes.assignedAgain(declaration))
    const named = constant ? read(declaration.initializer as ts.Expression, fold, depth + 1) : UNWRITTEN
    if (named.path !== null) return named
  }
  if (ts.isNewExpression(at) && ts.isIdentifier(at.expression) && at.expression.text === 'URL' && fold.scopes.declarationOf(at.expression) === undefined) {
    const [address, base] = at.arguments ?? []
    if (address === undefined || base === undefined || !isMetaUrl(base)) return UNWRITTEN
    const text = folded(address, fold)
    return typeof text === 'string' ? { path: text, from: text.startsWith('/') ? 'site' : 'file' } : UNWRITTEN
  }
  const beside = fromDirname(at)
  if (beside !== undefined) return { path: beside, from: 'dirname' }
  const value = folded(at, fold)
  return typeof value === 'string' ? { path: value, from: 'site' } : UNWRITTEN
}

/** The script `call`, a call of `fork`, starts. */
export function forkScript (call: ts.CallExpression, fold: FoldContext): ForkScript {
  const [first] = call.arguments
  return first === undefined || ts.isSpreadElement(first) ? UNWRITTEN : read(first, fold, 0)
}
