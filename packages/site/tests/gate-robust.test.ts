import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GATE_SOURCE, loadPage, pressable } from './gate-dom.ts'
import type { Page, PageOptions } from './gate-dom.ts'

const KEY = 'orivon-gate:state:'
const NAMED = 'https://vitalik.eth.limo/'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

const held = (page: Page): boolean => page.world.log.includes('write') || page.world.log.includes('stop')

/** What the site sees of a page the gate could not draw: it was never held, and nothing of the gate is in the document. */
function leavesTheSiteRunning (page: Page): void {
  expect(held(page)).toBe(false)
  expect(page.host()).toBeUndefined()
  expect(page.document.documentElement.children.map((node) => node.tag)).toEqual(['head', 'body'])
  expect(page.document.body.children).toEqual([])
  expect(page.document.head.children).toEqual([])
  expect(page.world.log.filter((entry) => entry.startsWith('listen:'))).toEqual([])
  expect(vi.getTimerCount()).toBe(0)
  expect(page.world.errors).toEqual([])
}

describe('an exception anywhere before the site is held', () => {
  it.each<[string, PageOptions]>([
    ['the browser refuses a shadow root', { attachShadowThrows: true }],
    ['the navigator cannot be read', { navigatorThrows: true }],
    ['the location cannot be read', { locationThrows: true }],
    ['a custom event cannot be made', { customEventThrows: true }],
    ['the first script is missing', { noCore: true }]
  ])('leaves the site running when %s', (_name, options) => {
    const page = loadPage({ address: NAMED, ...options })
    page.settle()
    leavesTheSiteRunning(page)
  })

  it('leaves the site running in card mode too', () => {
    for (const options of [{ attachShadowThrows: true }, { navigatorThrows: true }, { locationThrows: true }] as PageOptions[]) {
      const page = loadPage({ address: NAMED, data: { mode: 'card' }, ...options })
      page.settle()
      leavesTheSiteRunning(page)
    }
  })

  it('leaves the site running when it can neither write nor stop', () => {
    const page = loadPage({ address: NAMED, writeThrows: true, stopThrows: true })
    page.settle()
    expect(page.host()).toBeUndefined()
    expect(page.world.log.filter((entry) => entry.startsWith('insert:') || entry.startsWith('listen:'))).toEqual([])
    expect(page.world.errors).toEqual([])
  })
})

describe('an exception after the site is held', () => {
  it('starts the site by Continue when the page cannot be put in the document', () => {
    const page = loadPage({ address: NAMED, appendThrows: true })
    expect(held(page)).toBe(true)
    expect(page.world.stored.get(KEY)).toBe('continue')
    expect(page.world.reloads).toBe(1)
    expect(page.world.errors).toEqual([])
  })

  it('starts the site by Continue when the page cannot be placed in its shadow root', () => {
    const page = loadPage({ address: NAMED, showThrows: true })
    page.settle()
    expect(page.world.stored.get(KEY)).toBe('continue')
    expect(page.world.reloads).toBe(1)
    expect(page.world.errors).toEqual([])
  })

  it('uses the history marker for that where session storage throws', () => {
    const page = loadPage({ address: NAMED, appendThrows: true, storage: 'throws' })
    expect(page.world.replaced).toEqual([{ [KEY]: 'continue' }])
    expect(page.world.reloads).toBe(1)
  })

  it('does not reload in a loop where nothing can remember the choice', () => {
    const page = loadPage({ address: NAMED, appendThrows: true, storage: 'throws', historyRefuses: true })
    expect(page.world.reloads).toBe(0)
    expect(page.world.errors).toEqual([])
  })

  it('has nothing to start in card mode, where the site was never held', () => {
    const page = loadPage({ address: NAMED, data: { mode: 'card' }, showThrows: true })
    page.settle()
    expect(page.world.reloads).toBe(0)
    expect(page.world.stored.size).toBe(0)
    expect(held(page)).toBe(false)
  })

  it('keeps the page working when the stylesheet is signalled twice', () => {
    const page = loadPage({ address: NAMED })
    page.settle()
    page.settle('error')
    expect(page.all().filter((node) => node.tag === 'main')).toHaveLength(1)
  })
})

describe('a handler that fails', () => {
  it('never reaches the browser, and never stops a link: the click on Open is still followed', () => {
    // A stand-in for a page whose own state is broken: the status element's text cannot be set.
    const source = GATE_SOURCE.replace("const view = core.viewOf(machine.state, facts)", "const view = core.viewOf(machine.state, facts); if (machine.state === 'opening') throw new Error('render failed')")
    expect(source).not.toBe(GATE_SOURCE)
    const page = loadPage({ address: NAMED, gateSource: source })
    page.settle()
    pressable(page, 'open').click()
    page.flush()
    expect(page.world.navigations.map((nav) => nav.href)).toEqual(['orivon:open?u=vitalik.eth'])
    expect(page.world.errors).toEqual([])
    pressable(page, 'continue').click()
    expect(page.world.reloads).toBe(1)
  })

  it('leaves Continue working when the machine\'s timer cannot be set', () => {
    const page = loadPage({ address: NAMED })
    page.settle()
    ;(page.window as { setTimeout: unknown }).setTimeout = () => { throw new Error('no timers') }
    pressable(page, 'open').click()
    page.flush()
    expect(page.world.errors).toEqual([])
    pressable(page, 'continue').click()
    expect(page.world.reloads).toBe(1)
  })
})
