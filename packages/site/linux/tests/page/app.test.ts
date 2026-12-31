// A server that does not compress is asked for the gzip copy alone, so no part of the program comes twice.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { appOf } from '../../src/page/app.ts'

const APP = { program: '/orivon-linux/app.wasm', gzip: '/orivon-linux/app.wasm.gz', sha256: 'a'.repeat(64), argv0: 'app', args: [], env: {}, cwd: '/orivon/app', files: [] }

function site (head: Response | Error, app: object = APP, copy = new Response(null)) {
  const asked: string[] = []
  vi.stubGlobal('location', { search: '' })
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    asked.push(`${init?.method ?? 'GET'} ${url}`)
    if (init?.method === 'HEAD' && url.endsWith('.gz')) return copy
    if (init?.method === 'HEAD') { if (head instanceof Error) throw head; return head }
    return new Response(JSON.stringify(app))
  })
  return asked
}

afterEach(() => { vi.unstubAllGlobals() })

describe('which copy of the program is asked for', () => {
  it('is the gzip copy alone where the server does not compress', async () => {
    const asked = site(new Response(null))
    expect((await appOf()).options.gzipOnly).toBe(true)
    expect(asked).toEqual(['GET /orivon-linux/app.json', 'HEAD /orivon-linux/app.wasm', 'HEAD /orivon-linux/app.wasm.gz'])
  })

  it('is left to the host where the site was published without its gzip copy', async () => {
    site(new Response(null), APP, new Response(null, { status: 404 }))
    expect((await appOf()).options.gzipOnly).toBeUndefined()
  })

  it('is left to the host where the server never answers', async () => {
    const stop = new AbortController()
    const limit = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(stop.signal)
    vi.stubGlobal('location', { search: '' })
    vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => init?.method !== 'HEAD'
      ? new Response(JSON.stringify(APP))
      : await new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => { reject(new Error('aborted')) })
        setTimeout(() => { stop.abort() }, 0)
      }))
    expect((await appOf()).options.gzipOnly).toBeUndefined()
    limit.mockRestore()
  })

  it('is left to the host where the server compresses, or says nothing', async () => {
    for (const head of [new Response(null, { headers: { 'content-encoding': 'br' } }), new Response(null, { status: 405 }), new Error('no')]) {
      site(head)
      expect((await appOf()).options.gzipOnly).toBeUndefined()
    }
  })

  it('asks nothing more of a site that holds no gzip copy', async () => {
    const asked = site(new Response(null), { ...APP, gzip: undefined })
    await appOf()
    expect(asked).toHaveLength(1)
  })
})
