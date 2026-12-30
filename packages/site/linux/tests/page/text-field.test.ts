import { expect, it, vi } from 'vitest'
import type { Keyboard } from '../../src/page/input/keyboard.js'
import { textField } from '../../src/page/input/text.js'

it('says no focus to a page that comes into view without the keyboard', () => {
  vi.stubGlobal('FocusEvent', Event)
  const element = Object.assign(new EventTarget(), { style: {}, setAttribute: () => {}, remove: () => {} })
  let focused = false
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible', activeElement: element, hasFocus: () => focused, createElement: () => element })
  const said: string[] = []
  for (const type of ['focus', 'blur']) element.addEventListener(type, () => { said.push(type) })
  textField({ ownerDocument: doc, append: () => {} } as unknown as HTMLElement, {} as Keyboard, new AbortController().signal)
  // Shown beside another tab, or a window uncovered: the field is still the document's, the keyboard is elsewhere.
  doc.dispatchEvent(new Event('visibilitychange'))
  focused = true
  doc.dispatchEvent(new Event('visibilitychange'))
  expect(said).toEqual(['blur', 'focus'])
  vi.unstubAllGlobals()
})
