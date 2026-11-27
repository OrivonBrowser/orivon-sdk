import { afterEach, describe, expect, it } from 'vitest'
import { serveSite } from './site.ts'
import type { Site } from './site.ts'

// The loopback site holds a response until a test lets it go, so a test keeps a state for as long as it needs it instead of racing a
// timer. These tests need no browser: they read the site with `fetch`.

const open: Site[] = []
afterEach(async () => { for (const site of open.splice(0)) await site.close() })

async function started (options: Parameters<typeof serveSite>[0]): Promise<Site> {
  const site = await serveSite(options)
  open.push(site)
  return site
}

/** Whether `promise` settles within `ms`: a lower bound on a wait that must not end, so a slow machine cannot turn a pass into a failure. */
const settlesWithin = async (promise: Promise<unknown>, ms: number): Promise<boolean> => Promise.race([promise.then(() => true, () => true), new Promise<boolean>((resolve) => { setTimeout(() => { resolve(false) }, ms) })])

describe('a response held until the test releases it', () => {
  it('is not answered while held, and is answered at once when released', async () => {
    const site = await started({ delays: { '/site.css': 'held' } })
    const asked = fetch(`${site.url}site.css`).then(async (answer) => answer.text())
    expect(await settlesWithin(asked, 400), 'answered while held').toBe(false)
    expect(site.sent['/site.css']).toBeUndefined()
    site.release('/site.css')
    expect(await asked).toContain('background')
    expect(site.sent['/site.css']).toBeTypeOf('number')
  })

  it('is answered at once when it was released before it was asked for', async () => {
    const site = await started({ delays: { '/site.css': 'held' } })
    site.release('/site.css')
    expect(await (await fetch(`${site.url}site.css`)).text()).toContain('background')
  })

  it('lets every request for the path go on release, and every later one at once', async () => {
    const site = await started({ delays: { '/site.css': 'held' } })
    const first = fetch(`${site.url}site.css`).then(async (answer) => answer.status)
    const second = fetch(`${site.url}site.css`).then(async (answer) => answer.status)
    expect(await settlesWithin(Promise.all([first, second]), 300)).toBe(false)
    site.release('/site.css')
    expect(await Promise.all([first, second])).toEqual([200, 200])
    expect((await fetch(`${site.url}site.css`)).status).toBe(200)
  })

  it('holds the rest of a stalled page until it is released, and sends what came before at once', async () => {
    const site = await started({ stall: { after: '</body>' } })
    const reader = ((await fetch(site.url)).body as ReadableStream<Uint8Array>).getReader()
    const decoder = new TextDecoder()
    const head = decoder.decode((await reader.read()).value)
    expect(head).toContain('<h1>The Marker Site</h1>')
    expect(head).not.toContain('</body>')
    const rest = reader.read()
    expect(await settlesWithin(rest, 400), 'the rest arrived while held').toBe(false)
    expect(site.sent['stall']).toBeUndefined()
    site.release('stall')
    expect(decoder.decode((await rest).value)).toContain('</body>')
    expect(site.sent['stall']).toBeTypeOf('number')
  })

  it('still sends the rest of a stalled page after the time given, where a time is given', async () => {
    const site = await started({ stall: { after: '</body>', ms: 50 } })
    expect(await (await fetch(site.url)).text()).toContain('</html>')
    expect(site.sent['stall']).toBeTypeOf('number')
  })

  it('still answers after the time given where the delay is a time', async () => {
    const site = await started({ delays: { '/site.css': 50 } })
    expect(await (await fetch(`${site.url}site.css`)).text()).toContain('background')
    expect(site.sent['/site.css']).toBeTypeOf('number')
  })

  it('ends with the site: closing does not wait for a response that is still held', async () => {
    const site = await serveSite({ delays: { '/site.css': 'held' } })
    const asked = fetch(`${site.url}site.css`).then(() => 'answered', () => 'dropped')
    expect(await settlesWithin(asked, 300)).toBe(false)
    await site.close()
    expect(await asked).toBe('dropped')
  })
})
