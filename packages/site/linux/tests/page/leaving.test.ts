import { expect, it } from 'vitest'
import { askBeforeLeaving } from '../../src/page/leaving.js'

const asked = (running: boolean, served: boolean): boolean => {
  const window = Object.assign(new EventTarget(), { document: { querySelector: () => served ? {} : null } })
  askBeforeLeaving(window as unknown as Window, () => running, new AbortController().signal)
  return !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
}

it('asks while a program runs, and not on a page that `start` reloads', () => {
  expect([asked(true, false), asked(false, false), asked(true, true)]).toEqual([true, false, false])
})
