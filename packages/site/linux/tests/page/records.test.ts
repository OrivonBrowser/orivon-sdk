// Whether a program records is read from what it calls: built for fork() it exports every function it was linked with.
import { describe, expect, it } from 'vitest'
import { records } from '../../serve/needs.js'

const leb = (n: number): number[] => n < 128 ? [n] : [n % 128 | 128, ...leb(Math.floor(n / 128))]
const list = (entries: number[][]): number[] => [...leb(entries.length), ...entries.flat()]
const name = (text: string): number[] => [...leb(text.length), ...Buffer.from(text)]
const section = (id: number, body: number[]): number[] => [id, ...leb(body.length), ...body]

/** A module of one function an entry: its name (empty for one the module does not name) and the functions it calls. */
function program (functions: [string, ...number[]][]): Buffer {
  const code = functions.map(([, ...called]) => {
    const body = [0, ...called.flatMap((index) => [0x41, 0x10, 0x1a, 0x10, ...leb(index)]), 0x0b]
    return [...leb(body.length), ...body]
  })
  const exports = functions.flatMap(([called], index) => (called === '' ? [] : [[...name(called), 0, ...leb(index)]]))
  return Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...section(1, list([[0x60, 0, 0]])), ...section(3, list(functions.map(() => [0]))), ...section(7, list(exports)), ...section(10, list(code))])
}

describe('a program that records', () => {
  it('is not one that only carries the recording calls of the libraries', () => {
    expect(records(program([['pa_stream_connect_record'], ['pa_simple_read'], ['pa_simple_new', 0], ['main', 2]]))).toBe(false)
  })
  it('calls the simple API\'s read, or opens a record stream itself', () => {
    expect(records(program([['pa_simple_read'], ['main', 0]]))).toBe(true)
    expect(records(program([['pa_stream_connect_record'], ['main', 0]]))).toBe(true)
  })
  it('reads from ALSA, whose plugin reaches the record stream in every program', () => {
    const alsa = (main: number[]): Buffer => program([['pa_stream_connect_record'], ['snd_pcm_readi'], ['snd_pcm_open'], ['', 0], ['main', ...main]])
    expect(records(alsa([2, 3]))).toBe(false)
    expect(records(alsa([2, 1]))).toBe(true)
  })
  it('links SDL, whose own capture calls say nothing', () => {
    expect(records(Buffer.concat([program([['pa_stream_connect_record'], ['main', 0]]), Buffer.from([0, 9, 0, ...Buffer.from('SDL_Init')])]))).toBe(false)
  })
})

describe('a block whose type is a number of more than a byte', () => {
  it('is read past, and the call inside it seen', () => {
    // Type 300 in a block's place, then the call of pa_simple_read.
    const code = [0, 0x02, ...leb(300), 0x10, 0, 0x0b, 0x0b]
    const module = Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
      ...section(1, list([[0x60, 0, 0]])), ...section(3, list([[0], [0]])),
      ...section(7, list([[...name('pa_simple_read'), 0, 0], [...name('main'), 0, 1]])),
      ...section(10, list([[2, 0, 0x0b], [...leb(code.length), ...code]]))])
    expect(records(module)).toBe(true)
  })
})
