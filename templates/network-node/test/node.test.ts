import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { checkResult } from '@orivon/standards'
import { createTestHost, loadEntry, runCodeVectors } from '@orivon/integration/test-host'
import type { TestHost } from '@orivon/integration/test-host'

const SITE = fileURLToPath(new URL('../site/', import.meta.url))
const manifest = JSON.parse(readFileSync(join(SITE, '.well-known', 'orivon.json'), 'utf8'))
const RICH = `0x${'aa'.repeat(20)}`

async function loaded () {
  const t = createTestHost({ manifest, entryId: 'node' })
  await loadEntry(SITE, 'index.html', t.host)
  const answer = (name: string, ...args: unknown[]): Promise<unknown> => {
    const fn = t.provided['ETH_NET_0_1_READONLY']?.[name]
    if (fn === undefined) throw new Error(`the page provides no ${name}`)
    return Promise.resolve(fn(t.context(), ...args))
  }
  return { t, answer }
}

/** What the browser does with an answer before the asker sees it: it must fit the shape the standard declares. */
function fits (t: TestHost, name: string, value: unknown): unknown {
  const spec = t.registry.lookup('ETH_NET_0_1')?.functions[name]
  if (spec === undefined) throw new Error(`ETH_NET_0_1 has no ${name}`)
  return checkResult(spec, value)
}

describe('{{name}}', () => {
  it('passes the official vectors of ETH_NET_0_1_READONLY', async () => {
    const { t } = await loaded()
    const report = await runCodeVectors(t, 'ETH_NET_0_1_READONLY')
    expect(report.failed, report.format()).toEqual([])
    t.close()
  })

  it('answers what the table holds, in the shape the standard declares', async () => {
    const { t, answer } = await loaded()
    expect(await answer('chainId')).toBe(1)
    expect(await answer('getBalance', RICH)).toBe('0xde0b6b3a7640000')
    expect(await answer('getBalance', `0x${'bb'.repeat(20)}`)).toBe('0x0')
    expect(await answer('getTransactionCount', RICH, 'latest')).toBe(7)
    const head = await answer('getBlock', 'latest')
    expect(fits(t, 'getBlock', head)).toMatchObject({ ok: true })
    expect(fits(t, 'getCode', await answer('getCode', RICH))).toMatchObject({ ok: true })
    expect(fits(t, 'getStorageAt', await answer('getStorageAt', RICH, '0x0'))).toMatchObject({ ok: true })
    expect(await answer('getBlock', '0x1')).toBeNull()
    t.close()
  })

  it('refuses what is not a form, a range too wide, and answers unavailable for what the table cannot know', async () => {
    const { t, answer } = await loaded()
    await expect(answer('getBalance', 'not an address')).rejects.toMatchObject({ code: 'invalid' })
    await expect(answer('call', { to: RICH, value: '1000' })).rejects.toMatchObject({ code: 'invalid' })
    await expect(answer('getLogs', { fromBlock: '0x0', toBlock: '0x1000' })).rejects.toMatchObject({ code: 'limit' })
    await expect(answer('call', { to: RICH })).rejects.toMatchObject({ code: 'unavailable' })
    await expect(answer('getBalance', RICH, '0x1')).rejects.toMatchObject({ code: 'unavailable' })
    t.close()
  })
})
