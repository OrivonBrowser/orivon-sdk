// What each physical key types: the US table, and what has been learned of the person's own layout.

/** Levels in XKB's order: plain, Shift, AltGr, Shift and AltGr. A hole is unknown. */
export type Levels = readonly (string | undefined)[]

const pairs = (codes: string, plain: string, shifted: string): [string, Levels][] =>
  codes.split(' ').map((code, at) => [code, [plain[at], shifted[at]]])

const LETTERS = 'QWERTYUIOPASDFGHJKLZXCVBNM'

export const US: ReadonlyMap<string, Levels> = new Map([
  ...pairs([...LETTERS].map((l) => `Key${l}`).join(' '), LETTERS.toLowerCase(), LETTERS),
  ...pairs('Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0', '1234567890', '!@#$%^&*()'),
  ...pairs('Minus Equal BracketLeft BracketRight Semicolon Quote Backquote Backslash Comma Period Slash IntlBackslash', '-=[];\'`\\,./<', '_+{}:"~|<>?>'),
  // The two keys only Japanese and Brazilian boards have: a press or the layout map says what they type.
  ...pairs('IntlRo IntlYen', '\\\\', '_|')
])

// Keys of the US table that another board gives a name and no character, as xkeyboard-config names them.
const NAMES: ReadonlyMap<string, string> = new Map([['ZenkakuHankaku', 'Zenkaku_Hankaku'], ['Zenkaku', 'Zenkaku_Hankaku'], ['Hankaku', 'Zenkaku_Hankaku']])

export class Layout {
  /** The keysym of a key that types no character here. */
  private readonly named = new Map<string, string>()
  private readonly keys = new Map<string, (string | undefined)[]>()
  /** Right Alt is AltGr on this layout. */
  altGr = false

  /** `map`: the unshifted character of each key, from navigator.keyboard.getLayoutMap. True when it changed something. */
  setMap (map: Iterable<readonly [string, string]>): boolean {
    let changed = false
    for (const [code, char] of map) {
      if (!US.has(code) || [...char].length !== 1) continue
      const upper = char.toUpperCase()
      // A letter's Shift is its capital; anything else keeps US's until a key press shows otherwise.
      const shifted = upper !== char && [...upper].length === 1 ? upper : US.get(code)?.[1]
      const before = this.levels(code)
      if (before[0] === char) continue
      this.keys.set(code, [char, shifted])
      this.named.delete(code)
      changed = true
    }
    return changed
  }

  levels (code: string): Levels {
    return this.keys.get(code) ?? US.get(code) ?? []
  }

  /** The keysym name of a key with no character, else nothing. */
  nameOf (code: string): string | undefined { return this.named.get(code) }

  /** A key press said what a key types at a level. True when that was not known. */
  learn (code: string, key: string, shift: boolean, altGr: boolean, capsLock: boolean): boolean {
    const name = NAMES.get(key)
    if (name !== undefined && US.has(code)) {
      if (this.named.get(code) === name) return false
      this.named.set(code, name)
      this.keys.set(code, [])
      return true
    }
    // Chromium says U+0000 where AltGr types nothing (a Hebrew board), and for a character it cannot name (per mille on a
    // Greek one): nothing is typed there, not the key's plain character.
    if (altGr && this.altGr && key === '\0' && US.has(code)) return this.empty(code, shift ? 3 : 2)
    if (!US.has(code) || [...key].length !== 1 || key === ' ' || /\p{Cc}/u.test(key)) return false
    // With Caps Lock the case of `key` says nothing about the level.
    const flipped = capsLock && key.toLowerCase() !== key.toUpperCase()
    const level = (altGr ? 2 : 0) + (shift !== flipped ? 1 : 0)
    const levels = [...this.levels(code)]
    if (flipped && key !== (level % 2 === 1 ? key.toUpperCase() : key.toLowerCase())) return false
    if (levels[level] === key) return false
    levels[level] = key
    this.keys.set(code, levels)
    this.named.delete(code)
    if (altGr) this.altGr = true
    return true
  }

  private empty (code: string, level: number): boolean {
    const levels = [...this.levels(code)]
    if (levels[level] !== undefined) return false
    levels[level] = ''
    this.keys.set(code, levels)
    return true
  }

  codes (): Iterable<string> { return US.keys() }

  /** True when a letter key types something that is no Latin letter, so shortcuts need a second, US group. */
  nonLatin (): boolean {
    const first = this.levels('KeyS')[0] ?? 's'
    return (first.codePointAt(0) ?? 0) > 0x24f
  }
}
