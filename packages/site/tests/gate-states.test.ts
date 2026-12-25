import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CORE_SOURCE, loadCore, sharedCore } from './gate-harness.ts'
import type { Core, Effect, Env, State, ViewFacts } from './gate-harness.ts'

const core = sharedCore()
const STATES: State[] = ['idle', 'opening', 'opened', 'not-installed', 'unsure', 'downloading']
const EVENTS = ['pressed', 'blurred', 'hidden', 'elapsed', 'again', 'download', 'continue']
const ROWS = ['', 'chrome-windows', 'unknown']

/** The rows measured to report a missing handler. Empty in this build; a test that needs one fills it in the source it loads. */
const WITH_A_MEASURED_ROW = CORE_SOURCE.replace(/const MEASURED = Object\.freeze\(\[\]\)/, "const MEASURED = Object.freeze(['chrome-windows'])")

describe('the states, one event at a time', () => {
  const step = (state: string, type: string, extra: Record<string, unknown> = {}, on: Core = core): { state: State, effect?: Effect } => on.reduce(state, { type, ...extra })

  it.each([
    ['idle', 'pressed', {}, { state: 'opening', effect: 'open' }],
    ['opening', 'blurred', {}, { state: 'opened' }],
    ['opening', 'hidden', {}, { state: 'opened' }],
    ['opening', 'elapsed', { focused: true, row: '' }, { state: 'unsure' }],
    ['opening', 'elapsed', { focused: false, row: '' }, { state: 'opened' }],
    ['opened', 'again', {}, { state: 'opening', effect: 'open' }],
    ['unsure', 'again', {}, { state: 'opening', effect: 'open' }],
    ['not-installed', 'again', {}, { state: 'opening', effect: 'open' }],
    ['idle', 'download', {}, { state: 'downloading' }],
    ['opened', 'download', {}, { state: 'downloading' }],
    ['unsure', 'download', {}, { state: 'downloading' }],
    ['not-installed', 'download', {}, { state: 'downloading' }],
    ['downloading', 'download', {}, { state: 'downloading' }],
    ['downloading', 'pressed', {}, { state: 'opening', effect: 'open' }]
  ] as Array<[string, string, Record<string, unknown>, { state: State, effect?: Effect }]>)('%s on %s %j is %j', (state, type, extra, expected) => {
    expect(step(state, type, extra)).toEqual(expected)
  })

  it.each(STATES)('%s stays where it is on a continue, and asks to go on to the site', (state) => {
    expect(step(state, 'continue')).toEqual({ state, effect: 'continue' })
  })

  it('ignores what means nothing in a state: a second press while opening, a blur before a press, a stray tick', () => {
    expect(step('opening', 'pressed')).toEqual({ state: 'opening' })
    expect(step('opening', 'again')).toEqual({ state: 'opening' })
    expect(step('idle', 'blurred')).toEqual({ state: 'idle' })
    expect(step('idle', 'hidden')).toEqual({ state: 'idle' })
    expect(step('idle', 'elapsed', { focused: true, row: '' })).toEqual({ state: 'idle' })
    expect(step('opened', 'elapsed', { focused: true, row: '' })).toEqual({ state: 'opened' })
    expect(step('unsure', 'blurred')).toEqual({ state: 'unsure' })
    expect(step('unsure', 'pressed')).toEqual({ state: 'unsure' })
    expect(step('opened', 'hidden')).toEqual({ state: 'opened' })
    expect(step('opening', 'download')).toEqual({ state: 'opening' })
    expect(step('downloading', 'blurred')).toEqual({ state: 'downloading' })
    expect(step('downloading', 'elapsed', { focused: true, row: '' })).toEqual({ state: 'downloading' })
  })

  it('starts from idle for a state it does not know, and ignores an event it does not know', () => {
    expect(step('gone', 'pressed')).toEqual({ state: 'idle' })
    expect(step('idle', 'shake')).toEqual({ state: 'idle' })
    expect(core.reduce('idle', {} as never)).toEqual({ state: 'idle' })
  })
})

describe('not installed', () => {
  /** Every state the reducer reaches from idle, over every event, with the rows a page might name. */
  function reachable (on: Core): Set<string> {
    const seen = new Set<string>(['idle'])
    const queue = ['idle']
    while (queue.length > 0) {
      const state = queue.shift() as string
      for (const type of EVENTS) {
        for (const focused of [true, false]) {
          for (const row of ROWS) {
            const next = on.reduce(state, { type, focused, row }).state
            if (!seen.has(next)) { seen.add(next); queue.push(next) }
          }
        }
      }
    }
    return seen
  }

  it('is unreachable while no row is measured, for any row, focus or event', () => {
    expect([...reachable(core)].sort()).toEqual(['downloading', 'idle', 'opened', 'opening', 'unsure'])
    for (const row of [...ROWS, 'chrome-windows', undefined]) expect(core.reduce('opening', { type: 'elapsed', focused: true, row: row as string }).state).toBe('unsure')
  })

  it('is reached, with a download, only by a measured row whose page kept the focus', () => {
    const measured = loadCore(WITH_A_MEASURED_ROW)
    expect(WITH_A_MEASURED_ROW).not.toBe(CORE_SOURCE)
    expect(measured.reduce('opening', { type: 'elapsed', focused: true, row: 'chrome-windows' })).toEqual({ state: 'not-installed', effect: 'download' })
    expect(measured.reduce('opening', { type: 'elapsed', focused: true, row: 'unknown' })).toEqual({ state: 'unsure' })
    expect(measured.reduce('opening', { type: 'elapsed', focused: false, row: 'chrome-windows' })).toEqual({ state: 'opened' })
    expect(measured.reduce('opening', { type: 'blurred', row: 'chrome-windows' })).toEqual({ state: 'opened' })
    expect([...reachable(measured)].sort()).toEqual(['downloading', 'idle', 'not-installed', 'opened', 'opening', 'unsure'])
  })
})

describe('no state is a dead end', () => {
  it('lets every state go on to the site, and every state but a press in progress try again', () => {
    for (const state of STATES) {
      expect(core.reduce(state, { type: 'continue' }).effect, state).toBe('continue')
      const retry = state === 'idle' || state === 'downloading' ? 'pressed' : 'again'
      if (state !== 'opening') expect(core.reduce(state, { type: retry }), state).toEqual({ state: 'opening', effect: 'open' })
    }
  })

  it('leaves opening by itself: a blur, a hidden tab or the timer ends it', () => {
    for (const type of ['blurred', 'hidden']) expect(core.reduce('opening', { type }).state).not.toBe('opening')
    expect(core.reduce('opening', { type: 'elapsed', focused: true, row: '' }).state).not.toBe('opening')
    expect(core.reduce('opening', { type: 'elapsed', focused: false, row: '' }).state).not.toBe('opening')
  })

  it('shows, in every state, an enabled way on to the site, and in every state but a press in progress another one as well', () => {
    for (const state of STATES) {
      for (const link of ['orivon:open?u=vitalik.eth', undefined]) {
        const view = core.viewOf(state, { link, name: 'vitalik.eth' })
        const enabled = view.actions.filter((action) => !action.disabled).map((action) => action.id)
        expect(enabled, `${state} ${String(link)}`).toContain('continue')
        if (state !== 'opening') expect(enabled.length, `${state} ${String(link)}`).toBeGreaterThan(1)
      }
    }
  })
})

describe('the machine, under fake timers', () => {
  interface Run { machine: ReturnType<Core['createMachine']>, performed: Effect[], seen: State[], focus: { value: boolean }, row: { value: string } }

  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  function run (on: Core = core, row = '', perform?: (effect: Effect) => void): Run {
    const performed: Effect[] = []
    const seen: State[] = []
    const focus = { value: true }
    const rowBox = { value: row }
    const env: Env = {
      set: (fn, ms) => setTimeout(fn, ms),
      clear: (timer) => { clearTimeout(timer as ReturnType<typeof setTimeout>) },
      focused: () => focus.value,
      get row () { return rowBox.value },
      changed: (state) => { seen.push(state) },
      perform: (effect) => { performed.push(effect); perform?.(effect) }
    }
    return { machine: on.createMachine(env), performed, seen, focus, row: rowBox }
  }

  it('starts idle, and a press opens Orivon and waits', () => {
    const { machine, performed, seen } = run()
    expect(machine.state).toBe('idle')
    machine.send('pressed')
    expect(machine.state).toBe('opening')
    expect(performed).toEqual(['open'])
    expect(seen).toEqual(['opening'])
    expect(vi.getTimerCount()).toBe(1)
  })

  it('asks "Did Orivon open?" when the wait ends with the page still focused and no row measured', () => {
    const { machine, performed } = run()
    machine.send('pressed')
    vi.advanceTimersByTime(core.WAIT_MS - 1)
    expect(machine.state).toBe('opening')
    vi.advanceTimersByTime(1)
    expect(machine.state).toBe('unsure')
    expect(performed).toEqual(['open'])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('takes a blur or a hidden page within the wait as Orivon opening, and the timer then ends', () => {
    for (const sign of ['blurred', 'hidden']) {
      const { machine } = run()
      machine.send('pressed')
      vi.advanceTimersByTime(core.WAIT_MS / 2)
      machine.send(sign)
      expect(machine.state).toBe('opened')
      expect(vi.getTimerCount()).toBe(0)
      vi.advanceTimersByTime(core.WAIT_MS * 4)
      expect(machine.state).toBe('opened')
    }
  })

  it('takes a page that lost the focus without saying so as Orivon opening too', () => {
    const { machine, focus } = run()
    machine.send('pressed')
    focus.value = false
    vi.advanceTimersByTime(core.WAIT_MS)
    expect(machine.state).toBe('opened')
  })

  it('opens again from every state that offers it, with one wait running at a time', () => {
    const { machine, performed } = run()
    machine.send('pressed')
    vi.advanceTimersByTime(core.WAIT_MS)
    expect(machine.state).toBe('unsure')
    machine.send('again')
    expect(machine.state).toBe('opening')
    expect(vi.getTimerCount()).toBe(1)
    machine.send('blurred')
    machine.send('again')
    expect(machine.state).toBe('opening')
    expect(vi.getTimerCount()).toBe(1)
    expect(performed).toEqual(['open', 'open', 'open'])
  })

  it('ignores a second press while it is opening: one navigation, one wait', () => {
    const { machine, performed } = run()
    machine.send('pressed')
    machine.send('pressed')
    machine.send('again')
    expect(performed).toEqual(['open'])
    expect(vi.getTimerCount()).toBe(1)
  })

  it('asks to go on to the site from every state, and leaves the wait of a press that is still being answered', () => {
    for (const before of [[], ['pressed'], ['pressed', 'blurred'], ['pressed', 'elapsed']]) {
      const { machine, performed } = run()
      for (const type of before) {
        machine.send(type)
        if (type === 'elapsed') vi.advanceTimersByTime(core.WAIT_MS)
      }
      machine.send('continue')
      expect(performed.at(-1)).toBe('continue')
      expect(vi.getTimerCount()).toBe(machine.state === 'opening' ? 1 : 0)
      vi.clearAllTimers()
    }
  })

  it('starts the download by itself only for a measured row, and only when the page kept the focus', () => {
    const measured = loadCore(WITH_A_MEASURED_ROW)
    const kept = run(measured, 'chrome-windows')
    kept.machine.send('pressed')
    vi.advanceTimersByTime(measured.WAIT_MS)
    expect(kept.machine.state).toBe('not-installed')
    expect(kept.performed).toEqual(['open', 'download'])

    const other = run(measured, 'unknown')
    other.machine.send('pressed')
    vi.advanceTimersByTime(measured.WAIT_MS)
    expect(other.machine.state).toBe('unsure')
    expect(other.performed).toEqual(['open'])

    const never = run(core, 'chrome-windows')
    never.machine.send('pressed')
    vi.advanceTimersByTime(core.WAIT_MS)
    expect(never.machine.state).toBe('unsure')
  })

  it('goes on through a navigation that throws: the wait still ends in a question', () => {
    const { machine } = run(core, '', (effect) => { if (effect === 'open') throw new Error('blocked') })
    machine.send('pressed')
    expect(machine.state).toBe('opening')
    vi.advanceTimersByTime(core.WAIT_MS)
    expect(machine.state).toBe('unsure')
  })

  it('goes on through a page that throws when told of a change', () => {
    const performed: Effect[] = []
    const machine = core.createMachine({
      set: (fn, ms) => setTimeout(fn, ms),
      clear: (timer) => { clearTimeout(timer as ReturnType<typeof setTimeout>) },
      focused: () => true,
      row: '',
      changed: () => { throw new Error('render failed') },
      perform: (effect) => { performed.push(effect) }
    })
    machine.send('pressed')
    expect(performed).toEqual(['open'])
    vi.advanceTimersByTime(core.WAIT_MS)
    expect(machine.state).toBe('unsure')
  })
})

describe('the words', () => {
  const link = 'orivon:open?u=vitalik.eth'
  const words = core.WORDS as Record<string, string>

  it('hold the sentences of the page, in English', () => {
    expect(words.title).toBe('You are accessing a Web3site')
    expect(words.line).toBe('To open it you need a browser that supports its advanced capabilities.')
    expect(words.open).toBe('Open in Orivon')
    expect(words.continue).toBe('Continue in this browser')
    expect(words.opening).toBe('Opening Orivon\u2026')
    expect(words.notInstalled).toBe('Orivon is not installed. Starting the download\u2026')
    expect(words.unsure).toBe('Did Orivon open?')
    expect((core.WORDS.opened as (name: string) => string)('vitalik.eth')).toBe('Orivon is opening vitalik.eth. You can close this tab.')
    expect((core.WORDS.opened as (name: string) => string)('')).toBe('Orivon is opening this Web3site. You can close this tab.')
    expect(words.nothing).toBe('Nothing happened?')
    expect(words.download).toBe('Download Orivon')
    expect(words.again).toBe('Try again')
    expect(words.copy).toBe('Copy this address')
    expect(words.copied).toBe('Copied. Open it in Orivon.')
    expect(words.card).toBe('This Web3site works best in Orivon.')
  })

  it('never call the download Get Orivon, in any word', () => {
    for (const value of Object.values(core.WORDS)) expect(typeof value === 'string' ? value : value('x')).not.toMatch(/Get Orivon/i)
  })

  const labelsOf = (state: string, facts: ViewFacts): string[] => core.viewOf(state, facts).actions.map((action) => `${action.id}${action.disabled ? '*' : ''}:${action.label}`)

  it('say, in the idle state, what the page is and offer Open in Orivon and Continue', () => {
    const view = core.viewOf('idle', { link, name: 'vitalik.eth' })
    expect([view.heading, view.line]).toEqual([words.title, words.line])
    expect(labelsOf('idle', { link, name: 'vitalik.eth' })).toEqual(['open:Open in Orivon', 'continue:Continue in this browser'])
  })

  it('offer the download and a copy of the address instead of Open in Orivon when there is no link to hand over', () => {
    expect(labelsOf('idle', { link: undefined, name: '' })).toEqual(['download:Download Orivon', 'copy:Copy this address', 'continue:Continue in this browser'])
  })

  it('say after a copy that the address is copied and to open it in Orivon, and only then', () => {
    expect(core.viewOf('idle', { link: undefined, name: '', copied: true }).hint).toBe('Copied. Open it in Orivon.')
    expect(core.viewOf('idle', { link: undefined, name: '', copied: false }).hint).toBe('')
    expect(core.viewOf('idle', { link: undefined, name: '' }).hint).toBe('')
    expect(core.viewOf('idle', { link, name: 'vitalik.eth', copied: true }).hint).toBe('')
    expect(labelsOf('idle', { link: undefined, name: '', copied: true })).toEqual(labelsOf('idle', { link: undefined, name: '' }))
  })

  it('offer the download in place of Open in Orivon on a phone, which the download address then names the link for', () => {
    expect(labelsOf('idle', { link, name: 'vitalik.eth', phone: true })).toEqual(['download:Download Orivon', 'continue:Continue in this browser'])
    expect(core.downloadFor(link)).toBe(`${core.DOWNLOAD}#open=vitalik.eth`)
    expect(labelsOf('idle', { link, name: 'vitalik.eth', phone: false })).toEqual(['open:Open in Orivon', 'continue:Continue in this browser'])
    expect(labelsOf('idle', { link: undefined, name: '', phone: true })).toEqual(['download:Download Orivon', 'copy:Copy this address', 'continue:Continue in this browser'])
  })

  it('leave every other state as it is on a phone', () => {
    for (const state of STATES.filter((one) => one !== 'idle')) {
      expect(core.viewOf(state, { link, name: 'vitalik.eth', phone: true })).toEqual(core.viewOf(state, { link, name: 'vitalik.eth' }))
    }
  })

  it('say Opening Orivon... while opening, with the button held down', () => {
    expect(core.viewOf('opening', { link, name: 'vitalik.eth' }).line).toBe('Opening Orivon\u2026')
    expect(labelsOf('opening', { link, name: 'vitalik.eth' })).toEqual(['open*:Open in Orivon', 'continue:Continue'])
  })

  it('say Orivon is opening the name, and ask Nothing happened? with the download, Try again and Continue', () => {
    const view = core.viewOf('opened', { link, name: 'vitalik.eth' })
    expect(view.line).toBe('Orivon is opening vitalik.eth. You can close this tab.')
    expect(view.hint).toBe('Nothing happened?')
    expect(labelsOf('opened', { link, name: 'vitalik.eth' })).toEqual(['download:Download Orivon', 'again:Try again', 'continue:Continue'])
  })

  it('say Orivon is not installed and keep every way out while the download starts', () => {
    const view = core.viewOf('not-installed', { link, name: 'vitalik.eth' })
    expect(view.line).toBe('Orivon is not installed. Starting the download\u2026')
    expect(labelsOf('not-installed', { link, name: 'vitalik.eth' })).toEqual(['download:Download Orivon', 'again:Try again', 'continue:Continue'])
  })

  it('ask Did Orivon open? with the download, Try again and Continue', () => {
    expect(core.viewOf('unsure', { link, name: 'vitalik.eth' }).line).toBe('Did Orivon open?')
    expect(labelsOf('unsure', { link, name: 'vitalik.eth' })).toEqual(['download:Download Orivon', 'again:Try again', 'continue:Continue'])
  })

  it('never offer Try again where there is nothing to open', () => {
    for (const state of STATES) expect(labelsOf(state, { link: undefined, name: '' }).join(' '), state).not.toMatch(/again|open:|open\*:/)
  })

  it('show the idle page for a state it does not know', () => {
    expect(core.viewOf('gone', { link, name: '' }).line).toBe(words.line)
  })
})
