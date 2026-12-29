import { describe, expect, it } from 'vitest'
import { Keyboard } from '../../src/page/input/keyboard.js'

describe('text that no key typed', () => {
  it('is typed on spare keys, with one keymap for as many characters as there are', () => {
    let map = new Map<number, string>(), maps = 0, typed = ''
    const keyboard = new Keyboard((event) => {
      if (event.type === 'keymap') {
        maps++
        map = new Map([...event.text.matchAll(/key <K(\d+)> \{ type\[Group1\]="ONE_LEVEL", symbols\[Group1\]=\[ U([0-9A-F]+) \]/g)].map((found) => [Number(found[1]) - 8, String.fromCodePoint(parseInt(found[2] as string, 16))]))
      } else if (event.type === 'key' && event.down) typed += map.get(event.code) ?? '?'
    })
    const text = Array.from({ length: 240 }, (_, i) => String.fromCodePoint(0x4e00 + i)).join('') + '中中文😀'
    keyboard.commit(text, 1)
    expect(typed).toBe(text)
    expect(maps).toBeLessThanOrEqual(6)
  })
})
