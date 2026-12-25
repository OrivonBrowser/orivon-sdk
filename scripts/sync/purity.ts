// What a copied file may import. The package a file lands in has to stand on
// its own, so every module it names must be a `.ts` or `.json` inside that
// package, or `orivon-contracts` for any package but contracts itself.
import { dirname, posix } from 'node:path'
import { moduleReferences } from './module-references.ts'

export const PURITY_ADVICE = 'the fix belongs to the Orivon side; never edit a synced file here'

export interface SpecifierUse {
  specifier: string
  line: number
}

export interface Violation extends SpecifierUse {
  file: string
  why: string
}

/**
 * Every module a source text names, as the compiler's parser reads it: `import` and `export ... from` (type-only too),
 * `import x = require()`, `import()`, `require()`, an import type, and the `path` and `types` directives of a
 * triple-slash reference. A dynamic import or require whose argument is not a plain string is reported as
 * `<computed>`; a `path` directive is a path relative to the file, so it is reported with its `./`.
 */
export function specifiersOf (text: string, file = 'source.ts'): SpecifierUse[] {
  return moduleReferences(text, file).map(({ specifier, line, kind }) => ({
    specifier: kind === 'reference-path' && !specifier.startsWith('.') && !specifier.startsWith('/') ? `./${specifier}` : specifier,
    line
  }))
}

const PLAIN_JAVASCRIPT = /\.(?:js|mjs|cjs)$/

/**
 * Why `specifier` is not allowed in `file` of workspace `pkg`, or undefined when it is. A plain JavaScript file (the Store
 * site's listing reader) may import only a `.js` file beside it; a TypeScript file a `.ts` or `.json` file of its package, or
 * `orivon-contracts`.
 */
export function whyNotAllowed (file: string, specifier: string, pkg: string): string | undefined {
  const plain = PLAIN_JAVASCRIPT.test(file)
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const target = posix.normalize(posix.join(dirname(file), specifier))
    if (!target.startsWith(`packages/${pkg}/`)) return `leaves packages/${pkg}/`
    if (plain) return dirname(target) === dirname(file) && target.endsWith('.js') ? undefined : 'is not a .js file beside the importing one'
    if (!target.endsWith('.ts') && !target.endsWith('.json')) return 'is not a .ts or .json file'
    return undefined
  }
  if (specifier === 'orivon-contracts' && !plain) {
    return pkg === 'contracts' ? 'is the package itself: contracts names only its own siblings' : undefined
  }
  return specifier === '<computed>'
    ? 'is a computed module name'
    : 'is a module outside the package (a node: module, a third-party package or another package of the SDK)'
}

/** Every import or export of `text`, the content of `file` (a repository path), that its package may not have. */
export function purityViolations (file: string, text: string, pkg: string): Violation[] {
  const violations: Violation[] = []
  for (const use of specifiersOf(text, file)) {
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
