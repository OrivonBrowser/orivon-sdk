// KeyboardEvent.code to the Linux (evdev) key code. The names are the W3C's, the numbers are linux/input-event-codes.h.

const row = (first: number, names: string): [string, number][] => names.split(' ').map((name, at) => [name, first + at])

const TABLE: ReadonlyMap<string, number> = new Map([
  ...row(1, 'Escape Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace Tab'),
  ...row(16, 'KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Enter ControlLeft'),
  ...row(30, 'KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Backquote ShiftLeft Backslash'),
  ...row(44, 'KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight NumpadMultiply AltLeft Space CapsLock'),
  ...row(59, 'F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 NumLock ScrollLock Numpad7 Numpad8 Numpad9 NumpadSubtract'),
  ...row(75, 'Numpad4 Numpad5 Numpad6 NumpadAdd Numpad1 Numpad2 Numpad3 Numpad0 NumpadDecimal'),
  ...row(86, 'IntlBackslash F11 F12 IntlRo Katakana Hiragana Convert KanaMode NonConvert'),
  ...row(96, 'NumpadEnter ControlRight NumpadDivide PrintScreen AltRight'),
  ...row(102, 'Home ArrowUp PageUp ArrowLeft ArrowRight End ArrowDown PageDown Insert Delete'),
  ...row(113, 'AudioVolumeMute AudioVolumeDown AudioVolumeUp Power NumpadEqual'),
  ['Pause', 119], ['NumpadComma', 121], ['Lang1', 122], ['Lang2', 123], ['IntlYen', 124], ['MetaLeft', 125], ['MetaRight', 126], ['ContextMenu', 127],
  ['OSLeft', 125], ['OSRight', 126], ['BrowserBack', 158], ['BrowserForward', 159],
  ['MediaTrackNext', 163], ['MediaPlayPause', 164], ['MediaTrackPrevious', 165], ['MediaStop', 166],
  ...row(183, 'F13 F14 F15 F16 F17 F18 F19 F20 F21 F22 F23 F24'),
  // Keys of laptops and office keyboards. Those past 247 (Fn, LaunchAssistant) have no room in an XKB keymap of 255 codes.
  ['ShowAllWindows', 120], ['Lang3', 90], ['Lang4', 91], ['Lang5', 85], ['BrowserStop', 128], ['Again', 129], ['Undo', 131], ['Select', 132],
  ['Copy', 133], ['Open', 134], ['Paste', 135], ['Find', 136], ['Cut', 137], ['Help', 138], ['LaunchApp2', 140], ['Sleep', 142], ['WakeUp', 143],
  ['LaunchApp1', 144], ['LaunchMail', 155], ['BrowserFavorites', 156], ['Eject', 161], ['MediaRecord', 167], ['MediaRewind', 168],
  ['MediaSelect', 171], ['BrowserHome', 172], ['BrowserRefresh', 173], ['NumpadParenLeft', 179], ['NumpadParenRight', 180], ['MediaPause', 201],
  ['MediaPlay', 207], ['MediaFastForward', 208], ['BrowserSearch', 217], ['BrightnessDown', 224], ['BrightnessUp', 225],
  ['DisplayToggleIntExt', 227], ['MailSend', 231], ['MailReply', 232], ['MailForward', 233]
])

export const evdevCode = (code: string): number | undefined => TABLE.get(code)
/** Every evdev code some KeyboardEvent.code stands for. */
export const EVDEV_CODES: ReadonlySet<number> = new Set(TABLE.values())

/** DOM mouse button (0 left, 1 middle, 2 right, 3 back, 4 forward) to BTN_*. */
export const evdevButton = (button: number): number | undefined => [0x110, 0x112, 0x111, 0x113, 0x114][button]
