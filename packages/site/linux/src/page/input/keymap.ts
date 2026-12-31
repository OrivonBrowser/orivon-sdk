// An XKB keymap, as text, of a Layout: what libxkbcommon in the program compiles. Keys are named <Kn> with n the XKB code (evdev + 8).

import { EVDEV_CODES, evdevCode } from './evdev.js'
import { type Layout, type Levels, US } from './layout.js'

/** Key codes free for characters no key of the layout types (composed text, when the program takes no input method). */
export const SPARE_COUNT = 48
export const SPARE_CODES: readonly number[] = Array.from({ length: 74 }, (_, i) => 174 + i).filter((code) => !EVDEV_CODES.has(code)).slice(0, SPARE_COUNT)

const keysym = (char: string | undefined): string =>
  char === undefined || char === '' ? 'NoSymbol' : `U${(char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`

const NAMED: [string, string][] = [
  ['Escape', 'Escape'], ['Backspace', 'BackSpace'], ['Enter', 'Return'], ['Space', 'space'], ['ControlLeft', 'Control_L'], ['ControlRight', 'Control_R'],
  ['ShiftLeft', 'Shift_L'], ['ShiftRight', 'Shift_R'], ['MetaLeft', 'Super_L'], ['MetaRight', 'Super_R'], ['ContextMenu', 'Menu'],
  ['CapsLock', 'Caps_Lock'], ['NumLock', 'Num_Lock'], ['ScrollLock', 'Scroll_Lock'], ['PrintScreen', 'Print'], ['Pause', 'Pause'],
  ['Home', 'Home'], ['ArrowUp', 'Up'], ['PageUp', 'Prior'], ['ArrowLeft', 'Left'], ['ArrowRight', 'Right'], ['End', 'End'], ['ArrowDown', 'Down'],
  ['PageDown', 'Next'], ['Insert', 'Insert'], ['Delete', 'Delete'], ['NumpadEnter', 'KP_Enter'], ['NumpadDivide', 'KP_Divide'],
  ['NumpadMultiply', 'KP_Multiply'], ['NumpadSubtract', 'KP_Subtract'], ['NumpadAdd', 'KP_Add'], ['NumpadEqual', 'KP_Equal'], ['NumpadComma', 'KP_Separator'],
  ['Convert', 'Henkan_Mode'], ['NonConvert', 'Muhenkan'], ['KanaMode', 'Hiragana_Katakana'], ['Katakana', 'Katakana'], ['Hiragana', 'Hiragana'],
  ['Lang1', 'Hangul'], ['Lang2', 'Hangul_Hanja'],
  ['AudioVolumeMute', 'XF86AudioMute'], ['AudioVolumeDown', 'XF86AudioLowerVolume'], ['AudioVolumeUp', 'XF86AudioRaiseVolume'],
  ['MediaTrackNext', 'XF86AudioNext'], ['MediaPlayPause', 'XF86AudioPlay'], ['MediaTrackPrevious', 'XF86AudioPrev'], ['MediaStop', 'XF86AudioStop'],
  ['BrowserBack', 'XF86Back'], ['BrowserForward', 'XF86Forward'],
  // As xkeyboard-config's evdev layout names these keys.
  ['Lang3', 'Katakana'], ['Lang4', 'Hiragana'], ['ShowAllWindows', 'XF86LaunchA'], ['BrowserStop', 'Cancel'], ['Again', 'Redo'], ['Undo', 'Undo'],
  ['Select', 'SunFront'], ['Copy', 'XF86Copy'], ['Open', 'XF86Open'], ['Paste', 'XF86Paste'], ['Find', 'Find'], ['Cut', 'XF86Cut'], ['Help', 'Help'],
  ['LaunchApp2', 'XF86Calculator'], ['Sleep', 'XF86Sleep'], ['WakeUp', 'XF86WakeUp'], ['LaunchApp1', 'XF86Explorer'], ['LaunchMail', 'XF86Mail'],
  ['BrowserFavorites', 'XF86Favorites'], ['Eject', 'XF86Eject'], ['MediaRecord', 'XF86AudioRecord'], ['MediaRewind', 'XF86AudioRewind'],
  ['MediaSelect', 'XF86Tools'], ['BrowserHome', 'XF86HomePage'], ['BrowserRefresh', 'XF86Reload'], ['NumpadParenLeft', 'parenleft'],
  ['NumpadParenRight', 'parenright'], ['MediaPause', 'XF86AudioPause'], ['MediaPlay', 'XF86AudioPlay'], ['MediaFastForward', 'XF86AudioForward'],
  ['BrowserSearch', 'XF86Search'], ['BrightnessDown', 'XF86MonBrightnessDown'], ['BrightnessUp', 'XF86MonBrightnessUp'],
  ['DisplayToggleIntExt', 'XF86Display'], ['MailSend', 'XF86Send'], ['MailReply', 'XF86Reply'], ['MailForward', 'XF86MailForward'],
  ...Array.from({ length: 24 }, (_, i): [string, string] => [`F${i + 1}`, `F${i + 1}`])
]
const KEYPAD: [string, string, string][] = [
  ['Numpad7', 'KP_Home', 'KP_7'], ['Numpad8', 'KP_Up', 'KP_8'], ['Numpad9', 'KP_Prior', 'KP_9'], ['Numpad4', 'KP_Left', 'KP_4'],
  ['Numpad5', 'KP_Begin', 'KP_5'], ['Numpad6', 'KP_Right', 'KP_6'], ['Numpad1', 'KP_End', 'KP_1'], ['Numpad2', 'KP_Down', 'KP_2'],
  ['Numpad3', 'KP_Next', 'KP_3'], ['Numpad0', 'KP_Insert', 'KP_0'], ['NumpadDecimal', 'KP_Delete', 'KP_Decimal']
]

const xkbCode = (code: string): number => {
  const evdev = evdevCode(code)
  if (evdev === undefined) throw new Error(`no key code for ${code}`)
  return evdev + 8
}

const key = (xkb: number, type: string, groups: readonly (readonly string[])[]): string =>
  `key <K${xkb}> { ${groups.map((syms, g) => `type[Group${g + 1}]="${type}", symbols[Group${g + 1}]=[ ${syms.join(', ')} ]`).join(', ')} };`

function typedKey (xkb: number, levels: Levels, second: Levels | undefined): string {
  const [plain, shift, third, fourth] = levels
  const four = third !== undefined || fourth !== undefined
  const letter = plain !== undefined && shift !== undefined && plain !== shift && plain.toUpperCase() === shift
  const type = four ? (letter ? 'FOUR_LEVEL_ALPHABETIC' : 'FOUR_LEVEL') : (letter ? 'ALPHABETIC' : 'TWO_LEVEL')
  const own = (four ? [plain, shift, third, fourth] : [plain, shift]).map(keysym)
  if (second === undefined) return key(xkb, type, [own])
  const us = (four ? [second[0], second[1], second[0], second[1]] : [second[0], second[1]]).map(keysym)
  return key(xkb, type, [own, us])
}

export function keymapText (layout: Layout, spare: ReadonlyMap<number, string> = new Map()): string {
  const symbols: string[] = []
  const second = layout.nonLatin()
  for (const code of layout.codes()) {
    const name = layout.nameOf(code)
    symbols.push(name === undefined ? typedKey(xkbCode(code), layout.levels(code), second ? US.get(code) : undefined) : key(xkbCode(code), 'ONE_LEVEL', [[name]]))
  }
  for (const [code, sym] of NAMED) symbols.push(key(xkbCode(code), 'ONE_LEVEL', [[sym]]))
  for (const [code, move, digit] of KEYPAD) symbols.push(key(xkbCode(code), 'KEYPAD', [[move, digit]]))
  symbols.push(key(xkbCode('Tab'), 'TWO_LEVEL', [['Tab', 'ISO_Left_Tab']]))
  symbols.push(key(xkbCode('AltLeft'), 'TWO_LEVEL', [['Alt_L', 'Meta_L']]))
  symbols.push(key(xkbCode('AltRight'), 'ONE_LEVEL', [[layout.altGr ? 'ISO_Level3_Shift' : 'Alt_R']]))
  for (const [evdev, char] of spare) symbols.push(key(evdev + 8, 'ONE_LEVEL', [[keysym(char)]]))

  const used = symbols.map((line) => Number(/<K(\d+)>/.exec(line)?.[1]))
  const k = (...codes: string[]): string => codes.map((c) => `<K${xkbCode(c)}>`).join(', ')
  const maps: [string, string][] = [
    ['Shift', k('ShiftLeft', 'ShiftRight')], ['Lock', k('CapsLock')], ['Control', k('ControlLeft', 'ControlRight')],
    ['Mod1', layout.altGr ? k('AltLeft') : k('AltLeft', 'AltRight')], ['Mod2', k('NumLock')], ['Mod4', k('MetaLeft', 'MetaRight')]
  ]
  if (layout.altGr) maps.push(['Mod5', k('AltRight')])

  return `xkb_keymap {
xkb_keycodes "orivon" {
minimum = 8;
maximum = 255;
${used.map((c) => `<K${c}> = ${c};`).join('\n')}
indicator 1 = "Caps Lock";
indicator 2 = "Num Lock";
indicator 3 = "Scroll Lock";
};
xkb_types "orivon" {
virtual_modifiers NumLock,Alt,LevelThree,Super;
type "ONE_LEVEL" { modifiers = none; level_name[Level1] = "Any"; };
type "TWO_LEVEL" { modifiers = Shift; map[Shift] = Level2; level_name[Level1] = "Base"; level_name[Level2] = "Shift"; };
type "ALPHABETIC" { modifiers = Shift+Lock; map[Shift] = Level2; map[Lock] = Level2; level_name[Level1] = "Base"; level_name[Level2] = "Caps"; };
type "KEYPAD" { modifiers = Shift+NumLock; map[NumLock] = Level2; level_name[Level1] = "Base"; level_name[Level2] = "Number"; };
type "FOUR_LEVEL" { modifiers = Shift+LevelThree; map[Shift] = Level2; map[LevelThree] = Level3; map[Shift+LevelThree] = Level4; level_name[Level1] = "Base"; };
type "FOUR_LEVEL_ALPHABETIC" { modifiers = Shift+Lock+LevelThree; map[Shift] = Level2; map[Lock] = Level2; map[LevelThree] = Level3; map[Shift+LevelThree] = Level4; map[Lock+LevelThree] = Level4; map[Shift+Lock+LevelThree] = Level3; level_name[Level1] = "Base"; };
};
xkb_compatibility "orivon" {
virtual_modifiers NumLock,Alt,LevelThree,Super;
interpret.repeat = False;
interpret Shift_L { action = SetMods(modifiers=Shift); };
interpret Shift_R { action = SetMods(modifiers=Shift); };
interpret Control_L { action = SetMods(modifiers=Control); };
interpret Control_R { action = SetMods(modifiers=Control); };
interpret Caps_Lock { action = LockMods(modifiers=Lock); };
interpret Num_Lock { virtualModifier = NumLock; action = LockMods(modifiers=NumLock); };
interpret Alt_L { virtualModifier = Alt; action = SetMods(modifiers=modMapMods); };
interpret Meta_L { virtualModifier = Alt; action = SetMods(modifiers=modMapMods); };
interpret Alt_R { virtualModifier = Alt; action = SetMods(modifiers=modMapMods); };
interpret Super_L { virtualModifier = Super; action = SetMods(modifiers=modMapMods); };
interpret Super_R { virtualModifier = Super; action = SetMods(modifiers=modMapMods); };
interpret ISO_Level3_Shift { virtualModifier = LevelThree; action = SetMods(modifiers=LevelThree); };
indicator "Caps Lock" { whichModState = locked; modifiers = Lock; };
indicator "Num Lock" { whichModState = locked; modifiers = NumLock; };
};
xkb_symbols "orivon" {
name[Group1] = "Browser";
${second ? 'name[Group2] = "US";\n' : ''}${symbols.join('\n')}
${maps.map(([mod, keys]) => `modifier_map ${mod} { ${keys} };`).join('\n')}
};
};
`
}
