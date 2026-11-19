// The browser gives a page `window.orivon` and an integration's host document
// `window.orivonIntegration`; packages/contracts/globals.d.ts, the one file
// written by hand there, declares them. This keeps it equal to what the synced
// contracts say: every `window.<name>` they use is declared, and every type
// the declaration names is one the contracts export.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isInvokedDirectly, report, rootFromArgv, walk } from './lib.ts'
import type { Problem } from './lib.ts'

const CONTRACTS = 'packages/contracts'
const GLOBALS = `${CONTRACTS}/globals.d.ts`
const SURFACE = `${CONTRACTS}/surface.txt`

/** Names the contracts write as `window.<name>` that the DOM itself defines. */
export const DOM_OWN: Readonly<Record<string, string>> = {
  open: 'window.open is the DOM method, quoted where the contracts describe how a tab was opened',
  opener: 'window.opener is the DOM property, quoted where the contracts describe a grant'
}

/** Names the contracts write as `window.<name>` that another standard defines. */
export const THIRD_PARTY: Readonly<Record<string, string>> = {
  nostr: 'window.nostr is the NIP-07 provider of the Nostr standard, which the contracts mention but do not define'
}

const WINDOW_TOKEN = /\bwindow\.([A-Za-z_$][\w$]*)/g

/** The `window.<name>` names in a text, as a map to the number of times each appears. */
export function windowNames (text: string): Map<string, number> {
  const names = new Map<string, number>()
  for (const match of text.matchAll(WINDOW_TOKEN)) names.set(match[1] as string, (names.get(match[1] as string) ?? 0) + 1)
  return names
}

/** The member names of `interface Window { ... }` in a declaration file, or undefined when it has none. */
export function declaredOnWindow (declarations: string): string[] | undefined {
  const open = /\binterface\s+Window\s*\{/.exec(declarations)
  if (open === null) return undefined
  let depth = 1
  let top = ''
  for (let at = open.index + open[0].length; at < declarations.length && depth > 0; at += 1) {
    const char = declarations.charAt(at)
    if (char === '{') depth += 1
    else if (char === '}') depth -= 1
    else if (depth === 1) top += char
  }
  return [...top.matchAll(/(?:^|[\n;])\s*(?:readonly\s+)?([A-Za-z_$][\w$]*)\??\s*[:(]/g)].map((match) => match[1] as string)
}

/** The names the declaration file imports from the synced sources. */
export function importedTypes (declarations: string): string[] {
  const names: string[] = []
  for (const match of declarations.matchAll(/import\s+type\s*\{([^}]*)\}\s*from\s*['"]\.\/src\/[^'"]*['"]/g)) {
    for (const part of (match[1] as string).split(',')) {
      const name = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]?.trim()
      if (name !== undefined && name !== '') names.push(name)
    }
  }
  return names
}

export async function checkAmbient (root: string): Promise<Problem[]> {
  const problems: Problem[] = []
  const used = new Map<string, string>()
  for (const file of (await walk(join(root, CONTRACTS, 'src'))).filter((name) => name.endsWith('.ts') && !name.includes('/'))) {
    const text = await readFile(join(root, CONTRACTS, 'src', file), 'utf8')
    for (const name of windowNames(text).keys()) if (!used.has(name)) used.set(name, `${CONTRACTS}/src/${file}`)
  }
  for (const name of [...Object.keys(DOM_OWN), ...Object.keys(THIRD_PARTY)]) used.delete(name)

  const declarations = await readFile(join(root, GLOBALS), 'utf8').catch(() => undefined)
  if (declarations === undefined) return [{ file: GLOBALS, what: 'is missing: it declares window.orivon and window.orivonIntegration for TypeScript' }]
  const declared = declaredOnWindow(declarations)
  if (declared === undefined) return [{ file: GLOBALS, what: 'declares no `interface Window`' }]
  for (const [name, file] of used) {
    if (!declared.includes(name)) problems.push({ file: GLOBALS, what: `does not declare Window.${name}, which ${file} names as window.${name}` })
  }
  for (const name of declared) {
    if (!used.has(name)) problems.push({ file: GLOBALS, what: `declares Window.${name}, which no synced contract names as window.${name}: remove it` })
  }

  const surface = await readFile(join(root, SURFACE), 'utf8').catch(() => undefined)
  const types = importedTypes(declarations)
  if (types.length === 0) problems.push({ file: GLOBALS, what: 'names no type imported from ./src/: the globals would be untyped' })
  for (const name of types) {
    if (surface === undefined || !new RegExp(`^export (?:interface|type) ${name}\\b`, 'm').test(surface)) {
      problems.push({ file: GLOBALS, what: `names ${name}, which ${SURFACE} does not export as an interface or a type` })
    }
  }
  return problems
}

if (isInvokedDirectly(import.meta.url)) report('check:ambient', await checkAmbient(rootFromArgv()))
