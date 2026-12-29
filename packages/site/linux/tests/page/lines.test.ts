import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HELD, lines, WAIT_MS } from '../../src/page/lines.ts'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)

it('says whole lines, however the output was cut into chunks', () => {
  const said: string[] = []
  const out = lines((text) => { said.push(text) })
  out.push(bytes('number of exten'))
  out.push(bytes('sions: 2\n    BIG'))
  out.push(bytes('-REQUESTS\n'))
  expect(said).toEqual(['number of extensions: 2', '    BIG-REQUESTS'])
})

it('says a prompt after a moment, and what is left at the end', () => {
  const said: string[] = []
  const out = lines((text) => { said.push(text) })
  out.push('name? ')
  expect(said).toEqual([])
  vi.advanceTimersByTime(WAIT_MS)
  expect(said).toEqual(['name? '])
  out.push('bye')
  out.end()
  expect(said).toEqual(['name? ', 'bye'])
})

it('keeps a character that a chunk cuts in two', () => {
  const said: string[] = []
  const out = lines((text) => { said.push(text) })
  const snowman = bytes('☃\n')
  out.push(snowman.slice(0, 2))
  out.push(snowman.slice(2))
  expect(said).toEqual(['☃'])
})

it('holds no more than a bound of output that has no end of line', () => {
  const said: string[] = []
  const out = lines((text) => { said.push(text) })
  for (let i = 0; i < 2000; i++) out.push('x'.repeat(1024))
  expect(Math.max(...said.map((text) => text.length))).toBeLessThanOrEqual(HELD + 1024)
  expect(said.join('').length).toBeGreaterThan(2000 * 1024 - HELD - 1024)
})

it('says text that keeps coming within the wait of its first piece', () => {
  const said: string[] = []
  const out = lines((text) => { said.push(text) })
  for (let i = 0; i < 10; i++) {
    out.push('.')
    vi.advanceTimersByTime(WAIT_MS / 2)
  }
  expect(said.length).toBeGreaterThanOrEqual(4)
})

it('takes a carriage return for an end of line, and a CR LF cut in two for one', () => {
  const said: string[] = []
  const out = lines((text) => { said.push(text) })
  out.push('10%\r')
  out.push('20%\r')
  out.push('done\r')
  out.push('\nnext\r\n')
  expect(said).toEqual(['10%', '20%', 'done', 'next'])
})
