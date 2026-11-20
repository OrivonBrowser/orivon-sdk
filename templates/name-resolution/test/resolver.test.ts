import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createTestHost, loadEntry, runCodeVectors } from '@orivon/integration/test-host'

const SITE = fileURLToPath(new URL('../site/', import.meta.url))
const manifest = JSON.parse(readFileSync(join(SITE, '.well-known', 'orivon.json'), 'utf8'))

async function loaded () {
  const t = createTestHost({ manifest, entryId: 'names' })
  await loadEntry(SITE, 'index.html', t.host)
  return t
}

describe('{{name}}', () => {
  it('passes the official vectors of {{codes}}', async () => {
    const t = await loaded()
    const report = await runCodeVectors(t, '{{codes}}')
    expect(report.failed, report.format()).toEqual([])
    t.close()
  })

  it('answers a name of its table with the records the table holds', async () => {
    const t = await loaded()
    const resolve = t.provided['{{codes}}']?.['resolve']
    expect(await resolve?.(t.context(), 'shop{{namespace}}')).toMatchObject({ ownerDefault: null, records: [{ type: 'ipfs', value: expect.stringMatching(/^ipfs:\/\/bafy/) }], provenance: { proven: false } })
    expect(await resolve?.(t.context(), 'docs{{namespace}}')).toMatchObject({ ownerDefault: null, records: [{ type: 'ipv4', value: '93.184.216.34' }], provenance: { proven: false } })
    t.close()
  })

  it('answers a name that is not in the table with no records, and refuses what is not a name', async () => {
    const t = await loaded()
    const resolve = t.provided['{{codes}}']?.['resolve']
    expect(await resolve?.(t.context(), 'nobody{{namespace}}')).toMatchObject({ ownerDefault: null, records: [] })
    await expect(resolve?.(t.context(), 'not a name!')).rejects.toMatchObject({ code: 'invalid' })
    t.close()
  })
})
