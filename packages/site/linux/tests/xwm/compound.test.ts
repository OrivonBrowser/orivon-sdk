// Titles as Xlib writes them: the bytes are what XmbTextListToTextProperty gives under a UTF-8 locale.
import { describe, expect, it } from 'vitest'
import { compoundText, latin1Of } from '../../src/display/xwm/compound.js'

const bytes = (text: string): Uint8Array => Uint8Array.from([...text], c => c.charCodeAt(0))

describe('COMPOUND_TEXT', () => {
  it.each([
    ['\x1b-L\xe4\xd0\xd9\xdb', 'файл'],
    ['\x1b-F\xc5\xeb\xeb\xdc\xe4\xe1', 'Ελλάδα'],
    ['\x1b$(BF|K\\8l', '日本語'],
    ['\x1b$(CGQ1[', '한글'],
    ['\x1b$(BCfJ8', '中文'],
    ['a \x1b-b\xa4 \x1b%G\xf0\x9f\x98\x80\x1b%@ \x1b-L\xd6', 'a € 😀 ж'],
    ['Z\xfcrich \x1b%G\xe2\x80\x93\x1b%@ \x1b-L\xe4\xd0\xd9\xdb', 'Zürich – файл']
  ])('reads %j', (coded, text) => {
    expect(compoundText(bytes(coded))).toBe(text)
  })

  it('ends at the end of a cut-off stretch', () => {
    expect(compoundText(bytes('a\x1b%Gbc'))).toBe('abc')
    expect(compoundText(bytes('a\x1b'))).toBe('a')
  })
})

describe('a COMPOUND_TEXT that is not well formed', () => {
  // A reader that can step backwards loops for ever; the time limit of the test is what fails then.
  it('ends for every value of an extended segment\'s two length bytes', () => {
    for (let m = 0; m < 256; m++) {
      for (let l = 0; l < 256; l++) expect(typeof compoundText(Uint8Array.of(0x1b, 0x25, 0x2f, 0x30, m, l, 0x41, 0x42))).toBe('string')
    }
  }, 20_000)
  it('reads a run of a megabyte', () => {
    expect(compoundText(new Uint8Array(1 << 20).fill(0x61)).length).toBe(1 << 20)
    expect(compoundText(Uint8Array.from([0x1b, ...new Array<number>(1 << 18).fill(0x20)])).length).toBe(0)
  })
})

describe('STRING, which is Latin-1', () => {
  it('is written from UTF-8, with "?" where there is no such letter', () => {
    expect([...latin1Of(new TextEncoder().encode('café ü ж 😀'))]).toEqual([99, 97, 102, 233, 32, 252, 32, 63, 32, 63])
  })
})
