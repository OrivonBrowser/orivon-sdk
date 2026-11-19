import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createTestHost, loadEntry, runCodeVectors } from '../src/test-host/index.ts'
import type { TestHost } from '../src/test-host/index.ts'

const SITE = join(import.meta.dirname, 'fixtures', 'names-site')
const manifest = JSON.parse(await readFile(join(SITE, '.well-known', 'orivon.json'), 'utf8')) as { integrations: never[] }

let open: TestHost | undefined
const start = (): TestHost => (open = createTestHost({ manifest, entryId: 'acme-names' }))
afterEach(() => {
  open?.close()
  open = undefined
})

const failure = (call: () => unknown): { code?: unknown, message?: string } => {
  try {
    call()
  } catch (error) {
    return error as { code?: unknown, message?: string }
  }
  return {}
}

describe('a name resolver written with the helper, loaded from its site folder', () => {
  it('provides NAMES_0_3 and passes the official offline vector', async () => {
    const t = start()
    await loadEntry(SITE, 'index.html', t.host)
    expect(Object.keys(t.provided)).toEqual(['NAMES_0_3'])
    const report = await runCodeVectors(t, 'NAMES_0_3')
    expect(report).toMatchObject({ code: 'NAMES_0_3', passed: 1, answered: 0, ran: 1, skipped: 1, failed: [] })
    expect(report.format()).toBe('')
  })

  it('answers a lookup, and the line it gave progress is recorded', async () => {
    const t = start()
    await loadEntry(SITE, 'index.html', t.host)
    const answer = await t.provided['NAMES_0_3']?.['resolve']?.(t.context(), 'shop.acme')
    expect(answer).toEqual({ ownerDefault: null, records: [{ type: 'ipv4', value: '93.184.216.34' }], provenance: { by: 'Acme names', proven: false } })
    expect(t.progress).toEqual([{ detail: 'Looking up shop.acme' }])
  })

  it('fails the live vector with the browser\'s words when it answers a record type the standard does not list', async () => {
    const t = start()
    await loadEntry(SITE, 'wrong-record.html', t.host)
    expect((await runCodeVectors(t, 'NAMES_0_3')).failed, 'the offline vector alone cannot see it').toEqual([])
    const report = await runCodeVectors(t, 'NAMES_0_3', { includeLive: true })
    expect(report.failed).toHaveLength(1)
    expect(report.failed[0]?.reason).toMatch(/^the answer breaks the declared shape: result\.records\[0\]\.type: not one of contentHash, ipfs,/)
    expect(report.format()).toBe(`[integrations] Acme names failed its tests for NAMES_0_3: resolve ${report.failed[0]?.reason}`)
  })

  it('fails a vector that is answered where the standard says invalid', async () => {
    const t = start()
    t.host.provide('NAMES_0_3', { resolve: async () => ({ ownerDefault: null, records: [], provenance: { by: 'x', proven: false } }) })
    const report = await runCodeVectors(t, 'NAMES_0_3')
    expect(report.failed).toEqual([{ fn: 'resolve', reason: 'answered, expected invalid' }])
  })

  it('fails every vector as unavailable when nothing was provided for the code', async () => {
    const t = start()
    const report = await runCodeVectors(t, 'NAMES_0_3')
    expect(report.failed).toEqual([{ fn: 'resolve', reason: 'rejected with unavailable, expected invalid' }])
  })

  it('runs a classic inline script against window.orivonIntegration with no helper, and skips a tag that is not a script', async () => {
    const t = start()
    await loadEntry(SITE, 'bare.html', t.host)
    expect(Object.keys(t.provided)).toEqual(['NAMES_0_3'])
  })

  it('runs the page again on a second load, in a host of its own', async () => {
    const first = start()
    await loadEntry(SITE, 'index.html', first.host)
    first.close()
    const second = start()
    await loadEntry(SITE, 'index.html', second.host)
    expect(Object.keys(second.provided)).toEqual(['NAMES_0_3'])
  })

  it('runs the classic scripts of one page in a scope of their own, so the same page loads twice in one process', async () => {
    for (const round of [1, 2]) {
      const t = start()
      await loadEntry(SITE, 'classic.html', t.host)
      const answer = await t.provided['NAMES_0_3']?.['resolve']?.(t.context(), 'shop.acme') as { records: object[] }
      expect(Object.getPrototypeOf(answer), 'an answer is made of this realm\'s objects').toBe(Object.prototype)
      expect(Object.getPrototypeOf(answer.records)).toBe(Array.prototype)
      expect(Object.getPrototypeOf(answer.records[0])).toBe(Object.prototype)
      expect(t.logs, `round ${String(round)}`).toEqual([{ level: 'warn', text: 'shop.acme asked 1 times, origin shop.acme, seen object,object,function,function,function' }])
      expect('TABLE' in globalThis || 'SEEN' in globalThis || 'calls' in globalThis).toBe(false)
      t.close()
      open = undefined
    }
  })

  it('gives the caller a refusal a classic script threw as an Error of this process, with its code', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'orivon-integration-site-'))
    const t = start()
    await writeFile(join(dir, 'index.html'), `<script>window.orivonIntegration.provide('NAMES_0_3', {
      resolve: async () => { throw Object.assign(new Error('no such name'), { code: 'invalid' }) }
    })</script>`)
    await loadEntry(dir, 'index.html', t.host)
    const error = await Promise.resolve(t.provided['NAMES_0_3']?.['resolve']?.(t.context(), 'x')).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(Error)
    expect(error).toMatchObject({ code: 'invalid', message: 'no such name' })
  })

  it('hands a script error to the caller as an Error of this process, with the message and the stack the script gave it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'orivon-integration-site-'))
    const t = start()
    await writeFile(join(dir, 'index.html'), '<script>\n  throw new TypeError("no table")\n</script>')
    const error = await loadEntry(dir, 'index.html', t.host).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(Error)
    expect(error).toMatchObject({ name: 'TypeError', message: 'no table' })
    expect((error as Error).stack).toContain(join(dir, 'index.html'))
  })

  it('refuses a script that is not a file of the site', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'orivon-integration-site-'))
    const t = start()
    await writeFile(join(dir, 'index.html'), '<script type="module" src="../elsewhere.js"></script>')
    await expect(loadEntry(dir, 'index.html', t.host)).rejects.toThrow('is not a file of the site')
    await writeFile(join(dir, 'index.html'), '<script src="https://example.test/a.js"></script>')
    await expect(loadEntry(dir, 'index.html', t.host)).rejects.toThrow('is not a file of the site')
  })

  it('refuses to provide a code its entry does not declare', async () => {
    const t = start()
    await loadEntry(SITE, 'index.html', t.host)
    expect(failure(() => t.host.provide('NAMES_0_1', { resolve: async () => null }))).toMatchObject({ code: 'invalid', message: 'NAMES_0_1 is not a code this integration provides' })
  })
})
