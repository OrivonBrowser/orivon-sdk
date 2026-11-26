import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BUDGET_REASON } from '@orivon/contracts'

type Site = typeof import('../src/index.js')

let site: Site

beforeEach(async () => {
  vi.resetModules()
  site = await import('../src/index.js')
})

afterEach(() => {
  vi.useRealTimers()
})

const withCode = (code: string, extra: Record<string, unknown> = {}): Error => Object.assign(new Error(`failed: ${code}`), { name: 'OrivonError', code, ...extra })

/** The codes the contracts define, read from the synced file, so a code added there is a failure here until it has words. */
async function contractCodes (): Promise<string[]> {
  const text = await readFile(join(import.meta.dirname, '..', '..', 'contracts', 'src', 'errors.ts'), 'utf8')
  const union = /export type OrivonErrorCode =([\s\S]*?)\nexport interface OrivonError/.exec(text)?.[1] ?? ''
  return [...union.matchAll(/^\s*\| '([A-Za-z]+)'/gm)].map((match) => match[1] as string)
}

describe('explain', () => {
  it('has a sentence for every code the contracts define, and the list it reads is the whole list', async () => {
    const codes = await contractCodes()
    expect(codes).toHaveLength(12)
    for (const code of codes) {
      const said = site.explain(withCode(code))
      expect(said.code).toBe(code)
      expect(said.words, code).toMatch(/^[A-Z][\x20-\x7e]*\.$/)
      expect(said.words.split('. ').length, `${code} is one sentence`).toBe(1)
    }
  })

  it('gives each code its own words', async () => {
    const all = (await contractCodes()).map((code) => site.explain(withCode(code)).words)
    expect(new Set(all).size).toBe(all.length)
  })

  it('tells a spent daily budget from calling too often, both being the code limit', () => {
    const tooOften = site.explain(withCode('limit'))
    const spent = site.explain(withCode('limit', { platformCode: BUDGET_REASON }))
    expect(spent.code).toBe('limit')
    expect(tooOften.code).toBe('limit')
    expect(spent.words).not.toBe(tooOften.words)
    expect(spent.words).toMatch(/today/)
  })

  it('reads the code of anything that has one, an error or a plain object, as the browser sends them', () => {
    expect(site.explain({ code: 'denied' }).code).toBe('denied')
    expect(site.explain(withCode('notFound')).code).toBe('notFound')
  })

  it.each([[undefined], [null], ['denied'], [42], [{}], [{ code: 7 }], [{ code: 'nonsense' }], [new Error('plain')], [Object.create(null)]])('answers the internal words for %j', (value) => {
    expect(site.explain(value)).toEqual(site.explain(withCode('internal')))
    expect(site.explain(value).code).toBe('internal')
  })

  it('does not throw for a value whose code cannot be read', () => {
    const hostile = { get code (): string { throw new Error('no') } }
    expect(site.explain(hostile).code).toBe('internal')
  })
})

describe('retryOnLimit', () => {
  it('returns what the function returns, and passes it the number of the attempt', async () => {
    const fn = vi.fn(async (attempt: number) => `attempt ${String(attempt)}`)
    expect(await site.retryOnLimit(fn)).toBe('attempt 0')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('waits and tries again on a limit, a longer wait each time', async () => {
    vi.useFakeTimers()
    const seen: number[] = []
    const fn = async (attempt: number): Promise<string> => {
      seen.push(attempt)
      if (attempt < 2) throw withCode('limit')
      return 'done'
    }
    const result = site.retryOnLimit(fn, { delayMs: 100 })
    await vi.advanceTimersByTimeAsync(99)
    expect(seen).toEqual([0])
    await vi.advanceTimersByTimeAsync(1)
    expect(seen).toEqual([0, 1])
    await vi.advanceTimersByTimeAsync(199)
    expect(seen).toEqual([0, 1])
    await vi.advanceTimersByTimeAsync(1)
    expect(await result).toBe('done')
    expect(seen).toEqual([0, 1, 2])
  })

  it('gives up after three retries and throws the last limit it got', async () => {
    vi.useFakeTimers()
    const last = withCode('limit')
    const fn = vi.fn(async () => { throw last })
    const result = site.retryOnLimit(fn)
    const settled = expect(result).rejects.toBe(last)
    await vi.advanceTimersByTimeAsync(60_000)
    await settled
    expect(fn).toHaveBeenCalledTimes(4)
  })

  it('takes the number of retries from the options, and never more than ten', async () => {
    vi.useFakeTimers()
    const fn = vi.fn(async () => { throw withCode('limit') })
    const none = expect(site.retryOnLimit(fn, { retries: 0 })).rejects.toMatchObject({ code: 'limit' })
    await vi.advanceTimersByTimeAsync(60_000)
    await none
    expect(fn).toHaveBeenCalledTimes(1)
    fn.mockClear()
    const many = expect(site.retryOnLimit(fn, { retries: 1000, delayMs: 1 })).rejects.toMatchObject({ code: 'limit' })
    await vi.advanceTimersByTimeAsync(600_000)
    await many
    expect(fn).toHaveBeenCalledTimes(11)
  })

  it('does not retry a spent daily budget, which no wait fixes', async () => {
    const spent = withCode('limit', { platformCode: BUDGET_REASON })
    const fn = vi.fn(async () => { throw spent })
    await expect(site.retryOnLimit(fn)).rejects.toBe(spent)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it.each(['denied', 'timeout', 'invalid', 'internal', 'unavailable'])('does not retry %s', async (code) => {
    const fn = vi.fn(async () => { throw withCode(code) })
    await expect(site.retryOnLimit(fn)).rejects.toMatchObject({ code })
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('does not retry a failure that is not an error object at all', async () => {
    const fn = vi.fn(async () => { throw 'plain text' })
    await expect(site.retryOnLimit(fn)).rejects.toBe('plain text')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('stops waiting when the signal aborts, and rejects with its reason without another attempt', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const reason = new Error('stopped')
    const fn = vi.fn(async () => { throw withCode('limit') })
    const result = site.retryOnLimit(fn, { signal: controller.signal })
    const settled = expect(result).rejects.toBe(reason)
    await vi.advanceTimersByTimeAsync(10)
    controller.abort(reason)
    await settled
    expect(fn).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not start when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort(new Error('gone'))
    const fn = vi.fn(async () => 1)
    await expect(site.retryOnLimit(fn, { signal: controller.signal })).rejects.toThrow('gone')
    expect(fn).not.toHaveBeenCalled()
  })
})
