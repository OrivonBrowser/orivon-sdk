// The only changes a synced file undergoes: pure string functions, applied in
// the order the manifest lists them. A transform edits the text range of a
// module specifier the compiler's parser found and nothing else, so a comment,
// a string or a template literal that quotes one is left alone and the file
// differs from its source in those places only. A relative specifier is
// resolved against where the file sits in Orivon, never matched by its shape.
import { posix } from 'node:path'
import type { TransformName } from './manifest.ts'
import { moduleReferences } from './module-references.ts'
import type { ModuleReference } from './module-references.ts'

/** Where the file being transformed is: its path in Orivon, and the repository path it will be written to. */
export interface TransformContext {
  from: string
  to: string
}

type Literal = ModuleReference & { literal: { start: number, end: number } }

const CONTRACTS_INDEX = 'src/contracts/index.js'
const STANDARD_CODE = 'src/broker/policy/standard-code.js'
const STANDARD_CODE_HERE = 'packages/standards/src/standard-code.ts'
const POLICY_FOLDER = 'src/broker/policy'

function isRelative (specifier: string): boolean {
  return specifier.startsWith('./') || specifier.startsWith('../')
}

/** The Orivon path `specifier` names from the file `from`, or undefined when it is not a relative one. */
function resolvedIn (from: string, specifier: string): string | undefined {
  return isRelative(specifier) ? posix.normalize(posix.join(posix.dirname(from), specifier)) : undefined
}

function literals (text: string): Literal[] {
  return moduleReferences(text).filter((reference): reference is Literal => reference.literal !== undefined)
}

function applyEdits (text: string, edits: readonly { start: number, end: number, text: string }[]): string {
  return [...edits].sort((a, b) => b.start - a.start).reduce((current, edit) => `${current.slice(0, edit.start)}${edit.text}${current.slice(edit.end)}`, text)
}

/** `text` with each module specifier replaced by what `change` returns for it, quotes kept; undefined leaves it alone. */
function replaceSpecifiers (text: string, change: (reference: Literal) => string | undefined): string {
  const edits: { start: number, end: number, text: string }[] = []
  for (const reference of literals(text)) {
    const written = text.slice(reference.literal.start, reference.literal.end)
    const quote = written.charAt(0)
    // A specifier with an escape in it is not rewritten: the purity rule then names what is left.
    if (written.slice(1, -1) !== reference.specifier) continue
    const replacement = change(reference)
    if (replacement !== undefined && replacement !== reference.specifier) edits.push({ ...reference.literal, text: `${quote}${replacement}${quote}` })
  }
  return applyEdits(text, edits)
}

/** Every relative `'./x.js'` becomes the `.ts` spelling, in an import, an export from, a dynamic import and an import type alike. */
export function tsSpecifiers (text: string): string {
  return replaceSpecifiers(text, ({ specifier }) => (isRelative(specifier) && specifier.endsWith('.js') ? `${specifier.slice(0, -3)}.ts` : undefined))
}

/** A JSON import gains `with { type: 'json' }`, which Node requires; one that has it already is unchanged. */
export function jsonAttributes (text: string): string {
  const edits = literals(text)
    .filter((reference) => (reference.kind === 'import' || reference.kind === 'export') && reference.hasAttributes === false && reference.specifier.endsWith('.json'))
    .map((reference) => ({ start: reference.literal.end, end: reference.literal.end, text: " with { type: 'json' }" }))
  return applyEdits(text, edits)
}

/** Whatever specifier resolves to Orivon's contracts index, from any depth, names the package that holds those contracts here. Runs before `tsSpecifiers`. */
export function contractsPackage (text: string, context: TransformContext): string {
  return replaceSpecifiers(text, ({ specifier }) => (resolvedIn(context.from, specifier) === CONTRACTS_INDEX ? '@orivon/contracts' : undefined))
}

/** The standard-code grammar, which Orivon keeps in the broker's policy folder, sits beside its users here. Runs before `tsSpecifiers`. */
export function standardCodeSibling (text: string, context: TransformContext): string {
  return replaceSpecifiers(text, ({ specifier }) => {
    if (resolvedIn(context.from, specifier) !== STANDARD_CODE) return undefined
    const relative = posix.relative(`/${posix.dirname(context.to)}`, `/${STANDARD_CODE_HERE}`)
    return relative.startsWith('.') ? relative : `./${relative}`
  })
}

/**
 * A file of the broker's policy folder that a file of another folder imports sits beside it here: the policy files the
 * command line takes land together with the files that import them. Runs before `tsSpecifiers`.
 */
export function policySibling (text: string, context: TransformContext): string {
  return replaceSpecifiers(text, ({ specifier }) => {
    const target = resolvedIn(context.from, specifier)
    return target !== undefined && posix.dirname(target) === POLICY_FOLDER ? `./${posix.basename(target)}` : undefined
  })
}

export const TRANSFORMS: Record<TransformName, (text: string, context: TransformContext) => string> = { tsSpecifiers, jsonAttributes, contractsPackage, standardCodeSibling, policySibling }

export function applyTransforms (text: string, names: readonly TransformName[], context: TransformContext): string {
  return names.reduce((current, name) => TRANSFORMS[name](current, context), text)
}
