import { describe, expect, it } from 'vitest'
import { FIXTURE_CAPABILITIES_SHAPE, orivonTree } from './orivon-fixture.ts'
import type { CapabilityLevel } from './compat-capabilities.ts'
import type { SourceText } from './compat-contracts.ts'
import { generateManifestSchema } from './gen-manifest-schema.ts'
import { schemaProblems } from './schema-validate.ts'
import type { Schema } from './ts-schema.ts'
import { SyncError } from './sync-error.ts'
import { applyTransforms } from './transform.ts'

const tree = orivonTree()
const SHAPE = FIXTURE_CAPABILITIES_SHAPE as CapabilityLevel

const CONTRACTS: SourceText[] = Object.keys(tree).filter((path) => /^src\/contracts\/[^/]+\.ts$/.test(path)).map((path) => ({
  path: path.replace('src/contracts/', 'packages/contracts/src/'),
  text: applyTransforms(tree[path] as string, ['tsSpecifiers'], { from: path, to: path.replace('src/contracts/', 'packages/contracts/src/') })
}))

const schemaOf = (contracts: readonly SourceText[] = CONTRACTS): Schema => JSON.parse(generateManifestSchema(contracts, SHAPE)) as Schema

const withManifest = (change: string, from: string, to: string): SourceText[] => CONTRACTS.map((contract) => (contract.path.endsWith('/manifest.ts') ? { ...contract, text: contract.text.replace(from, to) + change } : contract))

const MANIFEST = { orivonApiVersion: 0, id: 'com.acme.names', name: 'Acme', version: '0.1.0', entry: 'index.html', capabilities: {} }
const manifestWith = (capabilities: unknown, more: Record<string, unknown> = {}): unknown => ({ ...MANIFEST, capabilities, ...more })

function failureOf (run: () => unknown): string {
  try {
    run()
  } catch (error) {
    if (error instanceof SyncError) return error.message
    throw error
  }
  return 'no failure'
}

describe('generateManifestSchema', () => {
  it('writes the same bytes each time, ending with a newline', () => {
    expect(generateManifestSchema(CONTRACTS, SHAPE)).toBe(generateManifestSchema(CONTRACTS, SHAPE))
    expect(generateManifestSchema(CONTRACTS, SHAPE).endsWith('}\n')).toBe(true)
  })

  it('takes the members of interface Manifest, and requires the ones it requires', () => {
    const schema = schemaOf()
    expect(Object.keys(schema['properties'] as object)).toEqual(['orivonApiVersion', 'id', 'name', 'version', 'entry', 'assets', 'capabilities', 'consentGranularity', 'crossOriginIsolated'])
    expect(schema['required']).toEqual(['orivonApiVersion', 'id', 'name', 'version', 'entry', 'capabilities'])
    expect((schema['properties'] as Record<string, Schema>)['consentGranularity']).toEqual({ type: 'string', enum: ['all-or-nothing', 'per-capability'] })
  })

  it('is open at the root and closed inside capabilities, at every level the keys name', () => {
    const schema = schemaOf()
    expect(schema['additionalProperties']).toBeUndefined()
    expect(schemaProblems(schema, manifestWith({}, { $schema: 'x', homepage: 'https://acme.example' }))).toEqual([])
    expect(schemaProblems(schema, manifestWith({ printing: {} }))).toEqual(['$.capabilities.printing is not allowed'])
    expect(schemaProblems(schema, manifestWith({ fetch: { hosts: [] } }))).toEqual(['$.capabilities.fetch.hosts is not allowed'])
    expect(schemaProblems(schema, manifestWith({ integrations: { list: true, id: true } }))).toEqual(['$.capabilities.integrations.id is not allowed'])
    expect(schemaProblems(schema, manifestWith({ install: { list: true } }))).toEqual(['$.capabilities.install.list is not allowed'])
    expect(schemaProblems(schema, manifestWith({ clipboard: { read: true } }))).toEqual(['$.capabilities.clipboard is not allowed'])
    expect(schemaProblems(schema, manifestWith({ net: { https: { connectt: [] } } }))).toEqual(['$.capabilities.net.https.connectt is not allowed'])
    expect(schemaProblems(schema, manifestWith({ net: { tcp: { listen: { everyone: [] } } } }))).toEqual(['$.capabilities.net.tcp.listen.everyone is not allowed'])
    expect(schemaProblems(schema, manifestWith({ web: { embed: { origins: [], origin: [] } } }))).toEqual(['$.capabilities.web.embed.origin is not allowed'])
    expect(schemaProblems(schema, manifestWith({ devices: { hid: [{ vendorId: 1 }, { vendorId: 1, serial: 'a' }] } }))).toEqual(['$.capabilities.devices.hid[1].serial is not allowed'])
  })

  it('accepts what the keys name, each with the type the contracts give it', () => {
    const schema = schemaOf()
    expect(schemaProblems(schema, manifestWith({
      net: { tcp: { connect: ['a:1'], listen: { local: ['1024'] } }, https: { connect: ['*:*'] }, concurrentSockets: 2 },
      fs: { quotaBytes: 5 }, id: { curves: ['secp256k1'] }, web: { contexts: [], embed: { origins: ['*'] } },
      media: { camera: true }, secrets: {}, trust: { score: true }, fetch: {}, integrations: { list: true }, install: { id: true }, devices: { hid: [{ vendorId: 1, usage: 2 }] }, protocols: ['magnet']
    }))).toEqual([])
    expect(schemaProblems(schema, manifestWith({ media: { camera: false } }))).toEqual(['$.capabilities.media.camera must be true'])
    expect(schemaProblems(schema, manifestWith({ integrations: { list: false }, install: { id: 'yes' } }))).toEqual(['$.capabilities.integrations.list must be true', '$.capabilities.install.id must be true'])
    expect(schemaProblems(schema, manifestWith({ net: { concurrentSockets: 'many' } }))).toEqual(['$.capabilities.net.concurrentSockets must be number'])
    expect(schemaProblems(schema, manifestWith({ devices: { hid: [{}] } }))).toEqual(['$.capabilities.devices.hid[0].vendorId is required'])
  })

  it('refuses a manifest that lacks a required member, or carries a literal it does not allow', () => {
    const schema = schemaOf()
    expect(schemaProblems(schema, { ...MANIFEST, orivonApiVersion: 1 })).toEqual(['$.orivonApiVersion must be 0'])
    const { capabilities: _gone, ...rest } = MANIFEST
    expect(schemaProblems(schema, rest)).toEqual(['$.capabilities is required'])
  })

  it('writes each interface outside capabilities once, under $defs, with the members it inherits, and leaves a declaration open', () => {
    const contracts = withManifest("\nimport type { Integration } from './integrations.ts'\n", 'readonly crossOriginIsolated?: true', 'readonly crossOriginIsolated?: true\n  readonly integrations?: readonly Integration[]')
    const schema = schemaOf(contracts)
    const defs = schema['$defs'] as Record<string, Schema>
    expect(Object.keys(defs)).toEqual(['DataGatheringIntegration', 'ExtensionIntegration', 'IntegrationNet', 'NameResolutionIntegration', 'ProtocolIntegration', 'TunnelIntegration'])
    expect(Object.keys((defs['TunnelIntegration'] as Schema)['properties'] as object)).toEqual(['id', 'name', 'hosting', 'entry', 'module', 'type', 'kinds'])
    expect(schemaProblems(schema, manifestWith({}, { integrations: [{ type: 'tunnel', id: 'a', name: 'A', kinds: ['tcp'], note: 'open' }] }))).toEqual([])
    expect(schemaProblems(schema, manifestWith({}, { integrations: [{ type: 'tunnel', id: 'a', name: 'A', kinds: ['icmp'] }] }))).toEqual(['$.integrations[0] matches none of 5 alternatives'])
  })

  it('leaves out of the schema what Manifest does not carry, and a key the list accepts that the contracts do not declare takes any value', () => {
    const extra: CapabilityLevel = { ...SHAPE, keys: [...SHAPE.keys, 'future'] }
    const schema = JSON.parse(generateManifestSchema(CONTRACTS, extra)) as Schema
    expect(schemaProblems(schema, manifestWith({ future: { anything: [1] } }))).toEqual([])
  })

  it('writes a type that contains itself as a reference, and takes `typeof LIST[number]` as the list\'s strings', () => {
    const contracts = withManifest(
      "\nexport const KINDS = ['a', 'b'] as const\nexport type Kind = typeof KINDS[number]\nexport interface Tree { readonly kind: Kind, readonly children?: readonly Tree[] }\n",
      'readonly crossOriginIsolated?: true', 'readonly crossOriginIsolated?: true\n  readonly tree?: Tree'
    )
    const schema = schemaOf(contracts)
    expect(schemaProblems(schema, manifestWith({}, { tree: { kind: 'a', children: [{ kind: 'b' }] } }))).toEqual([])
    expect(schemaProblems(schema, manifestWith({}, { tree: { kind: 'a', children: [{ kind: 'c' }] } }))).toEqual(['$.tree.children[0].kind must be one of ["a","b"]'])
  })
})

describe('what stops the sync', () => {
  it('names the file and the type when a member is written in a way the schema does not read', () => {
    const contracts = withManifest('', 'readonly crossOriginIsolated?: true', 'readonly crossOriginIsolated?: true\n  readonly later?: () => void')
    expect(failureOf(() => generateManifestSchema(contracts, SHAPE))).toContain('packages/contracts/src/manifest.ts: the type () => void is not one the schema reads')
  })

  it('stops at a name no contract declares, and at an inherited interface that is not one', () => {
    expect(failureOf(() => generateManifestSchema(withManifest('', 'readonly crossOriginIsolated?: true', 'readonly crossOriginIsolated?: true\n  readonly later?: Elsewhere'), SHAPE))).toContain('the type Elsewhere names nothing the contracts declare')
    expect(failureOf(() => generateManifestSchema(withManifest('\nexport interface Bad extends Missing { readonly a?: string }\n', 'readonly crossOriginIsolated?: true', 'readonly crossOriginIsolated?: true\n  readonly bad?: Bad'), SHAPE))).toContain('interface Bad extends Missing, which is no interface of the contracts')
  })

  it('stops when the contracts have no Manifest', () => {
    expect(failureOf(() => generateManifestSchema(CONTRACTS.filter((contract) => !contract.path.endsWith('/manifest.ts')), SHAPE))).toContain('declares no interface Manifest')
  })
})

describe('schemaProblems', () => {
  it('reads only the keywords the generator writes', () => {
    expect(() => schemaProblems({ type: 'string', pattern: 'a' }, 'a')).toThrow('the keyword pattern is not one the validator reads')
    expect(() => schemaProblems({ $ref: '#/$defs/Nowhere' }, 1)).toThrow('names no definition')
  })

  it('says where a value does not fit, and that no alternative of a union does', () => {
    expect(schemaProblems({ anyOf: [{ type: 'string' }, { type: 'number' }] }, true)).toEqual(['$ matches none of 2 alternatives'])
    expect(schemaProblems({ type: 'object', properties: { a: { type: 'array', items: { type: 'string' } } }, additionalProperties: { type: 'number' } }, { a: ['x', 1], b: 'y' })).toEqual(['$.a[1] must be string', '$.b must be number'])
  })
})
