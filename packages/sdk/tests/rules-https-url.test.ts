import { describe, expect, it } from 'vitest'
import { problem } from '../src/findings.ts'
import { endpointOriginRule, httpsUrlRejection, httpsUrlRule, searchUrlRule } from '../src/rules/https-url.ts'
import { typeRules } from '../src/rules/types.ts'
import { MANIFEST_PATH } from '../src/site.ts'
import * as words from '../src/words.ts'
import { REAL, withEntry } from './support.ts'

const bad = (what: string): ReturnType<typeof problem>[] => [problem(MANIFEST_PATH, what)]
const AT = 'integrations[0]'
const search = (fields: Record<string, unknown>) => (entry: Record<string, unknown>): void => {
  for (const key of Object.keys(entry)) delete entry[key]
  Object.assign(entry, { type: 'search', id: 's', name: 'S', url: 'https://acme.org/search?q=%s', ...fields })
}
const urlFindings = (url: unknown, key = 'url'): ReturnType<typeof httpsUrlRule> => httpsUrlRule(withEntry(search({ [key]: url })), key)

describe('the https rule, what the browser accepts', () => {
  it('takes an https address with a host, a port, a path and a query, up to the length the table holds', () => {
    const { maxLength } = REAL.httpsUrlRule as { maxLength: number }
    expect(maxLength).toBe(2048)
    for (const url of ['https://acme.org/search?q=%s', 'https://acme.org:8443/s?q=%s', 'https://a.b', `https://a.b/${'x'.repeat(maxLength - 'https://a.b/'.length)}`]) expect(urlFindings(url), url).toEqual([])
  })

  it('says nothing of a member that is absent, which the shape check answers for when it is required', () => {
    expect(httpsUrlRule(withEntry(search({})), 'suggest')).toEqual([])
  })

  it('leaves the rule off for an entry synced before the table held it', () => {
    const old = { ...REAL }
    delete old.httpsUrlRule
    expect(httpsUrlRule(withEntry(search({ url: 'http://127.0.0.1:9443/search?q=%s' }), {}, { target: old }), 'url')).toEqual([])
  })
})

describe('the https rule, what the browser refuses, in its own words', () => {
  it('refuses a plain http address with the words the browser gives at load', () => {
    expect(urlFindings('http://127.0.0.1:9443/search?q=%s')).toEqual(bad(`${AT}.url must be an https: URL written with "https://": "http://127.0.0.1:9443/search?q=%s"`))
  })

  it('refuses an address written in another case or form of the scheme, since the browser wants the text "https://"', () => {
    expect(urlFindings('HTTPS://acme.org/s?q=%s')).toEqual(bad(words.httpsUrlRefused(`${AT}.url`, words.HTTPS_URL_SCHEME, 'HTTPS://acme.org/s?q=%s')))
    expect(urlFindings('https:acme.org')).toEqual(bad(words.httpsUrlRefused(`${AT}.url`, words.HTTPS_URL_SCHEME, 'https:acme.org')))
  })

  it('refuses another scheme, a name that is no address, a user name and a password', () => {
    expect(urlFindings('ftp://acme.org/')).toEqual(bad(words.httpsUrlRefused(`${AT}.url`, words.HTTPS_URL_SCHEME, 'ftp://acme.org/')))
    expect(urlFindings('acme.org/search')).toEqual(bad(words.httpsUrlRefused(`${AT}.url`, words.HTTPS_URL_NOT_ABSOLUTE, 'acme.org/search')))
    expect(urlFindings('https://user@acme.org/')).toEqual(bad(words.httpsUrlRefused(`${AT}.url`, words.HTTPS_URL_CREDENTIALS, 'https://user@acme.org/')))
    expect(urlFindings('https://user:secret@acme.org/')).toEqual(bad(words.httpsUrlRefused(`${AT}.url`, words.HTTPS_URL_CREDENTIALS, 'https://user:secret@acme.org/')))
  })

  it('refuses white space and an unsafe character anywhere in it', () => {
    for (const url of ['https://acme.org/a b', 'https://acme.org/\tq', 'https://acme.org/‮q', 'https://acme.org/​q']) expect(urlFindings(url), url).toEqual(bad(words.httpsUrlRefused(`${AT}.url`, words.HTTPS_URL_UNSAFE, url)))
  })

  it('refuses an empty address and one over the length the table holds', () => {
    const { maxLength } = REAL.httpsUrlRule as { maxLength: number }
    const long = `https://a.b/${'x'.repeat(maxLength)}`
    expect(urlFindings('')).toEqual(bad(words.httpsUrlRefused(`${AT}.url`, words.httpsUrlLength(maxLength), '')))
    expect(urlFindings(long)).toEqual(bad(words.httpsUrlRefused(`${AT}.url`, words.httpsUrlLength(maxLength), long)))
    expect(words.httpsUrlLength(2048)).toBe('must be 1 to 2048 characters')
  })

  it('refuses a member that is no string, as the browser does', () => {
    expect(urlFindings(7)).toEqual(bad(words.mustBeString(`${AT}.url`, 7)))
    expect(urlFindings(['https://a.b'])).toEqual(bad(words.mustBeString(`${AT}.url`, ['https://a.b'])))
  })

  it('tries the reasons in the browser\'s order: length, characters, form, scheme, credentials', () => {
    const rule = REAL.httpsUrlRule as { maxLength: number }
    expect(httpsUrlRejection('', rule.maxLength, REAL.unsafeTextPattern)).toBe(words.httpsUrlLength(rule.maxLength))
    expect(httpsUrlRejection('http://a b', rule.maxLength, REAL.unsafeTextPattern)).toBe(words.HTTPS_URL_UNSAFE)
    expect(httpsUrlRejection('http://u@a.b', rule.maxLength, REAL.unsafeTextPattern)).toBe(words.HTTPS_URL_SCHEME)
    expect(httpsUrlRejection('https://u@a.b', rule.maxLength, REAL.unsafeTextPattern)).toBe(words.HTTPS_URL_CREDENTIALS)
    expect(httpsUrlRejection('https://a.b', rule.maxLength, undefined)).toBeUndefined()
  })
})

describe('which entries the rule reads', () => {
  it('reads the url and the suggest address of a search, and the endpoint of a data source, and no other member', () => {
    expect(typeRules(withEntry(search({ suggest: 'http://acme.org/s?q=%s' })))).toEqual(bad(words.httpsUrlRefused(`${AT}.suggest`, words.HTTPS_URL_SCHEME, 'http://acme.org/s?q=%s')))
    expect(typeRules(withEntry(search({ url: 'http://acme.org/s?q=%s', suggest: 'ftp://acme.org/s?q=%s' })))).toEqual([
      problem(MANIFEST_PATH, words.httpsUrlRefused(`${AT}.url`, words.HTTPS_URL_SCHEME, 'http://acme.org/s?q=%s')),
      problem(MANIFEST_PATH, words.httpsUrlRefused(`${AT}.suggest`, words.HTTPS_URL_SCHEME, 'ftp://acme.org/s?q=%s'))
    ])
    const data = (endpoint: unknown) => (entry: Record<string, unknown>): void => {
      for (const key of Object.keys(entry)) delete entry[key]
      Object.assign(entry, { type: 'data-gathering', id: 'd', name: 'D', records: ['ipv4'], endpoint })
    }
    expect(typeRules(withEntry(data('https://acme.org')))).toEqual([])
    expect(typeRules(withEntry(data('http://acme.org')))).toEqual(bad(words.httpsUrlRefused(`${AT}.endpoint`, words.HTTPS_URL_SCHEME, 'http://acme.org')))
    expect(typeRules(withEntry(search({ icon: 'http://acme.org/i.png' })))).toEqual([])
  })
})

describe('the search url holds its placeholder exactly once', () => {
  const urlOf = (url: unknown, options: Parameters<typeof withEntry>[2] = {}): ReturnType<typeof searchUrlRule> => searchUrlRule(withEntry(search({ url }), {}, options))
  const rule = REAL.searchUrlRule as { placeholder: string }

  it('reads the placeholder from the table the sync wrote, so the browser\'s own sentence has it', () => {
    expect(rule).toEqual({ placeholder: '%s' })
  })

  it('takes an address with the placeholder once, in the path or the query', () => {
    for (const url of ['https://acme.org/search?q=%s', 'https://acme.org/%s', 'https://acme.org/s#%s']) expect(typeRules(withEntry(search({ url }))), url).toEqual([])
  })

  it('refuses none and two, in the browser\'s words', () => {
    expect(urlOf('https://acme.org/search')).toEqual(bad(`${AT}.url must carry the query exactly once, as %s: "https://acme.org/search"`))
    expect(urlOf('https://acme.org/search?q=%s&r=%s')).toEqual(bad(words.searchUrlPlaceholder(AT, '%s', 'https://acme.org/search?q=%s&r=%s')))
    expect(urlOf('https://acme.org/%s%s')).toHaveLength(1)
  })

  it('says it after the https rule, as the browser does: an http address with no placeholder is refused for its scheme only', () => {
    expect(typeRules(withEntry(search({ url: 'http://acme.org/search' })))).toEqual(bad(words.httpsUrlRefused(`${AT}.url`, words.HTTPS_URL_SCHEME, 'http://acme.org/search')))
    expect(typeRules(withEntry(search({ url: 'https://acme.org/search' })))).toEqual(bad(words.searchUrlPlaceholder(AT, '%s', 'https://acme.org/search')))
  })

  it('says nothing of an absent or a non-text url, which the shape check and the https rule answer for', () => {
    expect(searchUrlRule(withEntry(search({ url: undefined })))).toEqual([])
    expect(urlOf(7)).toEqual([])
  })

  it('is left off for an entry synced before the table held it, and for a placeholder the table changes', () => {
    const old = { ...REAL }
    delete old.searchUrlRule
    expect(urlOf('https://acme.org/search', { target: old })).toEqual([])
    expect(urlOf('https://acme.org/{q}', { target: { ...REAL, searchUrlRule: { placeholder: '{q}' } } })).toEqual([])
    expect(urlOf('https://acme.org/%s', { target: { ...REAL, searchUrlRule: { placeholder: '{q}' } } })).toEqual(bad(words.searchUrlPlaceholder(AT, '{q}', 'https://acme.org/%s')))
  })

  it('does not hold the suggest address to it', () => {
    expect(typeRules(withEntry(search({ suggest: 'https://acme.org/suggest' })))).toEqual([])
  })
})

describe('the endpoint of a data source that gathers ipfs or bzz is a server alone', () => {
  const data = (endpoint: unknown, records: unknown = ['ipfs']) => (entry: Record<string, unknown>): void => {
    for (const key of Object.keys(entry)) delete entry[key]
    Object.assign(entry, { type: 'data-gathering', id: 'd', name: 'D', records, endpoint })
  }
  const findings = (endpoint: unknown, records?: unknown, options: Parameters<typeof withEntry>[2] = {}): ReturnType<typeof endpointOriginRule> => endpointOriginRule(withEntry(data(endpoint, records), {}, options))
  const refused = (endpoint: string): ReturnType<typeof problem>[] => bad(`${AT}.endpoint must be the address of a server alone on the default port, such as https://host, got "${endpoint}"`)
  const rule = REAL.endpointOriginRule as { pattern: string, records: string[], localHosts: string[] }

  it('reads the record types, the pattern and the hosts from the table the sync wrote', () => {
    expect(rule).toEqual({ pattern: '^https:\\/\\/[^/?#]+\\/?$', records: ['ipfs', 'bzz'], localHosts: ['localhost', '127.0.0.1', '[::1]'] })
  })

  it('takes a host alone, with or without the closing slash, for either record type, and the default port written out', () => {
    for (const records of [['ipfs'], ['bzz'], ['ipv4', 'bzz']]) for (const endpoint of ['https://gw.acme.org', 'https://gw.acme.org/', 'https://gw.acme.org:443']) expect(findings(endpoint, records), `${endpoint} ${records.join()}`).toEqual([])
  })

  it('refuses a path, a query, a fragment and another port, in the browser\'s words', () => {
    for (const endpoint of ['https://gw.acme.org/ipfs', 'https://gw.acme.org/?x=1', 'https://gw.acme.org#top', 'https://gw.acme.org:8443', 'https://gw.acme.org:8443/']) expect(findings(endpoint), endpoint).toEqual(refused(endpoint))
    expect(findings('https://gw.acme.org/ipfs', ['bzz'])).toEqual(refused('https://gw.acme.org/ipfs'))
  })

  it('lets a server on this computer name a port, since the browser dials it in a test build', () => {
    for (const endpoint of ['https://localhost:8443', 'https://127.0.0.1:9443', 'https://[::1]:9443']) expect(findings(endpoint), endpoint).toEqual([])
    expect(findings('https://localhost:8443/ipfs')).toEqual(refused('https://localhost:8443/ipfs'))
    expect(findings('https://192.168.1.2:8443')).toEqual(refused('https://192.168.1.2:8443'))
  })

  it('leaves an https record\'s endpoint, or any record type the browser does not ask at paths of its own, to take a path', () => {
    for (const records of [['https'], ['ipv4'], ['ipv4', 'ipv6'], []]) expect(findings('https://gw.acme.org/records/v1', records), records.join()).toEqual([])
    expect(findings('https://gw.acme.org:8443/records/v1', ['https'])).toEqual([])
  })

  it('says nothing without an endpoint, records that are no list, or an address the https rule refuses', () => {
    expect(findings(undefined)).toEqual([])
    expect(findings('https://gw.acme.org/ipfs', 'ipfs')).toEqual([])
    expect(findings('http://gw.acme.org/ipfs')).toEqual([])
    expect(findings('https://gw acme.org/ipfs')).toEqual([])
    expect(findings(7)).toEqual([])
  })

  it('says it after the https rule, as the browser does: an http address with a path is refused for its scheme only', () => {
    const at = (endpoint: string) => typeRules(withEntry(data(endpoint)))
    expect(at('http://gw.acme.org/ipfs')).toEqual(bad(words.httpsUrlRefused(`${AT}.endpoint`, words.HTTPS_URL_SCHEME, 'http://gw.acme.org/ipfs')))
    expect(at('https://gw.acme.org/ipfs')).toEqual(refused('https://gw.acme.org/ipfs'))
  })

  it('is left off for an entry synced before the table held it, and follows a record type the table adds', () => {
    const old = { ...REAL }
    delete old.endpointOriginRule
    expect(findings('https://gw.acme.org/ipfs', undefined, { target: old })).toEqual([])
    expect(findings('https://gw.acme.org/x', ['ipns'])).toEqual([])
    expect(findings('https://gw.acme.org/x', ['ipns'], { target: { ...REAL, endpointOriginRule: { ...rule, records: ['ipns'] } } })).toEqual(refused('https://gw.acme.org/x'))
  })
})
