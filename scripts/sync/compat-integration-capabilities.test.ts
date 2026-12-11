import { describe, expect, it } from 'vitest'
import { readIntegrationCapabilitiesRule } from './compat-integration-capabilities.ts'
import type { SourceText } from './compat-contracts.ts'
import { INTEGRATION_CAPABILITIES_SOURCE, MANIFEST_LOADER, orivonTree } from './orivon-fixture.ts'
import { SyncError } from './sync-error.ts'

const tree = orivonTree()
const CONTRACTS: SourceText[] = [{ path: 'packages/contracts/src/integrations.ts', text: tree['src/contracts/integrations.ts'] as string }]

function failureOf (run: () => unknown): string {
  try {
    run()
  } catch (error) {
    if (error instanceof SyncError) return error.message
    throw error
  }
  return 'no failure'
}

const rule = (capabilities = INTEGRATION_CAPABILITIES_SOURCE, loader = MANIFEST_LOADER, contracts = CONTRACTS): ReturnType<typeof readIntegrationCapabilitiesRule> =>
  readIntegrationCapabilitiesRule(capabilities, loader, contracts)

describe('readIntegrationCapabilitiesRule', () => {
  it('names the types that may declare no network member and those members, read from the contracts', () => {
    expect(rule()).toEqual({ networkFreeTypes: ['name-resolution'], networkCapabilities: ['net', 'fetch', 'web'] })
  })

  it('follows a list that changes in the contracts, since each is read and not typed', () => {
    const more = [{ ...CONTRACTS[0] as SourceText, text: (CONTRACTS[0] as SourceText).text.replace("['net', 'fetch', 'web']", "['net', 'fetch', 'web', 'tor']") }]
    expect(rule(INTEGRATION_CAPABILITIES_SOURCE, MANIFEST_LOADER, more).networkCapabilities).toEqual(['net', 'fetch', 'web', 'tor'])
  })

  it('stops when the reader, the account rule or the library rule changes, or a list is gone', () => {
    expect(failureOf(() => rule(INTEGRATION_CAPABILITIES_SOURCE.replace(' || media?.screen !== undefined', '')))).toContain('readIntegrationCapabilities is no longer')
    expect(failureOf(() => rule(INTEGRATION_CAPABILITIES_SOURCE.replace('readCapabilities(raw, field)', 'raw as Capabilities')))).toContain('readIntegrationCapabilities is no longer')
    expect(failureOf(() => rule(INTEGRATION_CAPABILITIES_SOURCE.replace("import { readCapabilities } from './capabilities.js'", "import { readCapabilities } from './site-capabilities.js'")))).toContain('no longer imports `readCapabilities`')
    expect(failureOf(() => rule(INTEGRATION_CAPABILITIES_SOURCE, MANIFEST_LOADER.replace(' || common.capabilities !== undefined', '')))).toContain('checkConsistency no longer ends with')
    const none = [{ ...CONTRACTS[0] as SourceText, text: (CONTRACTS[0] as SourceText).text.replace('export const NETWORK_FREE_TYPES', 'export const FREE_TYPES') }]
    expect(failureOf(() => rule(INTEGRATION_CAPABILITIES_SOURCE, MANIFEST_LOADER, none))).toContain('no contracts file declares `const NETWORK_FREE_TYPES`')
  })
})
