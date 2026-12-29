// The browser's modifier state as the masks of the keymap: Shift 1, Lock 2, Control 4, Mod1 (Alt) 8, Mod2 (Num Lock) 16,
// Mod4 (Super) 64, Mod5 (AltGr) 128.

export interface ModifierSource { getModifierState (key: string): boolean }

export interface Modifiers { depressed: number, latched: number, locked: number, group: number }

export const NONE: Modifiers = { depressed: 0, latched: 0, locked: 0, group: 0 }

export function modifiersOf (event: ModifierSource): Modifiers {
  const on = (name: string): boolean => event.getModifierState(name)
  const altGr = on('AltGraph')
  let depressed = 0
  if (on('Shift')) depressed |= 1
  if (on('Meta') || on('OS')) depressed |= 64
  // Where AltGr is Control+Alt to the system, it is only AltGr here.
  if (altGr) depressed |= 128
  else {
    if (on('Control')) depressed |= 4
    if (on('Alt')) depressed |= 8
  }
  return { depressed, latched: 0, locked: (on('CapsLock') ? 2 : 0) | (on('NumLock') ? 16 : 0), group: 0 }
}

export const sameModifiers = (a: Modifiers, b: Modifiers): boolean => a.depressed === b.depressed && a.locked === b.locked && a.group === b.group
