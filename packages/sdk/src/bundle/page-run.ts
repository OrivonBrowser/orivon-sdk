// The scripts of a page that run one after another, which `build` puts into one file instead of one file each: a browser waits for each
// `<script src>` of a page in turn, and a page of a framework that writes its data in many small scripts (Next.js writes a dozen) waits that many times.
//
// What may be taken into the file of the run, and what may stand between its scripts, is what leaves every order a page depends on as it was:
//   - A script is of the run when it only runs expressions: no declaration (a function, a `let`, a `const`, a `var` or a class would be hoisted to the top
//     of the file, or clash with the name another script declares), no directive (`"use strict"` would cover the scripts after it), no module (its scope
//     is its own), and nothing that reads the place of the script in the page (`document.currentScript`, `document.write`, the list of the page's scripts,
//     a search for a script element), since the scripts after the first are no longer written where they were. Its text must also compile in a block.
//   - Between two scripts of a run, whitespace and comments only, and scripts that a page does not place in order: one with `async`, `defer`, or
//     `type="module"`, which a browser runs when it has the file, never at the place in the page. A script that loads before the next one, a style sheet,
//     an element, text and a block of data end the run: what the later script reads or waits for is there. A script that is no part of a run (a module that
//     is moved, a script that cannot be of one) ends the run, except a module, which a browser runs after the page.
//   - Each script of the file stands in a block of its own, and an error it throws is reported as the browser reports one that no code catches
//     (`reportError`), so the script after it runs as it did, in a file of its own.
//   - The tag of a script after the first in its run is gone, and the first one keeps its attributes; a script after the first has none a page
//     could look for (`id`, `class`, `data-...`): `async`, `defer`, `integrity` and `nonce`, which moving a script takes off its tag anyway, and a classic `type`.
// The file is named by its text, so a page that has the same scripts as another has the same file.
import { createRequire } from 'node:module'
import { Script } from 'node:vm'
import { walk } from '../detect/walk.ts'
import type TypeScript from 'typescript'
import type { PageElement, Span } from './page-read.ts'

type Ts = typeof TypeScript
let loaded: Ts | undefined
/** TypeScript's parser, loaded when a page first holds a script to read: a command that fits no page does not pay for it, nor does the reading of a project's permissions. */
const typescript = (): Ts => (loaded ??= createRequire(import.meta.url)('typescript') as Ts)

/** A script of a page that moves to a file: where it stands, and the text of its code. */
export interface MovedScript {
  element: PageElement
  open: Span
  close: Span
  body: string
  kind: 'classic' | 'module'
}

/** What goes into one file: the scripts of a run, in the order of the page, and the text of the file. */
export interface ScriptFile {
  members: MovedScript[]
  text: string
}

/** What stands between two scripts of a run: whitespace and comments. */
const BETWEEN = /^(?:[\t\n\f\r ]|<!--(?:(?!-->)[^])*-->)*$/
/** The attributes a script of a run may have, other than the first: those moving it takes off its tag, and a classic type. */
const LATER = new Set(['type', 'language', 'async', 'defer', 'integrity', 'nonce'])
/** The members of a node that read where a script stands: its own element, a write at the place of its tag, and the list of the page's scripts. */
const PLACES = new Set(['currentScript', 'write', 'writeln', 'scripts'])
/** The searches that find a script element when asked for `script`. */
const SEARCHES = new Set(['getElementsByTagName', 'querySelector', 'querySelectorAll'])

const compiles = (text: string): boolean => {
  try {
    new Script(text)
    return true
  } catch {
    return false
  }
}

/** Whether a node, or a node below it, reads where its script stands. */
function readsPlace (ts: Ts, root: TypeScript.Node): boolean {
  let found = false
  walk(root, (node) => {
    found = isPlace(ts, node)
    return found ? 'stop' : undefined
  })
  return found
}

/** Whether `node` itself reads where its script stands. A string only holds a word: a page's data names `document.write` in its text, and that reads nothing. */
function isPlace (ts: Ts, node: TypeScript.Node): boolean {
  if (ts.isPropertyAccessExpression(node) && PLACES.has(node.name.text)) return true
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) && PLACES.has(node.argumentExpression.text)) return true
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && SEARCHES.has(node.expression.name.text)) {
    const [first] = node.arguments
    if (first !== undefined && ts.isStringLiteralLike(first) && /script/i.test(first.text)) return true
  }
  return false
}

/**
 * Whether the code of a classic script may stand in a file with others: it compiles, only runs expressions, and reads nothing of its place. Code nested deeper than the
 * parser's stack reads is not read: its script is a file of its own.
 */
function onlyRuns (body: string): boolean {
  if (!compiles(body)) return false
  const ts = typescript()
  try {
    const code = ts.createSourceFile('script.js', body, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS)
    const expressions = code.statements.every((statement) => ts.isEmptyStatement(statement) || (ts.isExpressionStatement(statement) && !ts.isStringLiteralLike(statement.expression)))
    return expressions && !readsPlace(ts, code)
  } catch (error) {
    if (error instanceof RangeError) return false
    throw error
  }
}

/** The text of the file for `bodies`: each in a block of its own, an error reported and not thrown into the next. */
export const runText = (bodies: readonly string[]): string => bodies.map((body) => `try {\n${body}\n} catch (error) {\n  reportError(error)\n}`).join('\n')

/** Whether a page's script, which is no script of a run, still lets those around it be one: a browser runs it after the page, not at its place. */
function setsNoOrder (element: PageElement): boolean {
  if (!element.html || element.name !== 'script' || element.close === undefined || element.attrs.has('nomodule')) return false
  return element.attrs.get('type')?.trim().toLowerCase() === 'module' || (element.attrs.has('src') && (element.attrs.has('async') || element.attrs.has('defer')))
}

/**
 * The files for the scripts a page moves, in the order of the page: one for each run of the scripts that only run expressions, and one for each of the others. `elements` are the
 * page's, in document order, and `moved` the scripts among them that move to a file.
 */
export function scriptFiles (source: string, elements: readonly PageElement[], moved: readonly MovedScript[]): ScriptFile[] {
  const movedAt = new Map(moved.map((script) => [script.element, script]))
  const files: ScriptFile[] = []
  let run: MovedScript[] = []
  let end = 0
  const finish = (): void => {
    const text = runText(run.map((script) => script.body))
    if (run.length < 2 || !compiles(text)) files.push(...run.map((script) => ({ members: [script], text: script.body })))
    else files.push({ members: run, text })
    run = []
  }
  for (const element of elements) {
    const open = element.open
    if (open === undefined) continue
    if (run.length > 0 && !BETWEEN.test(source.slice(end, open.start))) finish()
    const script = movedAt.get(element)
    if (script === undefined) {
      if (run.length > 0 && setsNoOrder(element)) end = element.close?.end ?? end
      else finish()
    } else if (script.kind === 'module') {
      files.push({ members: [script], text: script.body })
      end = script.close.end
    } else if (!onlyRuns(script.body)) {
      finish()
      files.push({ members: [script], text: script.body })
    } else {
      if (run.length > 0 && ![...element.attrs.keys()].every((name) => LATER.has(name))) finish()
      run.push(script)
      end = script.close.end
    }
  }
  finish()
  return files.sort((left, right) => (left.members[0]?.open.start ?? 0) - (right.members[0]?.open.start ?? 0))
}
