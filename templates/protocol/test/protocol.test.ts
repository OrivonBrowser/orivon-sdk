import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createTestHost, loadEntry, runCodeVectors } from '@orivon/integration/test-host'

const SITE = fileURLToPath(new URL('../site/', import.meta.url))
const manifest = JSON.parse(readFileSync(join(SITE, '.well-known', 'orivon.json'), 'utf8'))
const decoder = new TextDecoder()

async function loaded () {
  const t = createTestHost({ manifest, entryId: 'pages' })
  await loadEntry(SITE, 'index.html', t.host)
  const serve = t.provided['PROTOCOL_0_1']
  return { t, canonical: serve?.['canonical'], mount: serve?.['mount'], read: serve?.['read'] }
}

describe('{{name}}', () => {
  it('passes the official vectors of PROTOCOL_0_1', async () => {
    const { t } = await loaded()
    const report = await runCodeVectors(t, 'PROTOCOL_0_1')
    expect(report.failed, report.format()).toEqual([])
    t.close()
  })

  it('writes a name one way and says in words what is not a name', async () => {
    const { t, canonical } = await loaded()
    expect(await canonical?.(t.context(), '{{scheme}}', 'Hello')).toEqual({ name: 'hello', refusal: null })
    expect(await canonical?.(t.context(), '{{scheme}}', 'not a name!')).toMatchObject({ name: null })
    t.close()
  })

  it('mounts a name of the table, answers not-found for another, and refuses a scheme that is not its own', async () => {
    const { t, mount } = await loaded()
    expect(await mount?.(t.context(), '{{scheme}}', 'hello', 'key')).toMatchObject({ problem: null, identity: '{{scheme}}:hello' })
    expect(await mount?.(t.context(), '{{scheme}}', 'nobody', 'key')).toMatchObject({ mountId: null, problem: 'not-found' })
    await expect(mount?.(t.context(), 'other', 'hello', 'key')).rejects.toMatchObject({ code: 'invalid' })
    t.close()
  })

  it('reads a page in slices, and answers 404 for a path the table lacks', async () => {
    const { t, mount, read } = await loaded()
    const { mountId } = await mount?.(t.context(), '{{scheme}}', 'hello', 'key') as { mountId: string }
    const whole = await read?.(t.context(), mountId, '/', '', 0, 1_048_576) as { status: number, size: number, bytes: Uint8Array, end: boolean }
    expect(whole).toMatchObject({ status: 200, end: true })
    expect(decoder.decode(whole.bytes)).toContain('Hello from')
    const first = await read?.(t.context(), mountId, '/', '', 0, 10) as { bytes: Uint8Array, end: boolean }
    expect(first.bytes).toHaveLength(10)
    expect(first.end).toBe(false)
    expect(await read?.(t.context(), mountId, '/missing', '', 0, 100)).toMatchObject({ status: 404, end: true })
    await expect(read?.(t.context(), 'no-such-mount', '/', '', 0, 100)).rejects.toMatchObject({ code: 'invalid' })
    t.close()
  })
})
