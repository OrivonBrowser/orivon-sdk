import { describe, expect, it } from 'vitest'
import { warning } from '../src/findings.ts'
import { PLACEHOLDER_DOMAINS, isPlaceholderGit, isPlaceholderHost } from '../src/git-address.ts'
import { entryPlaceholders, manifestPlaceholders, placeholderRule } from '../src/rules/placeholder.ts'
import { MANIFEST_PATH } from '../src/site.ts'
import * as words from '../src/words.ts'
import { goodManifest, withEntry } from './support.ts'

const AT = 'integrations[0]'
const entryOf = (fields: Record<string, unknown>) => (entry: Record<string, unknown>): void => {
  for (const key of Object.keys(entry)) delete entry[key]
  Object.assign(entry, fields)
}
const said = (at: string, key: string, value: string): ReturnType<typeof warning> => warning(MANIFEST_PATH, words.placeholderAddress(`${at}.${key}`, value, words.PLACEHOLDER_USE[key] as string))

describe('an address that is a placeholder in a data member', () => {
  it('warns of the three addresses the data templates write, each with what to set it to', () => {
    const search = { type: 'search', id: 's', name: 'S', url: 'https://example.com/search?q=%s', suggest: 'https://example.com/suggest?q=%s' }
    expect(placeholderRule(withEntry(entryOf(search)))).toEqual([said(AT, 'url', search.url), said(AT, 'suggest', search.suggest)])
    expect(placeholderRule(withEntry(entryOf({ type: 'web3-score', id: 's', name: 'S', address: 'https://example.com/score' })))).toEqual([said(AT, 'address', 'https://example.com/score')])
    expect(placeholderRule(withEntry(entryOf({ type: 'data-gathering', id: 'd', name: 'D', records: ['ipv4'], endpoint: 'https://example.org' })))).toEqual([said(AT, 'endpoint', 'https://example.org')])
  })

  it('warns of every host the git placeholder names, example.net among them, and of a host under one', () => {
    expect(PLACEHOLDER_DOMAINS).toContain('example.net')
    for (const host of ['example.com', 'example.net', 'example.org', 'find.example.org', 'Search.Example.COM', 'a.invalid', 'x.test']) expect(isPlaceholderHost(host), host).toBe(true)
    for (const host of ['acme.org', 'notexample.com', 'example.com.acme.org', 'localhost']) expect(isPlaceholderHost(host), host).toBe(false)
    expect(isPlaceholderGit('https://example.net/acme/names.git')).toBe(true)
  })

  it('says nothing of a real host, an ENS name, an ipfs address, an address that is no URL or a member of another type', () => {
    for (const address of ['https://acme.org/score', 'scores.acme.eth', 'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi', 'example.com', '']) {
      expect(placeholderRule(withEntry(entryOf({ type: 'web3-score', id: 's', name: 'S', address }))), address).toEqual([])
    }
    expect(placeholderRule(withEntry(entryOf({ type: 'catalogue', id: 'c', name: 'C', feed: 'https://example.com/c.json' })))).toEqual([])
    expect(placeholderRule(withEntry(entryOf({ type: 'search', id: 's', name: 'S', url: 7 })))).toEqual([])
  })

  it('reads a manifest as init writes it: each entry, in order, and no entry that is no object', () => {
    const manifest = goodManifest()
    ;(manifest['integrations'] as unknown[]).push({ type: 'search', id: 's', name: 'S', url: 'https://example.com/search?q=%s' }, 'x', null)
    expect(manifestPlaceholders(manifest)).toEqual([said('integrations[1]', 'url', 'https://example.com/search?q=%s')])
    expect(entryPlaceholders({ type: 'search', url: 'https://example.com/s?q=%s' }, 'integrations[3]')).toEqual([said('integrations[3]', 'url', 'https://example.com/s?q=%s')])
    expect(manifestPlaceholders({})).toEqual([])
  })
})
