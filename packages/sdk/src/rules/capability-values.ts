// The value of each key of `capabilities`, held to the shape the manifest schema of the contracts gives it: the browser
// refuses the whole manifest for one value of another shape (`"fs": true` where it reads an object), and only says so when
// it loads the site. The schema does not say what the reader also refuses, which is held here: an empty list, a block that
// declares nothing, a number that is no whole number. Unknown keys are `capabilities.ts`'s.
import schema from 'orivon-contracts/manifest.schema.json' with { type: 'json' }
import { isFields, problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { JsonPath } from '../json-position.ts'
import * as words from '../words.ts'

interface Schema {
  $ref?: string
  type?: string
  const?: unknown
  properties?: Record<string, Schema>
  items?: Schema
  required?: string[]
}

const DEFS = (schema as unknown as { $defs: Record<string, Schema> }).$defs

/** Blocks that are refused when they name nothing, each with what may be written in one. */
const DECLARES_NOTHING: Readonly<Record<string, string>> = { media: '"camera": true', devices: '"hid": [...]' }
/** Numbers that are budgets, which start at 1; any other number starts at 0. */
const POSITIVE = new Set(['quotaBytes', 'concurrentSockets', 'openFiles', 'programs', 'threads', 'sharedMemoryBytes'])
const SCOPED = new Set(['listen', 'bind'])

const resolved = (node: Schema): Schema => (node.$ref === undefined ? node : resolved(DEFS[node.$ref.slice('#/$defs/'.length)] ?? {}))

export function capabilityValues (capabilities: unknown, root: string, base: JsonPath, place: (path: JsonPath) => string): Finding[] {
  const found: Finding[] = []
  const wrong = (path: JsonPath, what: string): void => { found.push(problem(place([...base, ...path]), what)) }
  const walk = (value: unknown, node: Schema, path: JsonPath): void => {
    const at = `${root}${path.map((part) => (typeof part === 'number' ? `[${String(part)}]` : `.${part}`)).join('')}`
    const key = String(path.at(-1))
    const held = resolved(node)
    if (held.const !== undefined) {
      if (value !== held.const) wrong(path, words.capabilityValue(at, value, `write ${JSON.stringify(held.const)}, or leave the key out`))
    } else if (held.type === 'object') {
      const example = DECLARES_NOTHING[key]
      const right = held.required !== undefined ? `write an object with ${held.required.join(' and ')}` : example !== undefined ? `write { ${example} }, or leave the key out` : SCOPED.has(key) ? 'write { "local": [...] }, { "network": [...] } or both' : `write ${JSON.stringify(key)}: {}`
      if (!isFields(value)) return wrong(path, words.capabilityValue(at, value, right))
      if (path.length > 0 && Object.keys(value).length === 0 && (example !== undefined || SCOPED.has(key) || held.required !== undefined)) return wrong(path, words.capabilityValue(at, value, right))
      for (const name of held.required ?? []) if (value[name] === undefined) wrong(path, words.capabilityValue(at, value, right))
      for (const [name, inside] of Object.entries(value)) {
        const below = held.properties?.[name]
        if (below !== undefined) walk(inside, below, [...path, name])
      }
    } else if (held.type === 'array') {
      if (!Array.isArray(value) || value.length === 0) return wrong(path, words.capabilityValue(at, value, 'write a list with at least one entry, or leave the key out'))
      value.forEach((item: unknown, index) => { walk(item, held.items ?? {}, [...path, index]) })
    } else if (held.type === 'string') {
      if (typeof value !== 'string') wrong(path, words.capabilityValue(at, value, 'write a string'))
    } else if (held.type === 'number') {
      const least = POSITIVE.has(key) ? 1 : 0
      if (!Number.isSafeInteger(value) || (value as number) < least) wrong(path, words.capabilityValue(at, value, `write a whole number of at least ${String(least)}`))
    }
  }
  if (isFields(capabilities)) walk(capabilities, DEFS['Capabilities'] ?? {}, [])
  return found
}
