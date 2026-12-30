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

describe('a key with no code (a phone\'s keyboard, an automation tool)', () => {
  it('presses its key by its name, and types its character', () => {
    const sent: [number, boolean][] = []
    const keyboard = new Keyboard((event) => { if (event.type === 'key') sent.push([event.code, event.down]) })
    const press = (key: string): void => { keyboard.keydown({ code: '', key, repeat: false, isComposing: false, keyCode: 0, timeStamp: 1, getModifierState: () => false, preventDefault: () => {} } as unknown as KeyboardEvent) }
    for (const key of ['Enter', 'Backspace', 'ArrowLeft']) press(key)
    expect(sent).toEqual([[28, true], [28, false], [14, true], [14, false], [105, true], [105, false]])
    sent.length = 0
    press('é')
    expect(sent.map(([, down]) => down)).toEqual([true, false])
  })
})
