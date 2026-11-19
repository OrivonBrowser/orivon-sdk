// The structural half of a check, driven by the compatibility table and nothing typed here: which members a manifest
// root and an integration of each type may carry, which are required, and which hold one of a list of words.
import { nameOf, propertiesOf } from './compat.ts'
import type { CompatEntry, ShapeProperty } from './compat.ts'
import { problem, warning } from './findings.ts'
import type { Finding } from './findings.ts'
import type { Context, EntryContext } from './rules/context.ts'
import { MANIFEST_PATH } from './site.ts'
import * as words from './words.ts'

/** The members a manifest root may carry in `entry`. */
const rootKeys = (entry: CompatEntry): string[] => entry.manifestShape.root.map((property) => property.name)

function unionFindings (path: string, property: ShapeProperty, value: unknown): Finding[] {
  const allowed = property.values
  if (allowed === undefined || property.name === 'type') return []
  if (Array.isArray(value)) {
    return value.flatMap((item: unknown, index) => (typeof item === 'string' && allowed.includes(item) ? [] : [problem(MANIFEST_PATH, words.mustBeOneOf(`${path}[${String(index)}]`, allowed, item))]))
  }
  return typeof value === 'string' && allowed.includes(value) ? [] : [problem(MANIFEST_PATH, words.mustBeOneOf(path, allowed, value))]
}

/** What the root of a manifest gets wrong against the members of the targeted Orivon: a missing member, a word outside a list, a field it ignores. */
export function rootShapeRule (ctx: Context): Finding[] {
  const found: Finding[] = []
  const known = rootKeys(ctx.target)
  for (const key of Object.keys(ctx.manifest)) if (!known.includes(key)) found.push(warning(MANIFEST_PATH, words.unknownRootField(key, nameOf(ctx.target))))
  for (const property of ctx.target.manifestShape.root) {
    const value = ctx.manifest[property.name]
    if (value === undefined) {
      if (property.required) found.push(problem(MANIFEST_PATH, words.required(property.name)))
    } else {
      found.push(...unionFindings(property.name, property, value))
    }
  }
  return found
}

function knownToOthers (ctx: Context, type: string, key: string): boolean {
  return ctx.entries.some((entry) => entry !== ctx.target && (propertiesOf(entry, type) ?? []).some((property) => property.name === key))
}

/** The type of an entry as written, with the finding when no integration of that type runs on the target. */
export function typeOf (ctx: Context, at: string, raw: Record<string, unknown>): { type: string | undefined, found: Finding[] } {
  const written = raw['type']
  if (typeof written !== 'string') return { type: undefined, found: [problem(MANIFEST_PATH, words.typeMissing(at, written))] }
  if (ctx.target.integrationTypes.includes(written)) return { type: written, found: [] }
  const everywhere = ctx.entries.some((entry) => entry.integrationTypes.includes(written))
  const known = [...new Set(ctx.entries.flatMap((entry) => entry.integrationTypes))]
  return { type: undefined, found: [problem(MANIFEST_PATH, everywhere ? words.typeUnknownToTarget(at, written, nameOf(ctx.target)) : words.typeUnknownEverywhere(at, written, known))] }
}

/** What an integration gets wrong against the members of its type: a field nobody knows, one only another Orivon knows, a missing member, a word outside a list. */
export function entryShapeRule (ec: EntryContext): Finding[] {
  const { ctx, at, raw, type } = ec
  const properties = type === undefined ? undefined : propertiesOf(ctx.target, type)
  if (type === undefined || properties === undefined) return []
  const found: Finding[] = []
  const known = properties.map((property) => property.name)
  for (const key of Object.keys(raw)) {
    if (known.includes(key)) continue
    found.push(knownToOthers(ctx, type, key) ? warning(MANIFEST_PATH, words.fieldNewerThanTarget(at, key, nameOf(ctx.target))) : problem(MANIFEST_PATH, words.unknownField(at, key)))
  }
  for (const property of properties) {
    const value = raw[property.name]
    if (value === undefined) {
      if (property.required) found.push(problem(MANIFEST_PATH, words.required(`${at}.${property.name}`)))
    } else {
      found.push(...unionFindings(`${at}.${property.name}`, property, value))
    }
  }
  return found
}
