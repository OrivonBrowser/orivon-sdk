// The only changes a synced file undergoes: pure string functions, applied in
// the order the manifest lists them. A transform touches a module specifier in
// an import or export statement and nothing else, so a comment that quotes one
// is left alone and the file differs from its source in those places only.
import type { TransformName } from './manifest.ts'

// A statement that names a module opens a line with `import`, `export` or the
// `}` that closes a multi-line list; the lazy gap reaches its `from` clause and
// stops at a comment, so a trailing `// from './x.js'` is not a statement.
const FROM_CLAUSE = String.raw`^(\s*(?:import|export|\})(?:(?!\/[/*])[^'"\n])*?\bfrom\s*)`
const RELATIVE_JS = new RegExp(String.raw`${FROM_CLAUSE}(['"])(\.\.?/[^'"\n]*)\.js\2`, 'gm')
const JSON_FROM = new RegExp(String.raw`${FROM_CLAUSE}(['"])([^'"\n]*\.json)\2(?![ \t]*with\b)`, 'gm')
const JSON_SIDE_EFFECT = /^(\s*import\s*)(['"])([^'"\n]*\.json)\2(?![ \t]*with\b)/gm

/** `from './x.js'` and `from './sub/x.js'` become the `.ts` spelling, in `import` and `export ... from` alike. */
export function tsSpecifiers (text: string): string {
  return text.replace(RELATIVE_JS, (_all, head: string, quote: string, path: string) => `${head}${quote}${path}.ts${quote}`)
}

/** A JSON import gains `with { type: 'json' }`, which Node requires; one that has it already is unchanged. */
export function jsonAttributes (text: string): string {
  const attach = (_all: string, head: string, quote: string, path: string): string => `${head}${quote}${path}${quote} with { type: 'json' }`
  return text.replace(JSON_FROM, attach).replace(JSON_SIDE_EFFECT, attach)
}

export const TRANSFORMS: Record<TransformName, (text: string) => string> = { tsSpecifiers, jsonAttributes }

export function applyTransforms (text: string, names: readonly TransformName[]): string {
  return names.reduce((current, name) => TRANSFORMS[name](current), text)
}
