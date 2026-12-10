import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, parseProjectText } from '../src/project.ts'
import { hint, problem } from '../src/findings.ts'
import { scoreHints } from '../src/rules/score-hints.ts'
import { MANIFEST_PATH } from '../src/site.ts'
import * as words from '../src/words.ts'
import { CONFIG, REAL, withEntry } from './support.ts'

const AT = 'integrations[0]'
const entryHints = (fields: Record<string, unknown>, target = REAL): string[] => {
  const ec = withEntry((entry) => {
    for (const key of Object.keys(entry)) delete entry[key]
    Object.assign(entry, { id: 'x', name: 'X', ...fields })
  }, {}, { target })
  return scoreHints(ec.ctx, [ec]).map((finding) => finding.what)
}

describe('the hint for what an entry reaches', () => {
  it('says "eligible for Level 4" for a type the browser\'s table says has no network of its own', () => {
    expect(entryHints({ type: 'name-resolution', namespaces: ['.acme'] })).toEqual([words.hintReachesNothing(AT, 'x')])
    expect(entryHints({ type: 'crypto', codes: ['ETH_0_1'] })).toEqual([words.hintReachesNothing(AT, 'x')])
    expect(words.hintReachesNothing(AT, 'x')).toBe('integrations[0] (x) reaches no server of its own: it is eligible for Level 4')
  })

  it('says it for a protocol whose net is an empty list, which the browser reads as reaching nothing', () => {
    expect(entryHints({ type: 'protocol', schemes: ['web3'], net: [] })).toEqual([words.hintReachesNothing(AT, 'x')])
  })

  it('says Level 3 at most for a protocol that names its servers', () => {
    expect(entryHints({ type: 'protocol', schemes: ['web3'], net: [{ server: 'rpc.acme.org:443', why: 'x' }] })).toEqual([words.hintNet(AT, 'x')])
    expect(words.hintNet(AT, 'x')).toContain('Level 3 at most')
  })

  it('never says Level 4 for a protocol with no net, whose sockets reach any public server', () => {
    const found = entryHints({ type: 'protocol', schemes: ['web3'] })
    expect(found).toEqual([words.hintAnyServer(AT, 'x')])
    expect(found.join(' ')).not.toContain('eligible for Level 4')
    expect(found.join(' ')).toContain('any public server')
    expect(found.join(' ')).toContain('Level 3 at most')
  })

  it('never says Level 4 for a type that reaches the network through the browser or acts as a site does', () => {
    const cases: Record<string, unknown>[] = [
      { type: 'network-node', codes: ['IPFS_0_1'] },
      { type: 'tunnel', kinds: ['tcp'] },
      { type: 'data-gathering', records: ['price'] },
      { type: 'dashboard' },
      { type: 'extension', crx: 'x.crx', hash: 'a'.repeat(64) }
    ]
    for (const fields of cases) {
      const found = entryHints(fields)
      expect(found, String(fields['type'])).toEqual([words.hintMayReach(AT, 'x', String(fields['type']))])
      expect(found.join(' '), String(fields['type'])).not.toContain('eligible for Level 4')
      expect(found.join(' '), String(fields['type'])).toContain('Level 3 at most')
    }
  })

  it('says nothing of an entry whose net is no list (a problem check already reports) or whose type the target does not know', () => {
    expect(entryHints({ type: 'protocol', schemes: ['web3'], net: 'any' })).toEqual([])
    expect(entryHints({ type: 'telepathy' })).toEqual([])
  })

  it('does not call an entry eligible for Level 4 when the target has no reach table to say so', () => {
    const old = { ...REAL }
    delete old.reachClass
    expect(entryHints({ type: 'name-resolution', namespaces: ['.acme'] }, old)).toEqual([words.hintMayReach(AT, 'x', 'name-resolution')])
  })
})

describe('the hint for a listing with no git', () => {
  it('stays, beside the entry hints, and an empty listing.git is still a problem of the project file', () => {
    const ec = withEntry((entry) => { entry['namespaces'] = ['.acme'] })
    const bare = { ...ec.ctx, config: { ...DEFAULT_SETTINGS, site: 'site' } }
    expect(scoreHints(bare, [{ ...ec, ctx: bare }])).toEqual([hint('orivon.json', words.hintNoGit()), hint(MANIFEST_PATH, words.hintReachesNothing(AT, 'acme-names'))])
    expect(scoreHints(ec.ctx, [ec])).toEqual([hint(MANIFEST_PATH, words.hintReachesNothing(AT, 'acme-names'))])
    expect(CONFIG.listing?.git).toBeDefined()
    expect(parseProjectText(JSON.stringify({ listing: { git: '' } })).findings).toEqual([problem(words.PROJECT_FILE, words.projectText('listing.git', ''))])
  })
})
