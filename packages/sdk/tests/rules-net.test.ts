import { describe, expect, it } from 'vitest'
import { MAX_NET_NEEDS, MAX_NET_SERVER, MAX_NET_WHY } from '@orivon/standards'
import { entryShapeRule } from '../src/integration-shape.ts'
import { problem } from '../src/findings.ts'
import { netRule } from '../src/rules/net.ts'
import { typeRules } from '../src/rules/types.ts'
import { MANIFEST_PATH } from '../src/site.ts'
import * as words from '../src/words.ts'
import { REAL, withEntry } from './support.ts'

const bad = (what: string): ReturnType<typeof problem>[] => [problem(MANIFEST_PATH, what)]
const AT = 'integrations[0]'
const NET = `${AT}.net`
const protocol = (net?: unknown) => (entry: Record<string, unknown>): void => {
  for (const key of Object.keys(entry)) delete entry[key]
  Object.assign(entry, { type: 'protocol', id: 'p', name: 'P', schemes: ['web3'], ...(net === undefined ? {} : { net }) })
}
const netFindings = (net: unknown): ReturnType<typeof netRule> => netRule(withEntry(protocol(net)))
const need = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({ server: 'rpc.acme.org:443', why: 'It reads blocks from the chain.', ...extra })

describe('netRule, what the browser accepts', () => {
  it('takes no net, an empty list, one server and a list of eight', () => {
    expect(netFindings(undefined)).toEqual([])
    expect(netFindings([])).toEqual([])
    expect(netFindings([need()])).toEqual([])
    expect(netFindings([need({ optional: true }), need({ server: 'b.acme.org:1', optional: false })])).toEqual([])
    expect(netFindings(Array.from({ length: MAX_NET_NEEDS }, (_, index) => need({ server: `h${String(index)}.acme.org:443` })))).toEqual([])
  })

  it('takes the edges of the server grammar: the lowest and highest port, a hyphen and a digit inside a label', () => {
    for (const server of ['a.b:1', 'a.b:65535', 'rpc-1.acme.org:9545', 'xn--p1ai.xn--p1ai:443']) expect(netFindings([need({ server })]), server).toEqual([])
  })
})

describe('netRule, what the browser refuses, in its own words', () => {
  it('refuses a net that is no array: "any" as text is the case the browser does not know', () => {
    expect(netFindings('any')).toEqual(bad(`${NET} must be an array, got "any"`))
    expect(netFindings({ server: 'a.b:1' })).toEqual(bad(words.mustBeArray(NET, { server: 'a.b:1' })))
    expect(netFindings(true)).toEqual(bad(words.mustBeArray(NET, true)))
  })

  it('refuses more than eight servers, naming how many', () => {
    const nine = Array.from({ length: MAX_NET_NEEDS + 1 }, (_, index) => need({ server: `h${String(index)}.acme.org:443` }))
    expect(netFindings(nine)).toEqual(bad(`${NET} has 9 entries, more than the 8 allowed`))
  })

  it('refuses a need that is no object', () => {
    expect(netFindings(['rpc.acme.org:443'])).toEqual(bad(`${NET}[0] must be an object, got "rpc.acme.org:443"`))
    expect(netFindings([null])).toEqual(bad(words.entryNotObject(`${NET}[0]`, null)))
  })

  it('refuses a server with no port, a wildcard, an address, a path, a range, a single label, an upper-case letter and a bad port', () => {
    const grammar = (server: string): ReturnType<typeof problem>[] => bad(`${NET}[0].server must be one lower-case host name and one port, such as rpc.example.org:9545 (no wildcard, address, path or range), got "${server}"`)
    for (const server of ['api.acme.org', '*.acme.org:443', '10.0.0.1:443', 'api.acme.org:443/path', 'api.acme.org:80-90', 'localhost:443', 'API.acme.org:443', 'api.acme.org:0', 'api.acme.org:65536', 'api.acme.org:0443', 'https://api.acme.org:443', 'api.acme.org:']) {
      expect(netFindings([need({ server })]), server).toEqual(grammar(server))
    }
  })

  it('refuses a server listed twice, naming it', () => {
    expect(netFindings([need(), need({ why: 'Again.' })])).toEqual(bad(`${NET}[1].server repeats an earlier need: "rpc.acme.org:443"`))
  })

  it('refuses a server or a why that is missing, not text, empty, too long, unsafe or blank, in the words of requiredText', () => {
    expect(netFindings([{ why: 'x' }])).toEqual(bad(`${NET}[0].server is required`))
    expect(netFindings([need({ server: 7 })])).toEqual(bad(`${NET}[0].server must be a string, got 7`))
    expect(netFindings([need({ server: '' })])).toEqual(bad(`${NET}[0].server must be 1-${String(MAX_NET_SERVER)} characters, got 0`))
    expect(netFindings([{ server: 'a.b:1' }])).toEqual(bad(`${NET}[0].why is required`))
    expect(netFindings([need({ why: 3 })])).toEqual(bad(`${NET}[0].why must be a string, got 3`))
    expect(netFindings([need({ why: '' })])).toEqual(bad(`${NET}[0].why must be 1-${String(MAX_NET_WHY)} characters, got 0`))
    expect(netFindings([need({ why: 'w'.repeat(MAX_NET_WHY + 1) })])).toEqual(bad(`${NET}[0].why must be 1-160 characters, got 161`))
    expect(netFindings([need({ why: 'w'.repeat(MAX_NET_WHY) })])).toEqual([])
    expect(netFindings([need({ why: 'a‮b' })])).toEqual(bad(`${NET}[0].why contains an unsafe character (a control code, bidi override or zero-width character)`))
    expect(netFindings([need({ why: '   ' })])).toEqual(bad(`${NET}[0].why must contain a non-whitespace character`))
  })

  it('refuses an optional that is no boolean, and a member the browser does not know', () => {
    expect(netFindings([need({ optional: 'yes' })])).toEqual(bad(`${NET}[0].optional must be true or false, got "yes"`))
    expect(netFindings([need({ port: 443 })])).toEqual(bad(words.unknownField(`${NET}[0]`, 'port')))
  })

  it('names each need that is wrong, in order', () => {
    expect(netFindings([need(), need({ server: 'nope' }), need({ server: 'b.acme.org:1', why: '' })])).toEqual([
      ...bad(words.netServerGrammar(`${NET}[1]`, 'nope')),
      ...bad(words.textLength(`${NET}[2].why`, MAX_NET_WHY, 0))
    ])
  })
})

describe('where net is held to these rules', () => {
  it('is held by typeRules on a protocol, and not read on an entry of another type, whose net the shape rule refuses as an unknown field', () => {
    expect(typeRules(withEntry(protocol('any')))).toEqual(bad(words.mustBeArray(NET, 'any')))
    const tunnel = withEntry((entry) => {
      for (const key of Object.keys(entry)) delete entry[key]
      Object.assign(entry, { type: 'tunnel', id: 't', name: 'T', kinds: ['tcp'], net: [need()] })
    })
    expect(netRule(tunnel)).toEqual([])
    expect(entryShapeRule(tunnel)).toEqual(bad(words.unknownField(AT, 'net')))
    const names = withEntry((entry) => { entry['net'] = [need()] })
    expect(entryShapeRule(names)).toEqual(bad(words.unknownField(AT, 'net')))
  })

  it('is not asked of a target whose protocol has no net: an older Orivon cannot refuse what it does not know', () => {
    const old = structuredClone(REAL)
    const members = old.integrationShape.types['protocol']
    if (members !== undefined) old.integrationShape.types['protocol'] = members.filter((property) => property.name !== 'net')
    expect(netRule(withEntry(protocol('any'), {}, { target: old }))).toEqual([])
  })

  it('still reads a net from an entry synced before the table held the members of a need, without refusing a member', () => {
    const old = { ...REAL }
    delete old.netNeedShape
    delete old.unsafeTextPattern
    expect(netRule(withEntry(protocol([need({ port: 1, why: 'a‮b' })]), {}, { target: old }))).toEqual([])
    expect(netRule(withEntry(protocol([need({ server: 'nope' })]), {}, { target: old }))).toHaveLength(1)
  })
})
