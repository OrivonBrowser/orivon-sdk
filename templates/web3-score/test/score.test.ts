import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// A provider is files, so there is no page to run: these read the folder the way a client does and hold each file to the format.
const SCORE = fileURLToPath(new URL('../site/score/', import.meta.url))
const STANDARD = 'orivon-web3-score/1'
/** The top level of each subject's scale, and the levels at which `privacy: true` is allowed. */
const SCALES: Record<string, { top: number, privacy: number[] }> = {
  website: { top: 4, privacy: [4] },
  operation: { top: 5, privacy: [4, 5] },
  connection: { top: 3, privacy: [3] },
  integration: { top: 4, privacy: [4] }
}

const read = (...path: string[]): Record<string, any> => JSON.parse(readFileSync(join(SCORE, ...path), 'utf8'))
const provider = read('provider.json')
const buckets = Object.keys(SCALES).flatMap((subject) => {
  try {
    return readdirSync(join(SCORE, subject)).map((file) => ({ subject, file }))
  } catch {
    return []
  }
})

describe('{{name}}', () => {
  it('describes itself as the format asks', () => {
    expect(provider['standard']).toBe(STANDARD)
    expect(provider['name'].length).toBeGreaterThan(0)
    expect(provider['name'].length).toBeLessThanOrEqual(80)
    expect([1, 2]).toContain(provider['bucketHexChars'])
  })

  it('holds at least one bucket of verdicts', () => {
    expect(buckets.length).toBeGreaterThan(0)
  })

  it.each(buckets)('$subject/$file repeats its path and files each verdict in the bucket its identifier hashes to', ({ subject, file }) => {
    const bucket = read(subject, file)
    expect(bucket['standard']).toBe(STANDARD)
    expect(bucket['subject']).toBe(subject)
    expect(`${String(bucket['bucket'])}.json`).toBe(file)
    expect(String(bucket['bucket'])).toHaveLength(provider['bucketHexChars'])
    const ids = new Set<string>()
    for (const entry of bucket['entries']) {
      expect(createHash('sha256').update(entry['id'], 'utf8').digest('hex').slice(0, provider['bucketHexChars'])).toBe(bucket['bucket'])
      expect(ids.has(entry['id'])).toBe(false)
      ids.add(entry['id'])
      expect(entry['name'].length).toBeGreaterThan(0)
      expect(entry['name'].length).toBeLessThanOrEqual(80)
      expect(entry['evaluated']).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      const { level, privacy = false } = entry['trustlessity']
      expect(Number.isInteger(level) && level >= 1 && level <= SCALES[subject]!.top).toBe(true)
      expect(privacy === false || SCALES[subject]!.privacy.includes(level)).toBe(true)
      expect((entry['summary'] ?? '').length).toBeLessThanOrEqual(600)
      expect((entry['warnings'] ?? []).length).toBeLessThanOrEqual(8)
    }
  })
})
