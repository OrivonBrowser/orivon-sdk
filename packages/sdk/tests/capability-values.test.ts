import { describe, expect, it } from 'vitest'
import { capabilityValues } from '../src/rules/capability-values.ts'

const said = (capabilities: unknown): string[] => capabilityValues(capabilities, 'capabilities', ['capabilities'], (path) => path.join('.')).map((found) => `${found.file} | ${found.what}`)

describe('the values under capabilities', () => {
  it('stops `true` where Orivon reads an object, at its place, with the right form', () => {
    for (const key of ['fs', 'secrets', 'fetch', 'net']) {
      expect(said({ [key]: true })).toEqual([`capabilities.${key} | capabilities.${key} is true, which Orivon refuses the whole manifest for when it loads the site: write "${key}": {}`])
    }
  })

  it('stops what the reader refuses inside a block: a flag that is not true, an empty list, a block that names nothing, a budget below 1', () => {
    expect(said({ media: { camera: false } })[0]).toContain('write true, or leave the key out')
    expect(said({ net: { tcp: { connect: [] } } })[0]).toContain('at least one entry')
    expect(said({ media: {} })[0]).toContain('"camera": true')
    expect(said({ net: { tcp: { listen: {} } } })[0]).toContain('"local"')
    expect(said({ fs: { quotaBytes: 0 } })[0]).toContain('at least 1')
    expect(said({ web: { embed: {} } })[0]).toContain('origins')
  })

  it('passes what Orivon reads', () => {
    expect(said({ fs: {}, secrets: {}, fetch: {}, media: { camera: true }, devices: { hid: [{ vendorId: 0 }] }, net: { concurrentSockets: 1, udp: { send: ['*:*'] } } })).toEqual([])
  })
})

describe('capabilities.resources and net.udp.discovery', () => {
  it('accepts what the browser accepts: any positive whole number for each resource, an empty block, and discovery as true', () => {
    expect(said({ resources: { openFiles: 200000, programs: 1, threads: 1000, sharedMemoryBytes: 1073741824 }, net: { udp: { bind: { network: ['8000'] }, discovery: true } } })).toEqual([])
    expect(said({ resources: {} })).toEqual([])
  })

  it('refuses a resource that is no positive whole number, and discovery written any other way', () => {
    for (const value of [0, -1, 1.5, '10', true]) expect(said({ resources: { threads: value } })).toHaveLength(1)
    expect(said({ resources: { openFiles: 0, programs: 0, sharedMemoryBytes: 0 } })).toHaveLength(3)
    expect(said({ resources: 10 })).toHaveLength(1)
    for (const value of [false, 1, 'true']) expect(said({ net: { udp: { discovery: value } } })).toHaveLength(1)
  })
})
