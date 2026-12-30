import { describe, expect, it } from 'vitest'
import { appearance } from '../../src/session/page/appearance.js'
import type { Settings } from '../../src/session/host.js'

// A page's media queries that can be changed, and no element can take AccentColor.
function page () {
  const on = new Set<string>()
  const listeners = new Map<string, () => void>()
  const window = {
    matchMedia: (query: string) => ({ get matches () { return on.has(query) }, addEventListener: (_: string, listener: () => void) => listeners.set(query, listener) }),
    document: { createElement: () => ({ style: { set color (_: string) {}, get color () { return '' } } }) }
  } as unknown as Window & typeof globalThis
  return { window, set: (query: string) => { on.add(query); listeners.get(query)?.() } }
}

describe('the appearance of a page', () => {
  it('tells contrast and reduced motion as they change', () => {
    const { window, set } = page()
    const seen: Settings[] = []
    const { read, listen } = appearance(window)
    listen((settings) => seen.push(settings))
    expect(read()).toMatchObject({ colorScheme: 0, highContrast: false, reducedMotion: false })
    expect(read().accent).toBeUndefined()
    set('(prefers-contrast: more)')
    set('(prefers-reduced-motion: reduce)')
    set('(prefers-color-scheme: dark)')
    expect(seen.map((s) => [s.colorScheme, s.highContrast, s.reducedMotion])).toEqual([[0, true, false], [0, true, true], [1, true, true]])
  })
})
