import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { problem } from '../src/findings.ts'
import { scoreFilesRule } from '../src/rules/score-files.ts'
import * as words from '../src/words.ts'
import { olderEntry, withRoot } from './support.ts'

const ID_A = `sha256:${'a'.repeat(64)}`
const ID_B = `sha256:${'b'.repeat(64)}`
// The bucket is the first characters of the hash of the whole identifier, `sha256:` included: pinned here so the test does not use the code it checks.
const BUCKET_A = '9f'
const BUCKET_B = '79'

const provider = (chars = 2): string => JSON.stringify({ standard: 'orivon-web3-score/1', name: 'Acme', bucketHexChars: chars })
const bucketFile = (subject: string, bucket: string, ...ids: string[]): string => JSON.stringify({ standard: 'orivon-web3-score/1', subject, bucket, entries: ids.map((id) => ({ id })) })
const declares = (manifest: Record<string, unknown>): void => {
  manifest['integrations'] = [{ type: 'web3-score', id: 's', name: 'S', address: 'https://acme.org/score', outputs: ['website'] }]
}
const run = (files: Record<string, string>, options: Parameters<typeof withRoot>[2] = {}) => scoreFilesRule(withRoot(declares, files, options))

describe('a verdict filed in the wrong bucket', () => {
  it('is a problem naming the bucket and the file it belongs in, at the file it was found in', () => {
    expect(run({ 'score/provider.json': provider(), [`score/website/${BUCKET_B}.json`]: bucketFile('website', BUCKET_B, ID_A) })).toEqual([
      problem(`score/website/${BUCKET_B}.json`, words.scoreWrongBucket('entries[0]', ID_A, BUCKET_B, BUCKET_A, `score/website/${BUCKET_A}.json`))
    ])
    expect(words.scoreWrongBucket('entries[0]', ID_A, '79', '9f', 'score/website/9f.json')).toBe(`entries[0].id "${ID_A}" is filed in bucket 79, and a client asks bucket 9f for it: move the verdict to score/website/9f.json`)
  })

  it('takes a verdict in its own bucket, in each subject folder', () => {
    expect(run({
      'score/provider.json': provider(),
      [`score/website/${BUCKET_A}.json`]: bucketFile('website', BUCKET_A, ID_A),
      [`score/operation/${BUCKET_B}.json`]: bucketFile('operation', BUCKET_B, ID_B)
    })).toEqual([])
  })

  it('names each misfiled verdict of a file by its place in it', () => {
    const found = run({ 'score/provider.json': provider(), [`score/integration/${BUCKET_A}.json`]: bucketFile('integration', BUCKET_A, ID_A, ID_B) })
    expect(found).toEqual([problem(`score/integration/${BUCKET_A}.json`, words.scoreWrongBucket('entries[1]', ID_B, BUCKET_A, BUCKET_B, `score/integration/${BUCKET_B}.json`))])
  })

  it('cuts the hash at the width the provider declares, one character or two', () => {
    const one = createHash('sha256').update(ID_A).digest('hex').slice(0, 1)
    expect(one).toBe(BUCKET_A.slice(0, 1))
    expect(run({ 'score/provider.json': provider(1), [`score/website/${one}.json`]: bucketFile('website', one, ID_A) })).toEqual([])
    expect(run({ 'score/provider.json': provider(1), [`score/website/${BUCKET_A}.json`]: bucketFile('website', BUCKET_A, ID_A) })).toHaveLength(1)
  })

  it('reads a provider published at the root of the site as well as one in the score folder', () => {
    expect(run({ 'provider.json': provider(), [`website/${BUCKET_B}.json`]: bucketFile('website', BUCKET_B, ID_A) })).toEqual([
      problem(`website/${BUCKET_B}.json`, words.scoreWrongBucket('entries[0]', ID_A, BUCKET_B, BUCKET_A, `website/${BUCKET_A}.json`))
    ])
  })

  it('says nothing without a web3-score entry, without a provider.json, with a width the browser refuses, or for a file that is no list of verdicts', () => {
    const files = { 'score/provider.json': provider(), [`score/website/${BUCKET_B}.json`]: bucketFile('website', BUCKET_B, ID_A) }
    expect(scoreFilesRule(withRoot(() => {}, files))).toEqual([])
    expect(run({ [`score/website/${BUCKET_B}.json`]: bucketFile('website', BUCKET_B, ID_A) })).toEqual([])
    expect(run({ 'score/provider.json': provider(3), [`score/website/${BUCKET_B}.json`]: bucketFile('website', BUCKET_B, ID_A) })).toEqual([])
    expect(run({ 'score/provider.json': provider(), 'score/website/zz.json': 'not json', 'score/website/yy.json': '{"entries": 3}', 'score/website/xx.json': '{"entries": [{"name": "no id"}, 7]}' })).toEqual([])
  })

  it('leaves the rule off for an entry synced before the table held it', () => {
    const old = olderEntry()
    delete old.scoreFilesRule
    expect(run({ 'score/provider.json': provider(), [`score/website/${BUCKET_B}.json`]: bucketFile('website', BUCKET_B, ID_A) }, { target: old })).toEqual([])
  })
})
