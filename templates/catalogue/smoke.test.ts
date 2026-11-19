import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CID } from 'multiformats/cid'
import * as raw from 'multiformats/codecs/raw'
import { sha256 } from 'multiformats/hashes/sha2'
import { describe, expect, it } from 'vitest'
import { smokeTemplate } from '../../scripts/smoke-templates.ts'

describe('catalogue', () => {
  it('goes from init to a listing the Store reads, and keeps its frozen CID', async () => {
    const result = await smokeTemplate('catalogue')
    expect(result.problems).toEqual([])
  }, 180_000)

  it('names the feed file it ships by its own CID', async () => {
    const folder = import.meta.dirname
    const manifest = JSON.parse(readFileSync(join(folder, 'site', '.well-known', 'orivon.json'), 'utf8')) as { integrations: { feed?: string }[] }
    const bytes = readFileSync(join(folder, 'site', 'catalogue.json'))
    const cid = CID.createV1(raw.code, await sha256.digest(bytes))
    expect(manifest.integrations[0]?.feed).toBe(`ipfs://${cid.toString()}`)
  })
})
