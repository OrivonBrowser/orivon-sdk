// The keymap the page makes, compiled by libxkbcommon and compared with the system's US layout.

import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { evdevCode } from '../../src/page/input/evdev.js'
import { keymapText, SPARE_FIRST } from '../../src/page/input/keymap.js'
import { Keyboard } from '../../src/page/input/keyboard.js'
import { Layout, US } from '../../src/page/input/layout.js'

const program = join(mkdtempSync(join(tmpdir(), 'keys-')), 'keys')

const rows = (args: string[], input?: string): Map<string, string> => {
  const out = execFileSync(program, args, { input: input ?? '', encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] })
  return new Map(out.trim().split('\n').map((line) => { const [code, ...rest] = line.split(' '); return [code as string, rest.join(' ')] }))
}

const made = (layout: Layout, spare?: Map<number, string>): Map<string, string> => rows(['-'], keymapText(layout, spare))
const of = (map: Map<string, string>, code: string): string[] => (map.get(String(evdevCode(code))) ?? '').split(' ')

beforeAll(() => {
  execFileSync('gcc', ['-O1', '-o', program, join(import.meta.dirname, 'keys.c'), '-lxkbcommon'])
})

describe('the keymap', () => {
  it('types what the US layout of Linux types', () => {
    const linux = rows(['us'])
    const ours = made(new Layout())
    const codes = [...US.keys(), 'Escape', 'Backspace', 'Tab', 'Enter', 'Space', 'ControlLeft', 'ShiftLeft', 'AltLeft', 'CapsLock', 'F1', 'F12', 'Home', 'ArrowUp', 'PageDown', 'Insert', 'Delete', 'MetaLeft', 'ContextMenu', 'NumpadEnter', 'NumpadAdd', 'Numpad5', 'Numpad0', 'NumpadDecimal', 'ControlRight', 'NumLock']
    // F13 and up are left out: Linux names them after media keys, and a program is told they are F13 and up.
    const wrong = codes.filter((code) => of(linux, code).join(' ') !== of(ours, code).join(' '))
    expect(Object.fromEntries(wrong.map((code) => [code, { linux: of(linux, code), ours: of(ours, code) }]))).toEqual({})
  })

  it('has the eight real modifiers where the masks expect them', () => {
    expect(made(new Layout()).get('mods')).toBe('Shift Lock Control Mod1 Mod2 Mod3 Mod4 Mod5')
  })

  it('follows a layout map and what is typed, AltGr too', () => {
    const layout = new Layout()
    expect(layout.setMap([['KeyQ', 'a'], ['Digit2', 'é'], ['KeyA', 'q']])).toBe(true)
    expect(layout.learn('Digit2', '2', true, false, false)).toBe(true)
    expect(layout.learn('KeyE', '€', false, true, false)).toBe(true)
    const ours = made(layout)
    expect(of(ours, 'KeyQ').slice(0, 2)).toEqual(['a', 'A'])
    expect(of(ours, 'Digit2').slice(0, 2)).toEqual(['eacute', '2'])
    expect(of(ours, 'AltRight')[0]).toBe('ISO_Level3_Shift')
  })

  it('keeps a US group beside a layout that is not Latin, and types composed text on spare keys', () => {
    const layout = new Layout()
    layout.setMap([['KeyS', 'ы'], ['KeyC', 'с']])
    expect(keymapText(layout)).toContain('type[Group2]')
    const ours = made(layout, new Map([[SPARE_FIRST, '中'], [SPARE_FIRST + 1, '😀']]))
    expect(ours.get(String(SPARE_FIRST))?.split(' ')[0]).toBe('U4E2D')
    expect(ours.get(String(SPARE_FIRST + 1))?.split(' ')[0]).toBe('U0001F600')
  })
})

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
