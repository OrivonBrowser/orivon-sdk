import { describe, expect, it } from 'vitest'
import { sharedCore } from './gate-harness.ts'

const core = sharedCore()
const outside = { framed: false, inOrivon: false }

describe('what shows', () => {
  it.each([
    ['the page, outside Orivon, with nothing remembered', { ...outside, mode: 'page', state: undefined }, 'page'],
    ['the card once Continue was chosen', { ...outside, mode: 'page', state: 'continue' }, 'card'],
    ['the page again after a card was closed: closing is not continuing', { ...outside, mode: 'page', state: 'closed' }, 'page'],
    ['the card in card mode', { ...outside, mode: 'card', state: undefined }, 'card'],
    ['the card in card mode after Continue', { ...outside, mode: 'card', state: 'continue' }, 'card'],
    ['nothing in card mode once the card was closed', { ...outside, mode: 'card', state: 'closed' }, 'none'],
    ['nothing in off mode', { ...outside, mode: 'off', state: undefined }, 'none'],
    ['nothing in off mode, whatever is remembered', { ...outside, mode: 'off', state: 'continue' }, 'none'],
    ['the page for a mode nobody defined', { ...outside, mode: 'banner', state: undefined }, 'page'],
    ['the page when no mode was given', { ...outside, mode: '', state: undefined }, 'page'],
    ['the page for something remembered that the gate never writes', { ...outside, mode: 'page', state: 'maybe' }, 'page'],
    ['nothing inside Orivon', { framed: false, inOrivon: true, mode: 'page', state: undefined }, 'none'],
    ['nothing inside Orivon in card mode', { framed: false, inOrivon: true, mode: 'card', state: undefined }, 'none'],
    ['nothing in a frame', { framed: true, inOrivon: false, mode: 'page', state: undefined }, 'none'],
    ['nothing in a frame, after Continue', { framed: true, inOrivon: false, mode: 'page', state: 'continue' }, 'none']
  ] as const)('%s', (_name, facts, expected) => {
    expect(core.decide({ ...facts })).toBe(expected)
  })

  it('decides every combination of its facts, and only ever answers none, page or card', () => {
    const answers = new Set<string>()
    for (const framed of [false, true]) {
      for (const inOrivon of [false, true]) {
        for (const mode of ['page', 'card', 'off', 'x']) {
          for (const state of [undefined, 'continue', 'closed', 'x']) {
            const answer = core.decide({ framed, inOrivon, mode, state })
            answers.add(answer)
            if (framed || inOrivon || mode === 'off') expect(answer).toBe('none')
          }
        }
      }
    }
    expect([...answers].sort()).toEqual(['card', 'none', 'page'])
  })

  it('never lets the page go away for anything but Continue: no state it remembers other than continue hides it', () => {
    for (const state of [undefined, 'closed', 'x', '']) expect(core.decide({ ...outside, mode: 'page', state })).toBe('page')
  })
})

describe('where the page is', () => {
  it('is inside Orivon when window.orivon has the shape every Orivon tab has: an object with a numeric version', () => {
    expect(core.inOrivon({ orivon: { version: 0 } })).toBe(true)
    expect(core.inOrivon({ orivon: { version: 7, app: {} } })).toBe(true)
  })

  it.each([
    ['no orivon', {}],
    ['an orivon that is not the API', { orivon: { app: {} } }],
    ['a version that is not a number', { orivon: { version: '1' } }],
    ['null', { orivon: null }],
    ['a function', { orivon: () => 1 }],
    ['a string', { orivon: 'orivon' }],
    ['no window at all', undefined],
    ['a window that throws when asked', Object.defineProperty({}, 'orivon', { get: () => { throw new Error('blocked') } })]
  ])('is outside Orivon with %s', (_name, win) => {
    expect(core.inOrivon(win)).toBe(false)
  })

  it('is framed when the top window is another one, and when that cannot be asked', () => {
    const self: Record<string, unknown> = {}
    self.self = self
    self.top = self
    expect(core.isFramed(self)).toBe(false)
    expect(core.isFramed({ self: {}, top: {} })).toBe(true)
    expect(core.isFramed(Object.defineProperty({ self: {} }, 'top', { get: () => { throw new Error('cross origin') } }))).toBe(true)
  })
})

describe('what the script tag says', () => {
  it('reads the mode, the address and the mount, and falls back to the page mode', () => {
    expect(core.configOf({ mode: 'card', address: 'site.eth', mount: '/repo' })).toEqual({ mode: 'card', address: 'site.eth', mount: '/repo' })
    expect(core.configOf({ mode: 'off' })).toEqual({ mode: 'off', address: '', mount: '' })
    expect(core.configOf({ mode: 'page' }).mode).toBe('page')
    expect(core.configOf({ mode: 'loud' }).mode).toBe('page')
    expect(core.configOf({})).toEqual({ mode: 'page', address: '', mount: '' })
  })

  it('takes nothing but strings, and survives having no tag at all', () => {
    expect(core.configOf({ address: 5, mount: [], mode: {} })).toEqual({ mode: 'page', address: '', mount: '' })
    expect(core.configOf(undefined)).toEqual({ mode: 'page', address: '', mount: '' })
    expect(core.configOf(null)).toEqual({ mode: 'page', address: '', mount: '' })
  })
})
