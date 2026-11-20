import { describe, expect, it } from 'vitest'
import { problem } from '../src/findings.ts'
import { httpsUrlRejection, httpsUrlRule } from '../src/rules/https-url.ts'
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
