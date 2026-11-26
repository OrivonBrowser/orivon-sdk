// A validator for the part of JSON Schema that gen-manifest-schema.ts writes, so the generated schema is held to manifests
// in the tests without a dependency: `type`, `const`, `enum`, `properties`, `required`, `additionalProperties` (false or a
// schema), `items`, `anyOf` and `$ref` into `$defs`. A keyword outside that list throws, so the validator never passes
// a schema it did not read.
import type { Schema } from './ts-schema.ts'

const READ = new Set(['type', 'const', 'enum', 'properties', 'required', 'additionalProperties', 'items', 'anyOf', '$ref'])
const NOTES = new Set(['$schema', 'title', 'description', '$defs'])

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const KINDS: Record<string, (value: unknown) => boolean> = {
  object: isRecord,
  array: Array.isArray,
  string: (value) => typeof value === 'string',
  number: (value) => typeof value === 'number',
  boolean: (value) => typeof value === 'boolean'
}

function target (root: Schema, ref: string): Schema {
  const name = /^#\/\$defs\/(.+)$/.exec(ref)?.[1]
  const found = name === undefined ? undefined : (root['$defs'] as Record<string, Schema> | undefined)?.[name]
  if (found === undefined) throw new Error(`the reference ${ref} names no definition`)
  return found
}

function check (schema: Schema, root: Schema, value: unknown, at: string): string[] {
  for (const keyword of Object.keys(schema)) if (!READ.has(keyword) && !NOTES.has(keyword)) throw new Error(`the keyword ${keyword} is not one the validator reads`)
  if (typeof schema['$ref'] === 'string') return check(target(root, schema['$ref']), root, value, at)
  const found: string[] = []
  if ('const' in schema && JSON.stringify(schema['const']) !== JSON.stringify(value)) found.push(`${at} must be ${JSON.stringify(schema['const'])}`)
  if (Array.isArray(schema['enum']) && !schema['enum'].includes(value)) found.push(`${at} must be one of ${JSON.stringify(schema['enum'])}`)
  if (typeof schema['type'] === 'string') {
    const kind = KINDS[schema['type']]
    if (kind === undefined) throw new Error(`the type ${schema['type']} is not one the validator reads`)
    if (!kind(value)) return [...found, `${at} must be ${schema['type']}`]
  }
  if (Array.isArray(schema['anyOf']) && !(schema['anyOf'] as Schema[]).some((option) => check(option, root, value, at).length === 0)) found.push(`${at} matches none of ${String(schema['anyOf'].length)} alternatives`)
  if (isRecord(value)) {
    const properties = (schema['properties'] ?? {}) as Record<string, Schema>
    for (const key of (schema['required'] ?? []) as string[]) if (!(key in value)) found.push(`${at}.${key} is required`)
    for (const [key, inner] of Object.entries(value)) {
      const property = properties[key]
      if (property !== undefined) found.push(...check(property, root, inner, `${at}.${key}`))
      else if (schema['additionalProperties'] === false) found.push(`${at}.${key} is not allowed`)
      else if (isRecord(schema['additionalProperties'])) found.push(...check(schema['additionalProperties'], root, inner, `${at}.${key}`))
    }
  }
  if (Array.isArray(value) && isRecord(schema['items'])) value.forEach((entry: unknown, index) => found.push(...check(schema['items'] as Schema, root, entry, `${at}[${String(index)}]`)))
  return found
}

/** What `value` gets wrong against `schema`, one sentence each with the place; empty when it fits. */
export function schemaProblems (schema: Schema, value: unknown): string[] {
  return check(schema, schema, value, '$')
}
