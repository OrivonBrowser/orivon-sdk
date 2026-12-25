import { describe, expect, it } from 'vitest'
import { readContractConstants, readIntegrationShape, readManifestShape, readNetNeedShape } from './compat-contracts.ts'
import type { SourceText } from './compat-contracts.ts'
import { orivonTree } from './orivon-fixture.ts'
import { applyTransforms } from './transform.ts'
import { SyncError } from './sync-error.ts'

const tree = orivonTree()
const ts = (path: string): SourceText => ({ path: `packages/contracts/src/${path}`, text: applyTransforms(tree[`src/contracts/${path}`] as string, ['tsSpecifiers'], { from: `src/contracts/${path}`, to: `packages/contracts/src/${path}` }) })
const FILES = ['integrations.ts', 'integration-protocols.ts', 'standards.ts'].map(ts)
const TYPES = ['name-resolution', 'tunnel', 'extension', 'data-gathering', 'protocol']

function failureOf (run: () => unknown): string {
  try {
    run()
  } catch (error) {
    if (error instanceof SyncError) return error.message
    throw error
  }
  return 'no failure'
}

/** The fixture files with `text` of one file changed. */
function changed (path: string, change: (text: string) => string): SourceText[] {
  return FILES.map((file) => (file.path.endsWith(path) ? { ...file, text: change(file.text) } : file))
}

describe('readContractConstants', () => {
  it('reads the types and the limits, numeric separators included, and no package limits when the contracts have none', () => {
    expect(readContractConstants(FILES)).toEqual({
      integrationTypes: TYPES,
      limits: {
        integration: { declarations: 16, nameLength: 60, iconBytes: 65536 },
        use: { codesPerCall: 8, callPayloadBytes: 1048576, maxCallMs: 60000 }
      }
    })
  })

  it('reads PACKAGE_LIMITS when a contracts file declares it', () => {
    const more = [...FILES, { path: 'packages/contracts/src/packages.ts', text: 'export const PACKAGE_LIMITS = { members: 12, nameLength: 60 } as const\n' }]
    expect(readContractConstants(more).limits.package).toEqual({ members: 12, nameLength: 60 })
  })

  it('names what is missing, and a constant declared twice', () => {
    expect(failureOf(() => readContractConstants(FILES.filter((file) => !file.path.endsWith('standards.ts'))))).toContain('no contracts file declares `const USE_LIMITS`')
    const twice = [...FILES, { path: 'packages/contracts/src/again.ts', text: 'export const USE_LIMITS = { codesPerCall: 1 } as const\n' }]
    expect(failureOf(() => readContractConstants(twice))).toContain('USE_LIMITS is declared in more than one contracts file')
  })

  it('refuses a limit or a list that is no longer made of literals', () => {
    const computed = changed('standards.ts', (text) => text.replace('codesPerCall: 8', 'codesPerCall: 4 * 2'))
    expect(failureOf(() => readContractConstants(computed))).toContain('USE_LIMITS.codesPerCall is not made of literals (4 * 2)')
    const text = changed('standards.ts', (body) => body.replace('maxCallMs: 60_000', "maxCallMs: '60s'"))
    expect(failureOf(() => readContractConstants(text))).toContain('USE_LIMITS is not an object of number literals')
    const types = changed('integrations.ts', (body) => body.replace("['name-resolution', 'tunnel'", "[TYPE, 'tunnel'"))
    expect(failureOf(() => readContractConstants(types))).toContain('INTEGRATION_TYPES[0] is not made of literals (TYPE)')
  })
})

describe('readIntegrationShape', () => {
  const shape = readIntegrationShape(FILES, TYPES)

  it('records the base once, with the hosting union read through its alias', () => {
    expect(shape.base).toEqual([
      { name: 'id', required: true },
      { name: 'name', required: true },
      { name: 'hosting', required: false, values: ['page', 'component', 'data'] },
      { name: 'entry', required: false },
      { name: 'module', required: false }
    ])
  })

  it('records each type under its own literal, in the order of INTEGRATION_TYPES, with only its own properties', () => {
    expect(Object.keys(shape.types)).toEqual(TYPES)
    expect(shape.types['name-resolution']).toEqual([
      { name: 'type', required: true, values: ['name-resolution'] },
      { name: 'namespaces', required: true },
      { name: 'codes', required: false }
    ])
    expect(shape.types['protocol']).toEqual([
      { name: 'type', required: true, values: ['protocol'] },
      { name: 'schemes', required: true },
      { name: 'net', required: false },
      { name: 'followsNames', required: false }
    ])
  })

  it('reads a union of literals inside an array and parentheses, and a union that goes through another alias', () => {
    expect(shape.types['tunnel']).toEqual([
      { name: 'type', required: true, values: ['tunnel'] },
      { name: 'kinds', required: true, values: ['tcp', 'udp'] }
    ])
    const nested = changed('integrations.ts', (text) => text
      .replace("export type IntegrationHosting = 'page' | 'component' | 'data'", "type Place = 'page' | 'component'\nexport type IntegrationHosting = Place | 'data'")
      .replace('readonly crx: string', "readonly crx: string\n  readonly mode?: 'a' | 'b' | 'a'\n  readonly any?: 'a' | string"))
    const found = readIntegrationShape(nested, TYPES)
    expect(found.base.find((property) => property.name === 'hosting')?.values).toEqual(['page', 'component', 'data'])
    expect(found.types['extension']).toContainEqual({ name: 'mode', required: false, values: ['a', 'b'] })
    expect(found.types['extension']).toContainEqual({ name: 'any', required: false })
  })

  it('names an interface that has no type of one literal, one whose type is unknown and two with the same type', () => {
    const none = changed('integrations.ts', (text) => text.replace("  readonly type: 'tunnel'\n", ''))
    expect(failureOf(() => readIntegrationShape(none, TYPES))).toContain('interface TunnelIntegration extends IntegrationBase but has no `type` of one string literal')
    const wide = changed('integrations.ts', (text) => text.replace("readonly type: 'tunnel'", "readonly type: 'tunnel' | 'udp'"))
    expect(failureOf(() => readIntegrationShape(wide, TYPES))).toContain('interface TunnelIntegration extends IntegrationBase but has no `type` of one string literal')
    expect(failureOf(() => readIntegrationShape(FILES, TYPES.filter((type) => type !== 'tunnel')))).toContain('has type "tunnel", which INTEGRATION_TYPES does not list')
    const twice = changed('integrations.ts', (text) => text.replace("readonly type: 'extension'", "readonly type: 'tunnel'"))
    expect(failureOf(() => readIntegrationShape(twice, TYPES))).toContain('two interfaces have the type "tunnel"')
  })

  it('reads a type whose interface another contracts file holds, as the files of the account and search types do', () => {
    const moved = changed('integrations.ts', (text) => text.replace(/export interface TunnelIntegration [^}]*\}\n\n/, ''))
    const tunnel = { path: 'packages/contracts/src/integration-tunnel.ts', text: "import type { IntegrationBase } from './integrations.ts'\n\nexport interface TunnelIntegration extends IntegrationBase {\n  readonly type: 'tunnel'\n  readonly kinds: readonly ('tcp' | 'udp')[]\n}\n" }
    expect(moved.some((file) => file.text.includes('TunnelIntegration extends'))).toBe(false)
    expect(readIntegrationShape([...moved, tunnel], TYPES)).toEqual(shape)
  })

  it('names a type of INTEGRATION_TYPES that no interface carries, as a third file would cause', () => {
    expect(failureOf(() => readIntegrationShape(FILES, [...TYPES, 'dashboard']))).toContain('INTEGRATION_TYPES lists dashboard, which no interface extending IntegrationBase has as its type')
  })

  it('refuses a member that is not a typed property, and a missing file or base', () => {
    const method = changed('integrations.ts', (text) => text.replace('readonly crx: string', 'run (): void'))
    expect(failureOf(() => readIntegrationShape(method, TYPES))).toContain('interface ExtensionIntegration has a member that is not a typed property (run (): void)')
    expect(failureOf(() => readIntegrationShape(FILES.slice(0, 1), TYPES))).toContain('needs integrations.ts and integration-protocols.ts')
    const noBase = changed('integrations.ts', (text) => text.replace('export interface IntegrationBase', 'export interface Base'))
    expect(failureOf(() => readIntegrationShape(noBase, TYPES))).toContain('declares no interface IntegrationBase')
  })
})

describe('readManifestShape', () => {
  const MANIFEST = ts('manifest.ts')

  it('records every member of Manifest in order, whether it is required, and the literals of a union read through its alias', () => {
    expect(readManifestShape([MANIFEST]).root).toEqual([
      { name: 'orivonApiVersion', required: true },
      { name: 'id', required: true },
      { name: 'name', required: true },
      { name: 'version', required: true },
      { name: 'entry', required: true },
      { name: 'assets', required: false },
      { name: 'capabilities', required: true },
      { name: 'consentGranularity', required: false, values: ['all-or-nothing', 'per-capability'] },
      { name: 'crossOriginIsolated', required: false }
    ])
  })

  it('reads the literals of an alias that another contracts file declares', () => {
    const alias = /export type ConsentGranularity =[^\n]*\n/.exec(MANIFEST.text)?.[0] ?? ''
    expect(alias).not.toBe('')
    const moved = [{ path: 'packages/contracts/src/consent.ts', text: alias }, { ...MANIFEST, text: MANIFEST.text.replace(alias, "import type { ConsentGranularity } from './consent.ts'\n") }]
    expect(readManifestShape(moved).root.find((property) => property.name === 'consentGranularity')?.values).toEqual(['all-or-nothing', 'per-capability'])
  })

  it('finds the file among the others, and names what is missing', () => {
    expect(readManifestShape([...FILES, MANIFEST]).root).toHaveLength(9)
    expect(failureOf(() => readManifestShape(FILES))).toContain("needs manifest.ts to read the manifest's members")
    expect(failureOf(() => readManifestShape([{ ...MANIFEST, text: MANIFEST.text.replace('interface Manifest', 'interface Other') }]))).toContain('declares no interface Manifest')
  })

  it('refuses a member that is not a typed property', () => {
    const method = { ...MANIFEST, text: MANIFEST.text.replace('readonly id: string', 'id (): string') }
    expect(failureOf(() => readManifestShape([method]))).toContain('interface Manifest has a member that is not a typed property (id (): string)')
  })
})

describe('readNetNeedShape', () => {
  it('records every member of IntegrationNet in order and whether it is required', () => {
    expect(readNetNeedShape(FILES)).toEqual([
      { name: 'server', required: true },
      { name: 'optional', required: false },
      { name: 'why', required: true }
    ])
  })

  it('says nothing for an Orivon whose protocol declares no net, and stops when a net is declared with no IntegrationNet', () => {
    const gone = changed('integration-protocols.ts', (text) => text.replace(/export interface IntegrationNet \{[^}]*\}\n\n/, '').replace("  readonly net?: 'any' | readonly IntegrationNet[]\n", ''))
    expect(gone.find((file) => file.path.endsWith('integration-protocols.ts'))?.text).not.toContain('net')
    expect(readNetNeedShape(gone)).toBeUndefined()
    const kept = changed('integration-protocols.ts', (text) => text.replace(/export interface IntegrationNet \{[^}]*\}\n\n/, ''))
    expect(failureOf(() => readNetNeedShape(kept))).toContain('declares no interface IntegrationNet')
  })

  it('names the file or the interface it cannot find, and a member that is not a typed property', () => {
    expect(failureOf(() => readNetNeedShape(FILES.slice(0, 1)))).toContain('needs integration-protocols.ts to read what a server a protocol reaches may declare')
    const renamed = changed('integration-protocols.ts', (text) => text.replace('interface IntegrationNet', 'interface IntegrationServer'))
    expect(failureOf(() => readNetNeedShape(renamed))).toContain('declares no interface IntegrationNet')
    const method = changed('integration-protocols.ts', (text) => text.replace('readonly why: string', 'why (): string'))
    expect(failureOf(() => readNetNeedShape(method))).toContain('interface IntegrationNet has a member that is not a typed property (why (): string)')
  })
})
