import { describe, expect, it } from 'vitest'
import type { CompatEntry } from '../src/compat.ts'
import { problem } from '../src/findings.ts'
import { searchKeywordRule, searchUrlRule } from '../src/rules/search.ts'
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
const urlOf = (url: unknown, target: CompatEntry = REAL): ReturnType<typeof searchUrlRule> => searchUrlRule(withEntry(search({ url }), {}, { target }))
const refused = (url: string, reason: string): ReturnType<typeof problem>[] => bad(words.httpsUrlRefused(`${AT}.url`, reason, url))

describe('a search url, held to searchUrlRejection as the synced Orivon holds it', () => {
  it('reads the placeholder, the length, the scheme grammar and the keyword grammar from the table the sync wrote', () => {
    expect(REAL.searchUrlRule).toEqual({ placeholder: '%s', maxLength: 2048, scheme: '^[a-z][a-z0-9]{0,30}$', keyword: '^[A-Za-z0-9._-]+$' })
  })

  it('takes an https address, and one of a scheme the browser opens and does not keep for itself, with the query once outside the host', () => {
    for (const url of ['https://acme.org/search?q=%s', 'https://acme.org/%s', 'https://acme.org/s#%s', 'web3search://acme/find?q=%s', 'acme://index/%s']) {
      expect(typeRules(withEntry(search({ url }))), url).toEqual([])
    }
  })

  it('refuses a scheme that is not https and that the browser keeps or cannot open, in its words', () => {
    for (const url of ['http://acme.org/?q=%s', 'ftp://acme.org/%s', 'orivon-x://acme/%s', 'chrome-search://acme/%s', 'Acme://acme/%s', 'acme.org/?q=%s']) {
      expect(urlOf(url), url).toEqual(refused(url, words.SEARCH_URL_SCHEME))
    }
  })

  it('refuses no placeholder and two, the query in the host, a user name, no host and a text that is no URL, in the browser\'s order', () => {
    expect(urlOf('https://acme.org/search')).toEqual(refused('https://acme.org/search', words.searchUrlOnce('%s')))
    expect(urlOf('https://acme.org/?q=%s&r=%s')).toEqual(refused('https://acme.org/?q=%s&r=%s', words.searchUrlOnce('%s')))
    expect(urlOf('https://%s.acme.org/')).toEqual(refused('https://%s.acme.org/', words.SEARCH_URL_QUERY_IN_HOST))
    expect(urlOf('https://me@acme.org/?q=%s')).toEqual(refused('https://me@acme.org/?q=%s', words.HTTPS_URL_CREDENTIALS))
    expect(urlOf('acme:///find/%s')).toEqual(refused('acme:///find/%s', words.SEARCH_URL_NO_HOST))
    expect(urlOf('https://[acme/?q=%s')).toEqual(refused('https://[acme/?q=%s', words.HTTPS_URL_NOT_ABSOLUTE))
  })

  it('refuses an address too long, with whitespace or with a character a person cannot see', () => {
    const long = `https://acme.org/?q=%s&${'a'.repeat(2048)}`
    expect(urlOf(long)).toEqual(refused(long, words.httpsUrlLength(2048)))
    expect(urlOf('https://acme.org/?q= %s')).toEqual(refused('https://acme.org/?q= %s', words.HTTPS_URL_UNSAFE))
    expect(urlOf('https://acme.org/?q=%s\u200b')).toEqual(refused('https://acme.org/?q=%s\u200b', words.HTTPS_URL_UNSAFE))
  })

  it('says nothing of an absent url, which the shape check answers for, and that a url is text', () => {
    expect(searchUrlRule(withEntry(search({ url: undefined })))).toEqual([])
    expect(urlOf(7)).toEqual(bad(words.mustBeString(`${AT}.url`, 7)))
  })

  it('holds the url to the https rule and the placeholder against an Orivon synced before it had a rule of its own', () => {
    const older: CompatEntry = { ...REAL, searchUrlRule: { placeholder: '%s' } }
    expect(urlOf('acme://index/%s', older)).toEqual(bad(words.httpsUrlRefused(`${AT}.url`, words.HTTPS_URL_SCHEME, 'acme://index/%s')))
    expect(urlOf('https://acme.org/search', older)).toEqual(bad(words.searchUrlPlaceholder(AT, '%s', 'https://acme.org/search')))
    const oldest = { ...REAL }
    delete oldest.searchUrlRule
    expect(urlOf('https://acme.org/search', oldest)).toEqual([])
  })

  it('does not hold the suggest address to it', () => {
    expect(typeRules(withEntry(search({ suggest: 'https://acme.org/suggest' })))).toEqual([])
    expect(typeRules(withEntry(search({ suggest: 'acme://suggest' })))).toEqual(bad(words.httpsUrlRefused(`${AT}.suggest`, words.HTTPS_URL_SCHEME, 'acme://suggest')))
  })
})

describe('a search keyword, as the browser reads it', () => {
  const keyword = (value: unknown, target: CompatEntry = REAL): ReturnType<typeof searchKeywordRule> => searchKeywordRule(withEntry(search({ keyword: value }), {}, { target }))

  it('takes 1 to 20 letters, digits, dots, underscores or hyphens', () => {
    for (const value of ['g', 'web3.find_x-y', 'a'.repeat(20)]) expect(keyword(value), value).toEqual([])
    expect(typeRules(withEntry(search({ keyword: 'g' })))).toEqual([])
  })

  it('names one with a space, a colon, one too long, an empty one and one that is no text, in the browser\'s words', () => {
    for (const value of ['a b', 'g:', 'a'.repeat(21), '', 7]) expect(keyword(value), String(value)).toEqual(bad(words.searchKeywordGrammar(AT, 20, value)))
  })

  it('checks nothing against an Orivon whose search has no keyword', () => {
    expect(keyword('a b', { ...REAL, searchUrlRule: { placeholder: '%s' } })).toEqual([])
  })
})
