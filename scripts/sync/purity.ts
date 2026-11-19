// What a copied file may import. The package a file lands in has to stand on
// its own, so every module it names must be a `.ts` or `.json` inside that
// package, or `@orivon/contracts` for any package but contracts itself.
import { dirname, posix } from 'node:path'

export const PURITY_ADVICE = 'the fix belongs to the Orivon side; never edit a synced file here'

export interface SpecifierUse {
  specifier: string
  line: number
}

export interface Violation extends SpecifierUse {
  file: string
  why: string
}

type Token = { kind: 'word' | 'string' | 'punct', value: string, line: number }

// Words, strings and single punctuation marks; comments and template literals
// are dropped. A string ends at a newline, so a quote inside a regular
// expression costs one line, never the rest of the file.
function tokenize (text: string): Token[] {
  const tokens: Token[] = []
  let line = 1
  let at = 0
  while (at < text.length) {
    const char = text.charAt(at)
    const next = text.charAt(at + 1)
    if (char === '\n') {
      line += 1
      at += 1
    } else if (/\s/.test(char)) {
      at += 1
    } else if (char === '/' && next === '/') {
      while (at < text.length && text.charAt(at) !== '\n') at += 1
    } else if (char === '/' && next === '*') {
      const end = text.indexOf('*/', at + 2)
      const stop = end === -1 ? text.length : end + 2
      line += text.slice(at, stop).split('\n').length - 1
      at = stop
    } else if (char === '\'' || char === '"') {
      let end = at + 1
      while (end < text.length && text.charAt(end) !== char && text.charAt(end) !== '\n') end += text.charAt(end) === '\\' ? 2 : 1
      tokens.push({ kind: 'string', value: text.slice(at + 1, end), line })
      at = text.charAt(end) === char ? end + 1 : end
    } else if (char === '`') {
      let end = at + 1
      while (end < text.length && text.charAt(end) !== '`') end += text.charAt(end) === '\\' ? 2 : 1
      line += text.slice(at, end).split('\n').length - 1
      tokens.push({ kind: 'punct', value: '`', line })
      at = end + 1
    } else if (/[A-Za-z_$]/.test(char)) {
      let end = at + 1
      while (end < text.length && /[\w$]/.test(text.charAt(end))) end += 1
      tokens.push({ kind: 'word', value: text.slice(at, end), line })
      at = end
    } else {
      tokens.push({ kind: 'punct', value: char, line })
      at += 1
    }
  }
  return tokens
}

/**
 * Every module a source text names: `from 'x'` of an import or export,
 * `import 'x'`, `import('x')` and `require('x')`. A dynamic import or require
 * whose argument is not a plain string is reported as `<computed>`.
 */
export function specifiersOf (text: string): SpecifierUse[] {
  const tokens = tokenize(text)
  const found: SpecifierUse[] = []
  tokens.forEach((token, index) => {
    const before = tokens[index - 1]
    const next = tokens[index + 1]
    if (token.kind !== 'word' || next === undefined || before?.value === '.') return
    if ((token.value === 'from' || token.value === 'import') && next.kind === 'string') {
      found.push({ specifier: next.value, line: next.line })
    } else if ((token.value === 'import' || token.value === 'require') && next.value === '(') {
      const argument = tokens[index + 2]
      found.push({ specifier: argument?.kind === 'string' ? argument.value : '<computed>', line: token.line })
    }
  })
  return found
}

/** Why `specifier` is not allowed in `file` of workspace `pkg`, or undefined when it is. */
export function whyNotAllowed (file: string, specifier: string, pkg: string): string | undefined {
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const target = posix.normalize(posix.join(dirname(file), specifier))
    if (!target.startsWith(`packages/${pkg}/`)) return `leaves packages/${pkg}/`
    if (!target.endsWith('.ts') && !target.endsWith('.json')) return 'is not a .ts or .json file'
    return undefined
  }
  if (specifier === '@orivon/contracts') {
    return pkg === 'contracts' ? 'is the package itself: contracts names only its own siblings' : undefined
  }
  return specifier === '<computed>'
    ? 'is a computed module name'
    : 'is a module outside the package (a node: module, a third-party package or another @orivon package)'
}

/** Every import or export of `text`, the content of `file` (a repository path), that its package may not have. */
export function purityViolations (file: string, text: string, pkg: string): Violation[] {
  const violations: Violation[] = []
  for (const use of specifiersOf(text)) {
    const why = whyNotAllowed(file, use.specifier, pkg)
    if (why !== undefined) violations.push({ file, ...use, why })
  }
  return violations
}

export function describeViolation (violation: Violation): string {
  return `${violation.file}:${String(violation.line)}: imports "${violation.specifier}", which ${violation.why}`
}

/** True for a path the purity rule reads: source code, not a snapshot or a WIT file. */
export function isCodeFile (file: string): boolean {
  return /\.(?:ts|mts|cts|js|mjs|cjs)$/.test(file)
}
