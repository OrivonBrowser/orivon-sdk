// The keymap the page makes, compiled by libxkbcommon and compared with the system's US layout: gcc and libxkbcommon's headers.

import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { EVDEV_CODES, evdevCode } from '../../src/page/input/evdev.js'
import { keymapText, SPARE_CODES } from '../../src/page/input/keymap.js'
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

const [FIRST, SECOND] = SPARE_CODES as [number, number]

describe('the keymap', () => {
  it('types what the US layout of Linux types', () => {
    const linux = rows(['us'])
    const ours = made(new Layout())
    // IntlRo and IntlYen are on no US board, and Linux's US layout gives them nothing.
    const codes = [...[...US.keys()].filter((code) => !code.startsWith('IntlRo') && code !== 'IntlYen'), 'Escape', 'Backspace', 'Tab', 'Enter', 'Space', 'ControlLeft', 'ShiftLeft', 'AltLeft', 'CapsLock', 'F1', 'F12', 'Home', 'ArrowUp', 'PageDown', 'Insert', 'Delete', 'MetaLeft', 'ContextMenu', 'NumpadEnter', 'NumpadAdd', 'Numpad5', 'Numpad0', 'NumpadDecimal', 'ControlRight', 'NumLock']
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

  it('gives a key that names itself and types nothing its name, not the US character', () => {
    const layout = new Layout()
    expect(layout.learn('Backquote', 'ZenkakuHankaku', false, false, false)).toBe(true)
    expect(layout.learn('Backquote', 'Hankaku', false, false, false)).toBe(false)
    expect(of(made(layout), 'Backquote')[0]).toBe('Zenkaku_Hankaku')
    // Another layout is chosen, and the key types again.
    layout.learn('Backquote', '`', false, false, false)
    expect(of(made(layout), 'Backquote')[0]).toBe('grave')
  })

  it('keeps a US group beside a layout that is not Latin, and types composed text on spare keys', () => {
    const layout = new Layout()
    layout.setMap([['KeyS', 'ы'], ['KeyC', 'с']])
    expect(keymapText(layout)).toContain('type[Group2]')
    const ours = made(layout, new Map([[FIRST, '中'], [SECOND, '😀']]))
    expect(ours.get(String(FIRST))?.split(' ')[0]).toBe('U4E2D')
    expect(ours.get(String(SECOND))?.split(' ')[0]).toBe('U0001F600')
  })
})

describe('the keys a keyboard can have', () => {
  it('have a symbol each, and no spare key stands on one', () => {
    const map = keymapText(new Layout())
    for (const code of ['Lang3', 'Lang4', 'Help', 'Find', 'MediaPlay', 'BrowserRefresh', 'NumpadParenLeft', 'BrightnessUp']) {
      expect(map).toContain(`key <K${(evdevCode(code) as number) + 8}>`)
    }
    expect(SPARE_CODES).toHaveLength(48)
    expect(SPARE_CODES.filter((code) => EVDEV_CODES.has(code))).toEqual([])
    expect(Math.max(...SPARE_CODES) + 8).toBeLessThanOrEqual(255)
  })
})

describe('the keys of a Japanese board', () => {
  it('learn what the person types on them', () => {
    const layout = new Layout()
    expect(layout.learn('IntlRo', '_', true, false, false)).toBe(false)
    expect(layout.setMap([['IntlYen', '¥']])).toBe(true)
    expect(layout.levels('IntlYen')[0]).toBe('¥')
    expect(layout.learn('IntlRo', 'ろ', false, false, false)).toBe(true)
  })
})

describe('a key that types nothing with AltGr, as the Hebrew board\'s', () => {
  it('types nothing there once it was seen, not its plain character', () => {
    const layout = new Layout()
    layout.setMap([['KeyT', 'א']])
    layout.altGr = true
    expect(layout.learn('KeyT', '\u0000', false, true, false)).toBe(true)
    expect(layout.learn('KeyT', '\u0000', false, true, false)).toBe(false)
    expect(of(made(layout), 'KeyT')[0]).toBe('U05D0')
    expect(keymapText(layout)).toContain(`key <K${(evdevCode('KeyT') as number) + 8}> { type[Group1]="FOUR_LEVEL", symbols[Group1]=[ U05D0, U0054, NoSymbol, NoSymbol ]`)
  })
})

describe('a key the browser cannot name', () => {
  it('teaches nothing', () => {
    const layout = new Layout()
    expect(layout.learn('Digit5', '\u0000', true, true, false)).toBe(false)
    expect(layout.altGr).toBe(false)
  })
})
