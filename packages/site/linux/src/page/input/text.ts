// The hidden text field that holds the focus: the only way a page gets input methods, dead keys and the phone's keyboard.

import { type Keyboard, utf8Length } from './keyboard.js'

export interface TextField {
  element: HTMLTextAreaElement
  focus (): void
  /** Where the program's caret is, so that a candidate window opens beside it. */
  place (x: number, y: number, height: number): void
}

export function textField (parent: HTMLElement, keyboard: Keyboard, signal: AbortSignal): TextField {
  const element = parent.ownerDocument.createElement('textarea')
  element.setAttribute('aria-label', 'Program input')
  element.setAttribute('autocapitalize', 'off')
  element.setAttribute('autocomplete', 'off')
  element.spellcheck = false
  Object.assign(element.style, { position: 'absolute', left: '0', top: '0', width: '1px', height: '1em', opacity: '0', padding: '0', border: '0', resize: 'none', overflow: 'hidden', pointerEvents: 'none' })
  parent.append(element)
  signal.addEventListener('abort', () => { element.remove() })
  const on = <K extends keyof HTMLElementEventMap>(type: K, run: (event: HTMLElementEventMap[K]) => void): void => { element.addEventListener(type, run, { signal }) }

  on('keydown', (event) => { keyboard.keydown(event) })
  on('keyup', (event) => { keyboard.keyup(event) })
  on('compositionupdate', (event) => {
    keyboard.preedit(event.data, utf8Length(event.data.slice(0, element.selectionEnd ?? event.data.length)))
  })
  on('compositionend', (event) => {
    keyboard.preedit('', 0)
    keyboard.commit(event.data, event.timeStamp)
    element.value = ''
  })
  on('input', (event) => {
    const input = event as globalThis.InputEvent
    if (input.isComposing) return
    // Text that arrived with no key of its own: an emoji picker, a phone's keyboard. A paste is the clipboard's.
    if (input.inputType === 'insertText' && input.data !== null) keyboard.commit(input.data, input.timeStamp)
    element.value = ''
  })

  return {
    element,
    focus: () => { element.focus({ preventScroll: true }) },
    place: (x, y, height) => { Object.assign(element.style, { left: `${x}px`, top: `${y}px`, height: `${height}px` }) }
  }
}
