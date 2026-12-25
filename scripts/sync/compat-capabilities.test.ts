import { describe, expect, it } from 'vitest'
import { BROWSER_READS_SOURCE, CAPABILITIES_SOURCE, CAPABILITY_SOURCES, DEVICES_SOURCE, EMBED_SOURCE, MEDIA_SOURCE, PRESENCE_SOURCE, WEB_SOURCE, readCapabilitiesShape } from './compat-capabilities.ts'
import type { CapabilitySources } from './compat-capabilities.ts'
import type { SourceText } from './compat-contracts.ts'
import { FIXTURE_CAPABILITIES_SHAPE, orivonTree } from './orivon-fixture.ts'
import { SyncError } from './sync-error.ts'
import { applyTransforms } from './transform.ts'

const tree = orivonTree()

const SOURCES: CapabilitySources = Object.fromEntries(CAPABILITY_SOURCES.map((path) => [path, tree[path] as string]))

const CONTRACTS: SourceText[] = Object.keys(tree).filter((path) => /^src\/contracts\/[^/]+\.ts$/.test(path)).map((path) => ({
  path: path.replace('src/contracts/', 'packages/contracts/src/'),
  text: applyTransforms(tree[path] as string, ['tsSpecifiers'], { from: path, to: path.replace('src/contracts/', 'packages/contracts/src/') })
}))

function failureOf (run: () => unknown): string {
  try {
    run()
  } catch (error) {
    if (error instanceof SyncError) return error.message
    throw error
  }
  return 'no failure'
}

const changed = (path: string, from: string | RegExp, to: string): CapabilitySources => {
  const text = SOURCES[path] as string
  expect(typeof from === 'string' ? text.includes(from) : from.test(text), `${String(from)} is in ${path}`).toBe(true)
  return { ...SOURCES, [path]: text.replace(from, to) }
}

const contractsWith = (file: string, from: string, to: string): SourceText[] => CONTRACTS.map((contract) => {
  if (!contract.path.endsWith(`/${file}`)) return contract
  expect(contract.text, `${from} is in ${file}`).toContain(from)
  return { ...contract, text: contract.text.replace(from, to) }
})

describe('readCapabilitiesShape', () => {
  it('reads the keys of each level, the levels under an object member and the one that is a list of objects', () => {
    expect(readCapabilitiesShape(SOURCES, CONTRACTS)).toEqual(FIXTURE_CAPABILITIES_SHAPE)
  })

  it('keeps the order each list gives, so a message can name the keys as the browser does', () => {
    const shape = readCapabilitiesShape(changed(CAPABILITIES_SOURCE, "['connect', 'listen']", "['listen', 'connect']"), CONTRACTS)
    expect(shape.below?.['net']?.below?.['tcp']?.keys).toEqual(['listen', 'connect'])
  })

  it('takes a level the browser lists but the contracts hold back, as the reader refuses it: clipboard has no level', () => {
    const shape = readCapabilitiesShape(SOURCES, CONTRACTS)
    expect(shape.keys).not.toContain('clipboard')
  })

  it('reads a list written without `as const`, and a list of no keys', () => {
    expect(readCapabilitiesShape(SOURCES, CONTRACTS).below?.['secrets']?.keys).toEqual([])
    expect(readCapabilitiesShape(SOURCES, CONTRACTS).below?.['media']?.keys).toEqual(['camera', 'microphone', 'screen'])
  })

  it('reads the capabilities declared by presence from their own file and the two that read the browser from theirs', () => {
    const { below } = readCapabilitiesShape(SOURCES, CONTRACTS)
    expect(below?.['secrets']?.keys).toEqual([])
    expect(below?.['trust']?.keys).toEqual(['score'])
    expect(below?.['fetch']?.keys).toEqual([])
    expect(below?.['integrations']?.keys).toEqual(['list'])
    expect(below?.['install']?.keys).toEqual(['id'])
  })
})

describe('what stops the sync', () => {
  it('names the file when a list is not where it was: renamed, or not a list of string literals', () => {
    expect(failureOf(() => readCapabilitiesShape(changed(CAPABILITIES_SOURCE, 'const NET_KEYS', 'const NETWORK_KEYS'), CONTRACTS))).toContain(`${CAPABILITIES_SOURCE}: declares NETWORK_KEYS, a list of keys that the generator does not place`)
    expect(failureOf(() => readCapabilitiesShape(changed(CAPABILITIES_SOURCE, /const NET_KEYS = .*\n/, 'const NET_KEYS = KEYS\n'), CONTRACTS))).toContain(`${CAPABILITIES_SOURCE}: NET_KEYS is not made of literals`)
    expect(failureOf(() => readCapabilitiesShape(changed(MEDIA_SOURCE, 'const MEDIA_CAPABILITY_KEYS', 'const MEDIA_FLAGS'), CONTRACTS))).toContain(`${MEDIA_SOURCE}: has no \`const MEDIA_CAPABILITY_KEYS\``)
    expect(failureOf(() => readCapabilitiesShape(changed(DEVICES_SOURCE, "['vendorId', 'productId', 'usagePage', 'usage']", "{ vendorId: 1 }"), CONTRACTS))).toContain(`${DEVICES_SOURCE}: HID_DEVICE_FILTER_KEYS is not an array of string literals`)
  })

  it('stops when a file was not recorded', () => {
    const { [EMBED_SOURCE]: _gone, ...rest } = SOURCES
    expect(failureOf(() => readCapabilitiesShape(rest, CONTRACTS))).toContain(`${EMBED_SOURCE}: was not recorded`)
    for (const path of [PRESENCE_SOURCE, BROWSER_READS_SOURCE]) {
      const { [path]: _lost, ...others } = SOURCES
      expect(failureOf(() => readCapabilitiesShape(others, CONTRACTS))).toContain(`${path}: was not recorded`)
    }
  })

  it('names the file of a list that moved: a presence list left out of its file, a browser-read list renamed', () => {
    expect(failureOf(() => readCapabilitiesShape(changed(PRESENCE_SOURCE, 'const FETCH_CAPABILITY_KEYS', 'const FETCH_FLAGS'), CONTRACTS))).toContain(`${PRESENCE_SOURCE}: has no \`const FETCH_CAPABILITY_KEYS\``)
    expect(failureOf(() => readCapabilitiesShape(changed(BROWSER_READS_SOURCE, 'const INSTALL_CAPABILITY_KEYS', 'const INSTALL_FLAGS'), CONTRACTS))).toContain(`${BROWSER_READS_SOURCE}: has no \`const INSTALL_CAPABILITY_KEYS\``)
  })

  it('stops at a list in either file that it does not place, and at a key the contracts do not declare', () => {
    expect(failureOf(() => readCapabilitiesShape(changed(PRESENCE_SOURCE, 'const FETCH_CAPABILITY_KEYS', "const CLIPBOARD_CAPABILITY_KEYS = ['read']\nconst FETCH_CAPABILITY_KEYS"), CONTRACTS))).toContain(`${PRESENCE_SOURCE}: declares CLIPBOARD_CAPABILITY_KEYS, a list of keys that the generator does not place`)
    expect(failureOf(() => readCapabilitiesShape(changed(BROWSER_READS_SOURCE, "['id'] as const", "['id', 'uuid'] as const"), CONTRACTS))).toContain('INSTALL_CAPABILITY_KEYS lists "uuid" for capabilities.install, which interface InstallCapability does not declare')
    expect(failureOf(() => readCapabilitiesShape(changed(PRESENCE_SOURCE, 'const FETCH_CAPABILITY_KEYS: string[] = []', "const FETCH_CAPABILITY_KEYS = ['hosts']"), CONTRACTS))).toContain('FETCH_CAPABILITY_KEYS lists "hosts" for capabilities.fetch, which interface FetchCapability does not declare')
  })

  it('stops at a list of keys it does not place: a capability the browser has learned', () => {
    const learned = changed(CAPABILITIES_SOURCE, 'const FS_KEYS', "const CLIPBOARD_CAPABILITY_KEYS = ['read']\nconst FS_KEYS")
    expect(failureOf(() => readCapabilitiesShape(learned, CONTRACTS))).toContain(`${CAPABILITIES_SOURCE}: declares CLIPBOARD_CAPABILITY_KEYS, a list of keys that the generator does not place in \`capabilities\``)
  })

  it('stops when a key is accepted that the contracts do not declare', () => {
    expect(failureOf(() => readCapabilitiesShape(changed(CAPABILITIES_SOURCE, "const FS_KEYS = ['quotaBytes']", "const FS_KEYS = ['quotaBytes', 'inodes']"), CONTRACTS))).toContain('FS_KEYS lists "inodes" for capabilities.fs, which interface FsCapability does not declare')
  })

  it('stops when a level is no longer reached by the list above it', () => {
    expect(failureOf(() => readCapabilitiesShape(changed(WEB_SOURCE, "['contexts', 'embed']", "['contexts']"), CONTRACTS))).toContain(`${EMBED_SOURCE}: EMBED_CAPABILITY_KEYS is the keys of capabilities.web.embed, which the list one level up no longer reaches`)
  })

  it('stops when a member the browser accepts is an object the generator has no list for, or an inline one', () => {
    const object = contractsWith('manifest.ts', 'readonly curves?: readonly string[]', 'readonly curves?: CurveSet')
    const withSet = object.map((contract) => (contract.path.endsWith('/manifest.ts') ? { ...contract, text: `${contract.text}\nexport interface CurveSet { readonly names?: readonly string[] }\n` } : contract))
    expect(failureOf(() => readCapabilitiesShape(SOURCES, withSet))).toContain('capabilities.id.curves is an object (CurveSet) in the contracts, and no list of its keys is recorded for it')
    expect(failureOf(() => readCapabilitiesShape(SOURCES, contractsWith('manifest.ts', 'readonly curves?: readonly string[]', 'readonly curves?: { readonly names?: string }')))).toContain('capabilities.id.curves is an inline object type in the contracts')
  })

  it('stops when a level that is a list in the contracts is read as one object, or the other way', () => {
    expect(failureOf(() => readCapabilitiesShape(SOURCES, contractsWith('devices.ts', 'readonly hid: readonly HidDeviceFilter[]', 'readonly hid: HidDeviceFilter')))).toContain('HID_DEVICE_FILTER_KEYS is the keys of one object in the contracts at capabilities.devices.hid')
    expect(failureOf(() => readCapabilitiesShape(SOURCES, contractsWith('manifest.ts', 'readonly embed?: EmbedCapability', 'readonly embed?: readonly EmbedCapability[]')))).toContain('EMBED_CAPABILITY_KEYS is the keys of each entry of a list in the contracts at capabilities.web.embed')
  })

  it('stops when the contracts lack the interface a level is read through', () => {
    expect(failureOf(() => readCapabilitiesShape(SOURCES, contractsWith('manifest.ts', 'export interface Capabilities', 'export interface Caps')))).toContain('declares no interface Capabilities')
  })
})
