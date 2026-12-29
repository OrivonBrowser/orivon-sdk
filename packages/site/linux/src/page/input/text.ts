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
  on('compositionend', (event) => {
    keyboard.preedit('', 0)
    keyboard.commit(event.data, event.timeStamp)
    element.value = ''
  })
  on('input', (event) => {
    const input = event as globalThis.InputEvent
    // Here and not on compositionupdate, which comes before the field holds the text: its caret is a step behind there.
    if (input.isComposing) {
      const data = input.data ?? ''
      keyboard.preedit(data, utf8Length(data.slice(0, element.selectionEnd)))
      return
    }
    // Text that arrived with no key of its own: an emoji picker, a phone's keyboard. A paste is the clipboard's.
    if (input.inputType === 'insertText' && input.data !== null) keyboard.commit(input.data, input.timeStamp)
    // A line break inside inserted text comes with no data.
    else if (input.inputType === 'insertText' || input.inputType === 'insertLineBreak') keyboard.commit('\n', input.timeStamp)
    element.value = ''
  })

  // Another tab in front does not blur the field, and a program must still be told the keyboard left and came back.
  const doc = parent.ownerDocument
  doc.addEventListener('visibilitychange', () => {
    // The field stays the document's while the keyboard is in the address bar or another window: that is no focus.
    if (doc.activeElement === element) element.dispatchEvent(new FocusEvent(doc.visibilityState === 'visible' && doc.hasFocus() ? 'focus' : 'blur'))
  }, { signal })

  return {
    element,
    focus: () => { element.focus({ preventScroll: true }) },
    place: (x, y, height) => { Object.assign(element.style, { left: `${x}px`, top: `${y}px`, height: `${height}px` }) }
  }
}
