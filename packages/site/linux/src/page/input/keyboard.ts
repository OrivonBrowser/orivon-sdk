// Keys and text: KeyboardEvent to evdev codes and modifiers, the keymap kept true to what the person types, composed text
// (input methods, dead keys) through a hidden field, every key released when the focus goes.

import type { InputEvent } from '../../seams.js'
import { evdevCode } from './evdev.js'
import { keymapText, SPARE_CODES, SPARE_COUNT } from './keymap.js'
import { Layout } from './layout.js'
import { type Modifiers, modifiersOf, type ModifierSource, NONE, sameModifiers } from './modifiers.js'
import { steady } from '../../steady.js'

export interface KeyLike extends ModifierSource {
  code: string
  key: string
  repeat: boolean
  isComposing: boolean
  keyCode: number
  timeStamp: number
  preventDefault (): void
}

/** The key combinations the browser acts on whatever a page does; they are left to it. */
export function browserKeeps (event: Pick<KeyLike, 'code'> & ModifierSource): boolean {
  if (event.code === 'F12') return true
  const ctrl = event.getModifierState('Control') && !event.getModifierState('AltGraph')
  return ctrl && event.getModifierState('Shift') && event.code === 'KeyI'
}

/** A paste is coming: Ctrl+V or Shift+Insert. The browser must do its default, or it says nothing about the clipboard. */
export function isPaste (event: Pick<KeyLike, 'code'> & ModifierSource): boolean {
  if (event.getModifierState('AltGraph')) return false
  if (event.code === 'Insert') return event.getModifierState('Shift')
  return event.code === 'KeyV' && (event.getModifierState('Control') || event.getModifierState('Meta'))
}

/** The evdev codes of the keys that are modifiers or locks. */
const MODIFIER_KEYS: ReadonlySet<number> = new Set([29, 42, 54, 56, 58, 69, 97, 100, 125, 126])

/** The keys with a name and no character that a phone's keyboard or a tool presses with no `code`: evdev codes. */
const NAMED_KEYS: ReadonlyMap<string, number> = new Map([['Enter', 28], ['Backspace', 14], ['Tab', 15], ['Escape', 1], ['Delete', 111], ['Insert', 110],
  ['ArrowUp', 103], ['ArrowDown', 108], ['ArrowLeft', 105], ['ArrowRight', 106], ['Home', 102], ['End', 107], ['PageUp', 104], ['PageDown', 109]])

export class Keyboard {
  readonly layout = new Layout()
  private readonly down = new Set<number>()
  private modifiers: Modifiers = NONE
  private readonly spare = new Map<number, string>()
  private nextSpare = 0
  private held: InputEvent[] | undefined
  /** The program's focused field takes composed text itself (text-input-v3). */
  takesText = false

  private readonly send: (event: InputEvent) => void
  constructor (send: (event: InputEvent) => void) {
    this.send = send
  }

  private out (event: InputEvent): void {
    if (this.held === undefined) this.send(event)
    else this.held.push(event)
  }

  sendKeymap (): void { this.out({ type: 'keymap', text: keymapText(this.layout, this.spare) }) }

  setLayoutMap (map: Iterable<readonly [string, string]>): void {
    if (this.layout.setMap(map)) this.sendKeymap()
  }

  private setModifiers (next: Modifiers): void {
    if (sameModifiers(next, this.modifiers)) return
    this.modifiers = next
    this.out({ type: 'modifiers', ...next })
  }

  /** Holds what follows until `release`: the clipboard of a paste must get there first. */
  hold (): void { this.held ??= [] }

  release (): void {
    const held = this.held
    this.held = undefined
    for (const event of held ?? []) this.send(event)
  }

  keydown (event: KeyLike): void {
    // A key of a composition: the text field reports the text.
    if (event.isComposing || event.keyCode === 229 || event.key === 'Dead' || event.key === 'Process') return
    if (browserKeeps(event)) return
    if (isPaste(event)) this.hold()
    else event.preventDefault()
    const code = evdevCode(event.code)
    const altGr = event.getModifierState('AltGraph')
    const learned = event.key === 'AltGraph'
      ? !this.layout.altGr && (this.layout.altGr = true)
      : this.layout.learn(event.code, event.key, event.getModifierState('Shift'), altGr, event.getModifierState('CapsLock'))
    if (learned) this.sendKeymap()
    if (code === undefined) {
      // A key with no code (a phone's keyboard, an automation tool): its character is typed.
      const named = NAMED_KEYS.get(event.key)
      if (named !== undefined) this.tap(named, event.timeStamp)
      else if ([...event.key].length === 1) this.type(event.key, event.timeStamp)
      return
    }
    // The program repeats a held key itself.
    if (event.repeat || this.down.has(code)) return
    const modifiers = modifiersOf(event)
    this.down.add(code)
    // What was pressed while the page did not see it (AltGr, a lock) counts for this key: it is told first. A modifier's
    // own press is told before what it changes.
    if (!MODIFIER_KEYS.has(code)) this.setModifiers(modifiers)
    this.out({ type: 'key', down: true, code, time: time(event.timeStamp) })
    this.setModifiers(modifiers)
  }

  keyup (event: KeyLike): void {
    const code = evdevCode(event.code)
    if (code === undefined || !this.down.delete(code)) return
    event.preventDefault()
    this.out({ type: 'key', down: false, code, time: time(event.timeStamp) })
    this.setModifiers(modifiersOf(event))
    // While Meta is held, macOS says nothing of the other keys going up.
    if (event.code === 'MetaLeft' || event.code === 'MetaRight') this.releaseKeys(event.timeStamp)
  }

  /** Modifiers as a pointer event shows them: a Shift pressed while the focus was elsewhere. */
  sync (event: ModifierSource): void { this.setModifiers(modifiersOf(event)) }

  private releaseKeys (stamp: number): void {
    for (const code of this.down) this.out({ type: 'key', down: false, code, time: time(stamp) })
    this.down.clear()
  }

  releaseAll (stamp: number): void {
    this.releaseKeys(stamp)
    this.setModifiers({ ...this.modifiers, depressed: 0 })
  }

  preedit (text: string, cursor: number): void {
    if (this.takesText) this.out({ type: 'text', kind: 'preedit', text, cursor })
  }

  /** Text that no key typed: given to the program's input method, or else typed on keys made for it. */
  commit (text: string, stamp: number): void {
    if (this.takesText) {
      this.out({ type: 'text', kind: 'commit', text, cursor: utf8Length(text) })
      return
    }
    // As many characters at once as there are spare keys: a keymap for each would be compiled for each by every program.
    const chars = [...text]
    for (let at = 0; at < chars.length; at += SPARE_COUNT) {
      const part = chars.slice(at, at + SPARE_COUNT)
      if (part.filter((char) => this.assign(char)).length > 0) this.sendKeymap()
      for (const char of part) this.type(char, stamp)
    }
  }

  private type (char: string, stamp: number): void {
    if (char === '\n' || char === '\r') return this.tap(28, stamp)
    if (char === '\t') return this.tap(15, stamp)
    if (char < ' ') return
    if (this.assign(char)) this.sendKeymap()
    this.tap([...this.spare].find(([, have]) => have === char)?.[0] as number, stamp)
  }

  /** Gives `char` a key of its own; false where it has one, or needs none. */
  private assign (char: string): boolean {
    if (char < ' ' || [...this.spare.values()].includes(char)) return false
    this.spare.set(SPARE_CODES[this.nextSpare] as number, char)
    this.nextSpare = (this.nextSpare + 1) % SPARE_COUNT
    return true
  }

  private tap (code: number, stamp: number): void {
    this.out({ type: 'key', down: true, code, time: time(stamp) })
    this.out({ type: 'key', down: false, code, time: time(stamp) })
  }
}

// An event's stamp counts from this page's start; a program compares it with frame times and CLOCK_MONOTONIC, whose
// zero is the time origin's.
export const time = (stamp: number): number => Math.round(steady(stamp)) >>> 0

const encoder = new TextEncoder()
export const utf8Length = (text: string): number => encoder.encode(text).length
