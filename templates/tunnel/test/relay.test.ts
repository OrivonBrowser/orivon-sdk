import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createTestHost, loadEntry } from '@orivon/integration/test-host'

const SITE = fileURLToPath(new URL('../site/', import.meta.url))
const manifest = JSON.parse(readFileSync(join(SITE, '.well-known', 'orivon.json'), 'utf8'))
const target = { host: 'example.com', port: 80, isolation: 'one-identity' }

/** A page loaded into a fake browser whose `net.connect` is scripted: it records what it was asked and answers with `socket`. */
async function loaded (socket?: { readable: ReadableStream<Uint8Array>, writable: WritableStream<Uint8Array> }) {
  const asked: unknown[] = []
  const unused = async (): Promise<never> => { throw new Error('this test scripts connect alone') }
  const net = socket === undefined ? undefined : { connect: async (options: unknown) => { asked.push(options); return socket }, connectSecure: unused, lookup: unused }
  const t = createTestHost({ manifest, entryId: 'relay', ...(net === undefined ? {} : { net: net as never }) })
  await loadEntry(SITE, 'index.html', t.host)
  return { t, asked }
}

describe('{{name}}', () => {
  it('registers the opener the browser calls for each connection', async () => {
    const { t } = await loaded()
    expect(t.opener).toBeTypeOf('function')
    t.close()
  })

  it('opens a socket to the target and hands its streams back', async () => {
    const socket = { readable: new ReadableStream<Uint8Array>(), writable: new WritableStream<Uint8Array>() }
    const { t, asked } = await loaded(socket)
    const stream = await t.opener?.(target)
    expect(asked).toEqual([{ host: 'example.com', port: 80 }])
    expect(stream?.readable).toBe(socket.readable)
    expect(stream?.writable).toBe(socket.writable)
    t.close()
  })

  it('refuses unavailable when the host holds no network, and writes nothing to a log', async () => {
    const { t } = await loaded()
    await expect(t.opener?.(target)).rejects.toMatchObject({ code: 'unavailable' })
    expect(t.logs).toEqual([])
    t.close()
  })
})
