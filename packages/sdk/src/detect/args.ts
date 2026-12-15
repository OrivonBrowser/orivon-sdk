// What detection keeps of an argument that does not fold to a literal, for the rules that need more than a literal: the
// text a string made from parts starts with, whether it is made from parts at all, whether it is a path the person picked
// in Electron's dialog, the size of a buffer the code makes with a size it writes, and whether it is a function. A name is
// followed to the value its declaration gives it, in the same file.
import ts from 'typescript'
import { folded, inner, keyOf } from './fold.ts'
import type { FoldContext } from './fold.ts'
import type { Literal } from './types.ts'

export interface ArgNote {
  /** The literal text a string made from parts starts with, up to its first part that does not fold. */
  head?: string
  /** Made from parts: a template or a `+` of strings with a part that does not fold, a `join`, a `concat` or a `new URL` that does not fold. */
  built?: true
  /** A path the person picked in Electron's open or save dialog. */
  picked?: true
  /** The size in bytes of a buffer the code makes with a size it writes. */
  size?: number
  /** A function, where a callback may stand in place of a host. */
  fn?: true
  /** The call of a function the file declares: what each `return` of it gives, in the order written. */
  returns?: Returned[]
}

/** What one `return` gives: the literal it folds to, or the note of what does not fold (`null` where there is nothing to say of it). */
export type Returned = { value: Literal } | { note: ArgNote | null }

/** A note for each argument of one use, `null` where there is nothing to say; absent on a use with no note at all. */
export type UseNotes = readonly (ArgNote | null)[]

export interface NoteContext extends FoldContext {
  /** The member of Electron's module that a call calls, such as `dialog.showOpenDialog`. */
  electronCalled: (call: ts.CallExpression) => string | undefined
}

const MAX_DEPTH = 8
/** How many `return`s of one function are read: a function with more is one the reader cannot be sure of. */
const MAX_RETURNS = 8
const SIZED = new Set(['ArrayBuffer', 'SharedArrayBuffer', 'Uint8Array', 'Uint8ClampedArray', 'Int8Array', 'Uint16Array', 'Int16Array', 'Uint32Array', 'Int32Array', 'Float32Array', 'Float64Array', 'BigUint64Array', 'BigInt64Array'])
const ALLOC = new Set(['alloc', 'allocUnsafe', 'allocUnsafeSlow'])
/** Electron's dialogs, by what they answer: a list of paths, one path, an answer with `filePaths`, an answer with `filePath`. */
const ANSWERS = {
  paths: new Set(['dialog.showOpenDialogSync']),
  path: new Set(['dialog.showSaveDialogSync']),
  withPaths: new Set(['dialog.showOpenDialog']),
  withPath: new Set(['dialog.showSaveDialog'])
} as const
type Answer = keyof typeof ANSWERS

const NUMERIC: Readonly<Partial<Record<ts.SyntaxKind, (a: number, b: number) => number>>> = {
  [ts.SyntaxKind.AsteriskToken]: (a, b) => a * b,
  [ts.SyntaxKind.PlusToken]: (a, b) => a + b,
  [ts.SyntaxKind.MinusToken]: (a, b) => a - b,
  [ts.SyntaxKind.AsteriskAsteriskToken]: (a, b) => a ** b,
  [ts.SyntaxKind.LessThanLessThanToken]: (a, b) => a * 2 ** b
}

/** A number the code writes, as a literal or a sum or product of literals. */
function numberOf (node: ts.Expression, ctx: FoldContext, depth: number): number | undefined {
  const at = inner(node, false)
  const value = folded(at, ctx)
  if (typeof value === 'number') return value
  if (!ts.isBinaryExpression(at) || depth > MAX_DEPTH) return undefined
  const operate = NUMERIC[at.operatorToken.kind]
  const left = numberOf(at.left, ctx, depth + 1)
  const right = numberOf(at.right, ctx, depth + 1)
  return operate === undefined || left === undefined || right === undefined ? undefined : operate(left, right)
}

/** One part of a string made from parts: its text when it folds, and whether it is a string; undefined when it does not fold. */
type Part = { text: string, string: boolean } | undefined

function leaf (node: ts.Expression, ctx: FoldContext): Part {
  const value = folded(node, ctx)
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? { text: String(value), string: typeof value === 'string' } : undefined
}

/** The parts of a template, or of a `+` with a string among its parts; undefined for anything else. */
function partsOf (node: ts.Expression, ctx: FoldContext, depth: number): Part[] | undefined {
  if (ts.isTemplateExpression(node)) {
    return [{ text: node.head.text, string: true }, ...node.templateSpans.flatMap((span) => [leaf(span.expression, ctx), { text: span.literal.text, string: true }])]
  }
  if (!ts.isBinaryExpression(node) || node.operatorToken.kind !== ts.SyntaxKind.PlusToken || depth > MAX_DEPTH) return undefined
  const side = (part: ts.Expression): Part[] => {
    const at = inner(part, false)
    return partsOf(at, ctx, depth + 1) ?? [leaf(at, ctx)]
  }
  const parts = [...side(node.left), ...side(node.right)]
  return parts.some((part) => part?.string === true) ? parts : undefined
}

/** Whether `node` is what Electron's dialog answers, as `answer` names it, followed through the names that hold it. */
function answers (node: ts.Expression, ctx: NoteContext, answer: Answer, depth: number): boolean {
  const at = inner(node, true)
  if (depth > MAX_DEPTH) return false
  if (ts.isCallExpression(at)) return ANSWERS[answer].has(ctx.electronCalled(at) ?? '')
  if (answer === 'paths' && ts.isPropertyAccessExpression(at)) return at.name.text === 'filePaths' && answers(at.expression, ctx, 'withPaths', depth + 1)
  if (!ts.isIdentifier(at)) return false
  const declared = ctx.scopes.declarationOf(at)
  if (declared !== undefined && ts.isVariableDeclaration(declared)) return declared.initializer !== undefined && answers(declared.initializer, ctx, answer, depth + 1)
  return answer === 'paths' && declared !== undefined && taken(declared, 'filePaths', 'withPaths', ctx, depth)
}

/** Whether `declaration` is `key` taken out of an object that is the dialog's `answer`, as in `const { filePath } = await dialog.showSaveDialog()`. */
function taken (declaration: ts.Node, key: string, answer: Answer, ctx: NoteContext, depth: number): boolean {
  if (!ts.isBindingElement(declaration) || !ts.isObjectBindingPattern(declaration.parent)) return false
  const owner = declaration.parent.parent
  const name = declaration.propertyName === undefined ? (ts.isIdentifier(declaration.name) ? declaration.name.text : undefined) : keyOf(declaration.propertyName)
  return name === key && ts.isVariableDeclaration(owner) && owner.initializer !== undefined && answers(owner.initializer, ctx, answer, depth + 1)
}

/** Whether a name declared by `declaration` holds a picked path: an element of a list of them, or the save dialog's `filePath`. */
function pickedName (declaration: ts.Node, ctx: NoteContext, depth: number): boolean {
  const loop = ts.isVariableDeclaration(declaration) ? declaration.parent.parent : undefined
  if (loop !== undefined && ts.isForOfStatement(loop)) return answers(loop.expression, ctx, 'paths', depth + 1)
  if (taken(declaration, 'filePath', 'withPath', ctx, depth)) return true
  const owner = ts.isBindingElement(declaration) && ts.isArrayBindingPattern(declaration.parent) ? declaration.parent.parent : undefined
  return owner !== undefined && ts.isVariableDeclaration(owner) && owner.initializer !== undefined && answers(owner.initializer, ctx, 'paths', depth + 1)
}

/** The function the name `callee` stands for, when the file declares it and gives the name no other value: a function, or a variable that holds a function or an arrow function. */
function functionOf (callee: ts.Identifier, ctx: FoldContext): ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression | undefined {
  const declaration = ctx.scopes.declarationOf(callee)
  if (declaration === undefined || ctx.scopes.assignedAgain(declaration)) return undefined
  const found = ts.isFunctionDeclaration(declaration) ? declaration
    : ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined ? inner(declaration.initializer, false) : undefined
  if (found === undefined || !(ts.isFunctionDeclaration(found) || ts.isArrowFunction(found) || ts.isFunctionExpression(found))) return undefined
  return found.body === undefined || ('asteriskToken' in found && found.asteriskToken !== undefined) ? undefined : found
}

/** The expressions a function returns: its body when an arrow gives one, else the value of each `return` of its own code (not of a function inside it). */
function returnedBy (fn: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression): ts.Expression[] {
  if (fn.body === undefined) return []
  if (!ts.isBlock(fn.body)) return [fn.body]
  const found: ts.Expression[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isReturnStatement(node)) {
      if (node.expression !== undefined) found.push(node.expression)
    } else if (!ts.isFunctionLike(node) && !ts.isClassLike(node)) {
      ts.forEachChild(node, visit)
    }
  }
  ts.forEachChild(fn.body, visit)
  return found
}

/** What a call of a function of the file returns, as each `return` reads: a literal where it folds, else its note. Nothing for a function the file does not hold, or one that returns nothing. */
function returned (node: ts.CallExpression, ctx: NoteContext, depth: number): ArgNote | undefined {
  const callee = inner(node.expression, false)
  const fn = ts.isIdentifier(callee) ? functionOf(callee, ctx) : undefined
  if (fn === undefined) return undefined
  const found = returnedBy(fn)
  if (found.length === 0) return undefined
  if (found.length > MAX_RETURNS) return { returns: [{ note: null }] }
  return {
    returns: found.map((expression): Returned => {
      const value = folded(inner(expression, true), ctx)
      return value === undefined ? { note: noteOf(expression, ctx, depth + 1) ?? null } : { value }
    })
  }
}

/** Whether `node` is a call of `pathToFileURL`, called by its name or as a member of the module that holds it. */
function isFileUrl (node: ts.Expression): boolean {
  const at = inner(node, false)
  if (!ts.isCallExpression(at)) return false
  const callee = inner(at.expression, false)
  return (ts.isIdentifier(callee) && callee.text === 'pathToFileURL') || (ts.isPropertyAccessExpression(callee) && callee.name.text === 'pathToFileURL')
}

/** The address `pathToFileURL(path)` gives, or its `href` or `toString()`: a file's, which starts with `file:///`. */
function fileUrl (at: ts.Expression): ArgNote | undefined {
  const text = ts.isPropertyAccessExpression(at) ? at.name.text === 'href' && isFileUrl(at.expression)
    : ts.isCallExpression(at) && ts.isPropertyAccessExpression(at.expression) && ['toString', 'toJSON'].includes(at.expression.name.text) && isFileUrl(at.expression.expression)
  return isFileUrl(at) || text ? { head: 'file:///', built: true } : undefined
}

function call (node: ts.CallExpression, ctx: NoteContext, depth: number): ArgNote | undefined {
  const callee = inner(node.expression, false)
  if (ANSWERS.path.has(ctx.electronCalled(node) ?? '')) return { picked: true }
  if (ts.isIdentifier(callee)) return returned(node, ctx, depth)
  if (!ts.isPropertyAccessExpression(callee)) return undefined
  if (['join', 'concat'].includes(callee.name.text)) return { built: true }
  if (!ts.isIdentifier(callee.expression) || callee.expression.text !== 'Buffer' || !ALLOC.has(callee.name.text) || node.arguments[0] === undefined) return undefined
  const size = numberOf(node.arguments[0], ctx, 0)
  return size === undefined ? undefined : { size }
}

/** What there is to say of `node`, an argument that does not fold, or undefined when there is nothing. */
export function noteOf (node: ts.Expression, ctx: NoteContext, depth = 0): ArgNote | undefined {
  const at = inner(node, true)
  if (depth > MAX_DEPTH) return undefined
  if (ts.isArrowFunction(at) || ts.isFunctionExpression(at)) return { fn: true }
  const file = fileUrl(at)
  if (file !== undefined) return file
  const parts = partsOf(at, ctx, 0)
  if (parts !== undefined) {
    const hole = parts.indexOf(undefined)
    return hole === -1 ? undefined : { head: parts.slice(0, hole).map((part) => part?.text ?? '').join(''), built: true }
  }
  if (ts.isElementAccessExpression(at)) return answers(at.expression, ctx, 'paths', depth + 1) ? { picked: true } : undefined
  if (ts.isPropertyAccessExpression(at)) return at.name.text === 'filePath' && answers(at.expression, ctx, 'withPath', depth + 1) ? { picked: true } : undefined
  if (ts.isCallExpression(at)) return call(at, ctx, depth)
  if (ts.isNewExpression(at) && ts.isIdentifier(at.expression)) {
    if (at.expression.text === 'URL') return { built: true }
    const size = SIZED.has(at.expression.text) && at.arguments?.[0] !== undefined ? numberOf(at.arguments[0], ctx, 0) : undefined
    return size === undefined ? undefined : { size }
  }
  if (!ts.isIdentifier(at)) return undefined
  const declaration = ctx.scopes.declarationOf(at)
  if (declaration === undefined) return undefined
  if (ts.isFunctionDeclaration(declaration)) return { fn: true }
  if (ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined) return noteOf(declaration.initializer, ctx, depth + 1)
  return pickedName(declaration, ctx, depth) ? { picked: true } : undefined
}
