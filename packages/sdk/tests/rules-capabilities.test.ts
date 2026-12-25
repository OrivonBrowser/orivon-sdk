import { describe, expect, it } from 'vitest'
import { loadCompat, nameOf } from '../src/compat.ts'
import type { CapabilityLevel, CompatEntry } from '../src/compat.ts'
import { hint, problem } from '../src/findings.ts'
import { placeOf } from '../src/json-position.ts'
import { rootShapeRule } from '../src/integration-shape.ts'
import { capabilitiesRule, entryCapabilitiesRule } from '../src/rules/capabilities.ts'
import { MANIFEST_PATH } from '../src/site.ts'
import * as words from '../src/words.ts'
import { REAL, withEntry, withRoot } from './support.ts'

const SHAPE = REAL.capabilitiesShape as CapabilityLevel
const TARGET = nameOf(REAL)

const findings = (capabilities: unknown, target: CompatEntry = REAL): ReturnType<typeof capabilitiesRule> => capabilitiesRule(withRoot((manifest) => { manifest['capabilities'] = capabilities }, {}, { target }))
const unknown = (path: string, accepted: readonly string[]): ReturnType<typeof problem> => problem(MANIFEST_PATH, words.capabilityKeyUnknown(path, accepted, TARGET))
const levelAt = (...path: string[]): CapabilityLevel => path.reduce<CapabilityLevel>((level, key) => level.below?.[key] as CapabilityLevel, SHAPE)

describe('capabilitiesRule, against an Orivon that records the keys', () => {
  it('accepts the capabilities the browser reads, at every level', () => {
    expect(findings({})).toEqual([])
    expect(findings({
      net: { tcp: { connect: ['a.example:443'], listen: { local: ['8080'], network: ['9000-9010'] } }, udp: { bind: { local: ['8081'] }, send: ['*:*'] }, https: { connect: ['api.example:443'] }, concurrentSockets: 4 },
      fs: { quotaBytes: 1024 },
      id: { curves: ['secp256k1'] },
      web: { contexts: ['https://a.example'], embed: { origins: ['*'] } },
      secrets: {},
      media: { camera: true, microphone: true, screen: true },
      trust: { score: true },
      fetch: {},
      integrations: { list: true },
      install: { id: true },
      devices: { hid: [{ vendorId: 1 }, { vendorId: 2, productId: 3, usagePage: 4, usage: 5 }] },
      protocols: ['magnet']
    })).toEqual([])
  })

  it('accepts the ports a site asks for on the devices in the person\'s home', () => {
    expect(findings({ net: { udp: { bind: { network: ['49152-65535'] }, send: ['*:*'], sendLan: ['*'] } } })).toEqual([])
  })

  it('refuses an unknown key at the top of capabilities, naming the keys the Orivon reads', () => {
    expect(findings({ printing: {} })).toEqual([unknown('capabilities.printing', SHAPE.keys)])
    expect(findings({ printing: {} })[0]?.what).toContain(SHAPE.keys.map((key) => JSON.stringify(key)).join(', ').replace(/, ("protocols")$/, ' or $1'))
  })

  it('refuses a capability the contracts declare and the browser does not read yet', () => {
    expect(SHAPE.keys).not.toContain('clipboard')
    expect(findings({ clipboard: { read: true } })).toEqual([unknown('capabilities.clipboard', SHAPE.keys)])
  })

  it('refuses an unknown key at a nested level, where the place is the path to it', () => {
    expect(findings({ net: { https: { connectt: [] } } })).toEqual([unknown('capabilities.net.https.connectt', ['connect'])])
    expect(findings({ net: { tcp: { listen: { everyone: [] } } } })).toEqual([unknown('capabilities.net.tcp.listen.everyone', levelAt('net', 'tcp', 'listen').keys)])
    expect(findings({ web: { embed: { origin: ['*'] } } })).toEqual([unknown('capabilities.web.embed.origin', ['origins'])])
    expect(findings({ media: { speakers: true } })).toEqual([unknown('capabilities.media.speakers', levelAt('media').keys)])
  })

  it('refuses an unknown key in each entry of a list of objects, with the entry\'s place', () => {
    expect(findings({ devices: { hid: [{ vendorId: 1 }, { vendorId: 2, serial: 'x' }] } })).toEqual([unknown('capabilities.devices.hid[1].serial', levelAt('devices', 'hid').keys)])
  })

  it('says a capability that holds no key reads none', () => {
    expect(findings({ secrets: { all: true } })).toEqual([unknown('capabilities.secrets.all', [])])
    expect(findings({ secrets: { all: true } })[0]?.what).toContain('(it reads none)')
    expect(findings({ fetch: { hosts: [] } })).toEqual([unknown('capabilities.fetch.hosts', [])])
  })

  it('holds the two flags that read the browser\'s own facts to the one key each reads', () => {
    expect(levelAt('integrations').keys).toEqual(['list'])
    expect(levelAt('install').keys).toEqual(['id'])
    expect(findings({ integrations: { list: true, id: true }, install: { list: true } })).toEqual([
      unknown('capabilities.integrations.id', ['list']),
      unknown('capabilities.install.list', ['id'])
    ])
  })

  it('gives one finding for each unknown key, in the order the manifest writes them', () => {
    expect(findings({ zz: 1, net: { https: { b: 1, connect: [], a: 1 } }, aa: 2 })).toEqual([
      unknown('capabilities.zz', SHAPE.keys),
      unknown('capabilities.net.https.b', ['connect']),
      unknown('capabilities.net.https.a', ['connect']),
      unknown('capabilities.aa', SHAPE.keys)
    ])
  })

  it('reads keys only: a value of the wrong kind is not this rule\'s finding, and a key it cannot look under is left alone', () => {
    expect(findings({ net: { https: 5 } })).toEqual([])
    expect(findings({ net: [] })).toEqual([])
    expect(findings({ devices: { hid: 'one' } })).toEqual([])
    expect(findings({ devices: { hid: [3, null] } })).toEqual([])
  })

  it('still wants an object, and leaves an absent one to the shape', () => {
    expect(findings([])).toEqual([problem(MANIFEST_PATH, words.capabilitiesNotObject([]))])
    expect(findings(null)).toEqual([problem(MANIFEST_PATH, words.capabilitiesNotObject(null))])
    expect(capabilitiesRule(withRoot((manifest) => { delete manifest['capabilities'] }))).toEqual([])
    expect(rootShapeRule(withRoot((manifest) => { delete manifest['capabilities'] }))).toEqual([problem(MANIFEST_PATH, words.required('capabilities'))])
  })
})

describe('capabilitiesRule, where a listen or a bind takes "*"', () => {
  /** orivon.json as a person writes it: every list item on a line of its own, so each finding names its own line. */
  const text = (capabilities: unknown): string => JSON.stringify({ capabilities }, null, 2)
  const refused = (capabilities: unknown, shown = 'orivon.json'): ReturnType<typeof capabilitiesRule> => {
    const ctx = withRoot((manifest) => { manifest['capabilities'] = capabilities })
    return capabilitiesRule({ ...ctx, place: placeOf(shown, () => text(capabilities)) })
  }
  const WILD = { net: { tcp: { listen: { local: ['8080', '*'], network: ['*'] } }, udp: { bind: { local: ['*', '6881-6889'] } } } }

  it('refuses each "*" of a listen and a bind, at the line of the file that writes it, naming the key and what to write instead', () => {
    expect(refused(WILD)).toEqual([
      problem('orivon.json:8', words.bindPortWildcard('capabilities.net.tcp.listen.local[1]', 'listen')),
      problem('orivon.json:11', words.bindPortWildcard('capabilities.net.tcp.listen.network[0]', 'listen')),
      problem('orivon.json:18', words.bindPortWildcard('capabilities.net.udp.bind.local[0]', 'bind'))
    ])
    const [first] = refused(WILD)
    expect(first?.what).toContain('capabilities.net.tcp.listen.local[1] is "*"')
    expect(first?.what).toContain('"8080" or "6660-6699"')
  })

  it('takes a port, a range and a list of either, and "*" where a connect or a send takes it', () => {
    expect(refused({ net: { tcp: { listen: { local: ['1024', '8000-8100'], network: ['9000'] }, connect: ['*:*', 'irc.example.com:*'] }, udp: { bind: { network: ['6881-6889'] }, send: ['*:*'] }, https: { connect: ['*:443'] } } })).toEqual([])
  })

  it('names the manifest file alone when it has no text a line can be read from', () => {
    const ctx = withRoot((manifest) => { manifest['capabilities'] = { net: { tcp: { listen: { local: ['*'] } } } } })
    expect(capabilitiesRule(ctx)).toEqual([problem(MANIFEST_PATH, words.bindPortWildcard('capabilities.net.tcp.listen.local[0]', 'listen'))])
  })

  it('refuses it against an Orivon synced before the keys were recorded, which checks no key: a listen takes no "*" for any Orivon', () => {
    const { capabilitiesShape: _recorded, ...unrecorded } = REAL
    const ctx = withRoot((manifest) => { manifest['capabilities'] = { net: { tcp: { listen: { network: ['*'] } } } } }, {}, { target: unrecorded })
    expect(capabilitiesRule(ctx)).toEqual([hint(MANIFEST_PATH, words.capabilityKeysNotRecorded(nameOf(unrecorded))), problem(MANIFEST_PATH, words.bindPortWildcard('capabilities.net.tcp.listen.network[0]', 'listen'))])
  })

  it('leaves a value that is not a list, and a key that holds no scope, to the browser', () => {
    expect(refused({ net: { tcp: { listen: { local: '*' } }, udp: { bind: 5 } } })).toEqual([])
    expect(refused({ net: { tcp: { listen: { everywhere: ['*'] } } } })).toEqual([unknown('capabilities.net.tcp.listen.everywhere', levelAt('net', 'tcp', 'listen').keys)])
  })
})

describe('capabilitiesRule, against the Orivon before `fetch`, `integrations` and `install` were read', () => {
  const before = loadCompat().find((entry) => entry.commit.startsWith('d5f674039')) as CompatEntry
  const declared = { fetch: {}, integrations: { list: true }, install: { id: true } }

  it('is still in the table, and records none of the three keys', () => {
    expect(before).toBeDefined()
    expect(before.capabilitiesShape?.keys).not.toContain('fetch')
    expect(before.capabilitiesShape?.keys).not.toContain('integrations')
    expect(before.capabilitiesShape?.keys).not.toContain('install')
  })

  it('refuses each of the three as an unknown key, and the current Orivon accepts all three', () => {
    const accepted = (before.capabilitiesShape as CapabilityLevel).keys
    const refused = (key: string): ReturnType<typeof problem> => problem(MANIFEST_PATH, words.capabilityKeyUnknown(`capabilities.${key}`, accepted, nameOf(before)))
    expect(findings(declared, before)).toEqual(['fetch', 'integrations', 'install'].map(refused))
    expect(findings(declared)).toEqual([])
  })
})

describe('capabilitiesRule, against an Orivon synced before the keys were recorded', () => {
  const { capabilitiesShape: _recorded, ...unrecorded } = REAL
  const older: CompatEntry = unrecorded

  it('checks nothing, and says so once with a hint, naming the Orivon', () => {
    expect(findings({ fetch: {}, net: { https: { connectt: [] } } }, older)).toEqual([hint(MANIFEST_PATH, words.capabilityKeysNotRecorded(nameOf(older)))])
  })

  it('has nothing to say about capabilities that holds nothing', () => {
    expect(findings({}, older)).toEqual([])
  })

  it('still wants an object', () => {
    expect(findings([], older)).toEqual([problem(MANIFEST_PATH, words.capabilitiesNotObject([]))])
  })
})

describe('entryCapabilitiesRule, an integration\'s own capabilities as the browser reads them', () => {
  const AT = 'integrations[0]'
  const entry = (fields: Record<string, unknown>, target: CompatEntry = REAL): ReturnType<typeof entryCapabilitiesRule> => entryCapabilitiesRule(withEntry((written) => {
    for (const key of Object.keys(written)) if (key !== 'id' && key !== 'name') Reflect.deleteProperty(written, key)
    Object.assign(written, fields)
  }, {}, { target }))

  it('holds the member to the keys a site\'s capabilities may hold, at every level', () => {
    expect(entry({ type: 'name-resolution', namespaces: ['.acme'], capabilities: { net: { https: { connect: ['rpc.acme.dev:443'] } } } })).toEqual([])
    expect(entry({ type: 'name-resolution', namespaces: ['.acme'], capabilities: { net: { ftp: {} } } })).toEqual([unknown(`${AT}.capabilities.net.ftp`, levelAt('net').keys)])
    expect(entry({ type: 'name-resolution', namespaces: ['.acme'], capabilities: [] })).toEqual([problem(MANIFEST_PATH, words.capabilitiesNotObject([], `${AT}.capabilities`))])
  })

  it('refuses a network member on a type the browser keeps off the network, in its words', () => {
    const rule = REAL.integrationCapabilitiesRule
    expect(rule?.networkFreeTypes).toEqual(['account', 'crypto'])
    expect(entry({ type: 'crypto', codes: ['ETH_0_1'], capabilities: { fetch: {} } })).toEqual([problem(MANIFEST_PATH, words.networkMemberRefused(`${AT}.capabilities`, 'fetch', 'crypto', rule?.networkCapabilities ?? []))])
    expect(words.networkMemberRefused(`${AT}.capabilities`, 'fetch', 'crypto', ['net', 'fetch', 'web'])).toBe(`${AT}.capabilities.fetch is refused: a crypto integration may declare no network member (net, fetch, web)`)
    expect(entry({ type: 'crypto', codes: ['ETH_0_1'], capabilities: { secrets: {} } })).toEqual([])
  })

  it('lets an account ask for the camera and refuses it a microphone or the screen', () => {
    expect(entry({ type: 'account', descriptors: [], capabilities: { media: { camera: true }, devices: { hid: [{ vendorId: 1 }] } } })).toEqual([])
    expect(entry({ type: 'account', descriptors: [], capabilities: { media: { camera: true, screen: true } } })).toEqual([problem(MANIFEST_PATH, words.accountMediaRefused(`${AT}.capabilities`))])
  })

  it('gives a library no grants: none of uses, capabilities and background', () => {
    expect(entry({ type: 'library', library: 'lib.x@1.0.0', module: 'x.wasm', hash: 'a'.repeat(64), background: true })).toEqual([problem(MANIFEST_PATH, words.libraryHasNoGrants(AT))])
    expect(entry({ type: 'library', library: 'lib.x@1.0.0', module: 'x.wasm', hash: 'a'.repeat(64) })).toEqual([])
  })

  it('checks nothing against an Orivon whose integrations have no capabilities of their own', () => {
    const old = structuredClone(REAL)
    delete old.integrationCapabilitiesRule
    expect(entry({ type: 'crypto', codes: ['ETH_0_1'], capabilities: { fetch: {} } }, old)).toEqual([])
    expect(entry({ type: 'library', library: 'lib.x@1.0.0', module: 'x.wasm', hash: 'a'.repeat(64), background: true }, old)).toEqual([])
  })
})
