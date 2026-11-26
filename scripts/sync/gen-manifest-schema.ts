// Writes packages/contracts/manifest.schema.json: a JSON Schema for the manifest at `/.well-known/orivon.json`, from
// `interface Manifest` of the synced contracts and the keys the browser's reader accepts inside `capabilities` (the compat
// entry's `capabilitiesShape`). It is closed inside `capabilities`, where the browser refuses a whole manifest for one
// unknown key, and open everywhere else, where the browser ignores a member it does not know or skips the declaration
// that has one. An editor that is told this file as the manifest's schema completes and checks the same keys `check` does.
import type { CapabilityLevel } from './compat-capabilities.ts'
import type { SourceText } from './compat-contracts.ts'
import { declaredOnce, indexContracts } from './contract-types.ts'
import { membersSchema } from './ts-schema.ts'
import type { Schema, SchemaBuilder } from './ts-schema.ts'
import { fail } from './ts-source.ts'

export const MANIFEST_SCHEMA_FILE = 'packages/contracts/manifest.schema.json'

const DRAFT = 'https://json-schema.org/draft/2020-12/schema'
const ROOT_INTERFACE = 'Manifest'
const CAPABILITIES_MEMBER = 'capabilities'

/** The text of the schema for the manifest of `contracts`, whose `capabilities` accepts `capabilities`. */
export function generateManifestSchema (contracts: readonly SourceText[], capabilities: CapabilityLevel): string {
  const index = indexContracts(contracts)
  const manifest = declaredOnce(index.interfaces, ROOT_INTERFACE, 'interface')
  if (manifest === undefined) return fail('packages/contracts/src/manifest.ts', `declares no interface ${ROOT_INTERFACE}`)
  const builder: SchemaBuilder = { index, defs: {}, active: new Set() }
  const root = membersSchema(manifest, builder, { below: { [CAPABILITIES_MEMBER]: capabilities } })
  const defs: Record<string, Schema> = {}
  for (const name of Object.keys(builder.defs).sort()) defs[name] = builder.defs[name] as Schema
  const schema = {
    $schema: DRAFT,
    title: 'Orivon manifest',
    description: 'The manifest a site serves at /.well-known/orivon.json. Closed inside capabilities, where Orivon refuses the whole manifest for a key it does not read; open elsewhere.',
    ...root,
    $defs: defs
  }
  return `${JSON.stringify(schema, null, 2)}\n`
}
