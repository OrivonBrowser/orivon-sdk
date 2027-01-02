// The copy of a `package.json` that is packed in its place. A project's file holds how the app is built and published, passwords
// and tokens among it, and anybody can read a site. The copy keeps the members an installed app has, and those the app's code
// reads by name.
import ts from 'typescript'
import { walk } from '../detect/walk.ts'

const KEPT = ['name', 'productName', 'version', 'description', 'main', 'type', 'author', 'homepage', 'license', 'repository', 'bugs', 'dependencies', 'engines', 'keywords']
/** A member named for a secret is left out wherever it stands in what is kept because the code reads it. */
const SECRET = /pass(?:word|wd|phrase)|secret|token|credential|private.?key|api.?key|certificate|^(?:auth|key|password)$/i
/** What a URL holds before its host: a token is written there. */
const USERINFO = /(?<=:\/\/)[^/@\s]+@/g

function scrubbed (value: unknown, named: boolean): unknown {
  if (typeof value === 'string') return value.replace(USERINFO, '')
  if (Array.isArray(value)) return value.map((entry) => scrubbed(entry, named))
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(Object.entries(value).filter(([key]) => !named || !SECRET.test(key)).map(([key, held]) => [key, scrubbed(held, named)]))
}

/** The copy of the `package.json` of `text` with the members `read` besides those kept, and the names left out; undefined for what is no object. */
export function packageCopy (text: string, read: readonly string[]): { text: string, left: string[] } | undefined {
  let held: unknown
  try {
    held = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    return undefined
  }
  if (typeof held !== 'object' || held === null || Array.isArray(held)) return undefined
  const entries = Object.entries(held)
  const keeps = (key: string): boolean => KEPT.includes(key) || (read.includes(key) && !SECRET.test(key))
  const copy = Object.fromEntries(entries.filter(([key]) => keeps(key)).map(([key, value]) => [key, scrubbed(value, !KEPT.includes(key))]))
  return { text: `${JSON.stringify(copy, null, 2)}\n`, left: entries.map(([key]) => key).filter((key) => !keeps(key)) }
}

const nameOf = (node: ts.Node): string | undefined =>
  ts.isPropertyAccessExpression(node) ? node.name.text : ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : undefined

const bound = (pattern: ts.ObjectBindingPattern): string[] => pattern.elements.flatMap((element) => {
  const name = element.propertyName ?? element.name
  return ts.isIdentifier(name) || ts.isStringLiteralLike(name) ? [name.text] : []
})

/** The members the code takes by name from what the call `read` reads, through `JSON.parse` and a variable of its own file. */
export function membersRead (read: ts.Node): string[] {
  let at = read
  while (at.parent !== undefined) {
    const parent = at.parent
    const parsed = ts.isCallExpression(parent) && parent.expression.getText() === 'JSON.parse'
    if (!parsed && !ts.isAwaitExpression(parent) && !ts.isParenthesizedExpression(parent) && !ts.isAsExpression(parent)) break
    at = parent
  }
  const parent = at.parent
  const direct = nameOf(parent)
  if (direct !== undefined) return [direct]
  if (!ts.isVariableDeclaration(parent)) return []
  if (ts.isObjectBindingPattern(parent.name)) return bound(parent.name)
  if (!ts.isIdentifier(parent.name)) return []
  const held = parent.name.text
  const found: string[] = []
  // The name itself is compared, not a node's text, which for a long chain is the whole chain at each of its links.
  const isHeld = (node: ts.Expression | undefined): boolean => node !== undefined && ts.isIdentifier(node) && node.text === held
  walk(read.getSourceFile(), (node) => {
    const name = nameOf(node)
    if (name !== undefined && isHeld((node as ts.PropertyAccessExpression).expression)) found.push(name)
    if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && isHeld(node.initializer)) found.push(...bound(node.name))
  })
  return found
}
