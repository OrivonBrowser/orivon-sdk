import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// A catalogue is a file, so there is no page to run: this reads the feed the way the browser does and holds it to the format.
const SITE = fileURLToPath(new URL('../site/', import.meta.url))
const manifest = JSON.parse(readFileSync(join(SITE, '.well-known', 'orivon.json'), 'utf8'))
const feed = JSON.parse(readFileSync(join(SITE, 'catalogue.json'), 'utf8'))
const MAX_ENTRIES = 2000
const MAX_FEED_BYTES = 1_048_576
const ENS_NAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){1,8}eth$/
const CID = /^ipfs:\/\/(?:b[a-z2-7]{20,200}|Qm[1-9A-HJ-NP-Za-km-z]{44})$/
const oneLine = (text: unknown, max: number): boolean => typeof text === 'string' && text.length > 0 && [...text].length <= max && !/[\n\t]/.test(text)

describe('{{name}}', () => {
  it('names its feed by content address, which a feed can only be read by', () => {
    expect(manifest.integrations[0].feed).toMatch(CID)
  })

  it('is a feed in the format, within its limits', () => {
    expect(readFileSync(join(SITE, 'catalogue.json')).length).toBeLessThanOrEqual(MAX_FEED_BYTES)
    expect(feed.format).toBe('orivon-catalogue/1')
    expect(oneLine(feed.name, 80)).toBe(true)
    expect(feed.entries.length).toBeLessThanOrEqual(MAX_ENTRIES)
  })

  it('lists each site once, with a name and an address the browser can open', () => {
    const seen = new Set<string>()
    for (const entry of feed.entries) {
      expect(ENS_NAME.test(entry.address) || CID.test(entry.address), entry.address).toBe(true)
      expect(seen.has(entry.address)).toBe(false)
      seen.add(entry.address)
      expect(oneLine(entry.name, 80)).toBe(true)
      if (entry.summary !== undefined) expect(oneLine(entry.summary, 280)).toBe(true)
      for (const list of Object.values(entry.provides ?? {}) as unknown[][]) expect(list.length).toBeLessThanOrEqual(16)
    }
  })
})
