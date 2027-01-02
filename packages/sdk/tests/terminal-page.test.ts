// The page of a terminal program, in a stand-in page with a stand-in terminal and program: how it starts, the line of arguments,
// a line from the address, a program that ends or prints faster than it is shown, and a service in two tabs.
import { describe, expect, it } from 'vitest'
import type { RunningTerminal, ServerStart, TerminalStart } from '../src/plugins/types.ts'
import { SAID, launch } from '../src/terminal/page/launch.ts'
import { lineOf, wordsOf } from '../src/terminal/page/line.ts'
import type { TerminalKind } from '../src/terminal/settings.ts'

describe('the line of arguments', () => {
  it.each([
    ['', []],
    ['  --a  b ', ['--a', 'b']],
    ['--message "two words" \'it"s\' a\\ b', ['--message', 'two words', 'it"s', 'a b']],
    ['"" x="1 2"y', ['', 'x=1 2y']],
    ['"a\\"b\\\\c" \'a\\b\' $HOME *.js | x', ['a"b\\c', 'a\\b', '$HOME', '*.js', '|', 'x']],
    ['"never closed', ['never closed']]
  ])('%j is %j', (line, words) => {
    expect(wordsOf(line)).toEqual(words)
  })

  it('reads back as it was written', () => {
    for (const words of [['--a', 'b c', '', 'it\'s', 'a"b', 'c:\\x y'], []]) expect(wordsOf(lineOf(words))).toEqual(words)
  })
})

class Element {
  textContent = ''
  value = ''
  hidden = false
  readOnly = false
  focused = 0
  private readonly heard: Record<string, Array<(event: unknown) => void>> = {}
  addEventListener (name: string, listener: (event: unknown) => void): void { (this.heard[name] ??= []).push(listener) }
  fire (name: string): void { for (const listener of this.heard[name] ?? []) listener({ preventDefault: () => {} }) }
  focus (): void { this.focused += 1 }
}

interface Program { options: TerminalStart, calls: string[], output (text: string): void, exit (code: number | null, signal?: string | null, reason?: string): void }

/** One lock for every tab, given to the next that asked once the tab that holds it goes. */
function locks (): { request: LockManager['request'], release (): void } {
  const waiting: Array<() => unknown> = []
  let held = false
  const next = (): void => { const run = waiting.shift(); held = run !== undefined; run?.() }
  return { request: (async (_name: string, run: () => unknown) => { waiting.push(run); if (!held) next() }) as unknown as LockManager['request'], release: next }
}

function page (kind: TerminalKind, { search = '', args = ['--no-updates'], lock = locks(), fails }: { search?: string, args?: string[], lock?: ReturnType<typeof locks>, fails?: string } = {}) {
  const elements: Record<string, Element> = {}
  const at = (id: string): Element => (elements[id] ??= new Element())
  const document = { title: '', getElementById: at }
  const started: Program[] = []
  const shown: string[] = []
  const later: Array<() => void> = []
  const addresses: string[] = []
  const unread: Array<() => void> = []
  const hears: { input?: (text: string) => void, resize?: (columns: number, rows: number) => void, title?: (title: string) => void } = {}
  const state = { reads: true }
  const program: ServerStart = { run: 'bin.mjs', args, env: { MINE: '1' }, files: [] }
  launch({
    start: (options): RunningTerminal => {
      if (fails !== undefined) throw new Error(fails)
      const calls: string[] = []
      let output: (stream: 'stdout' | 'stderr', text: string) => void = () => {}
      let exit: (code: number | null, signal: string | null, reason?: string) => void = () => {}
      started.push({ options, calls, output: (text) => { output('stdout', text) }, exit: (code, signal = null, reason) => { exit(code, signal, reason) } })
      return {
        onOutput: (heard) => { output = heard },
        onExit: (heard) => { exit = heard },
        write: (text) => { calls.push(`write ${text}`) },
        resize: (columns, rows) => { calls.push(`resize ${String(columns)}x${String(rows)}`) },
        pause: () => { calls.push('pause') },
        resume: () => { calls.push('resume') },
        stop: (signal) => { calls.push(`stop ${String(signal)}`) }
      }
    },
    program,
    kind,
    name: 'notes',
    document: document as unknown as Document,
    location: { search, pathname: '/', hash: '' },
    history: { replaceState: (_state, _title, address) => { addresses.push(String(address)) } },
    locks: lock,
    screen: {
      size: () => ({ columns: 100, rows: 30 }),
      write: (text, done) => { shown.push(text); if (state.reads) done?.(); else if (done !== undefined) unread.push(done) },
      settle: (done) => { shown.push('<settled>'); done() },
      onInput: (heard) => { hears.input = heard },
      onResize: (heard) => { hears.resize = heard },
      onTitle: (heard) => { hears.title = heard },
      focus: () => { at('terminal').focus() }
    },
    wait: (_ms, then) => { later.push(then) }
  })
  return { at, document, started, shown, later, addresses, unread, hears, state }
}
const last = (tab: ReturnType<typeof page>): Program => tab.started.at(-1) as Program

describe('a command', () => {
  it('starts with the arguments of the project, in a terminal of the size on the page, and takes what is typed', () => {
    const tab = page('command')
    expect(tab.started).toHaveLength(1)
    expect(last(tab).options).toEqual({ run: 'bin.mjs', args: ['--no-updates'], env: { TERM: 'xterm-256color', COLORTERM: 'truecolor', MINE: '1' }, files: [], terminal: { columns: 100, rows: 30 } })
    expect(tab.at('line')).toMatchObject({ value: '--no-updates', readOnly: true })
    expect(tab.at('status').textContent).toBe(SAID.running)
    tab.hears.input?.('y\r')
    tab.hears.resize?.(80, 24)
    last(tab).output('hello\r\n')
    expect(last(tab).calls).toEqual(['write y\r', 'resize 80x24'])
    expect(tab.shown.join('')).toContain('$ notes --no-updates')
    expect(tab.shown.at(-1)).toBe('hello\r\n')
  })

  it('leaves what it printed when it ends, says how, and runs again with another line, which the address then holds', () => {
    const tab = page('command')
    last(tab).output('first')
    last(tab).exit(3)
    expect(tab.shown.join('')).toContain('first<settled>')
    expect(tab.shown.join('')).toContain('[Ended with code 3.]')
    expect(tab.at('status').textContent).toBe('Ended with code 3.')
    expect(tab.at('run').hidden).toBe(false)
    expect(tab.at('line').focused).toBe(1)
    tab.hears.input?.('dropped')
    tab.at('line').value = '--message "two words"'
    tab.at('bar').fire('submit')
    expect(last(tab).options.args).toEqual(['--message', 'two words'])
    expect(tab.addresses).toEqual(['/?args=--message+%22two+words%22'])
    last(tab).exit(0)
    expect(tab.at('status').textContent).toBe('Ended.')
  })

  it('never runs a line that came with the address before the person says so', () => {
    const tab = page('command', { search: '?args=--storage%20%2Ftmp' })
    expect(tab.started).toHaveLength(0)
    expect(tab.at('line').value).toBe('--storage /tmp')
    expect(tab.at('status').textContent).toBe(SAID.fromAddress)
    tab.at('bar').fire('submit')
    expect(last(tab).options.args).toEqual(['--storage', '/tmp'])
    expect(tab.addresses).toEqual([])
    expect(page('command', { search: '?args=--no-updates' }).started).toHaveLength(1)
  })

  it('says why one did not start, and can be tried again', () => {
    const tab = page('command', { fails: 'no program' })
    expect(tab.at('status').textContent).toBe('It did not start: no program')
    expect(tab.at('run').hidden).toBe(false)
  })

  it('is asked to stop, and can be ended where it does not', () => {
    const tab = page('command')
    tab.at('stop').fire('click')
    expect(tab.at('status').textContent).toBe(SAID.stopping)
    tab.later[0]?.()
    tab.at('stop').fire('click')
    expect(last(tab).calls).toEqual(['stop SIGTERM', 'stop SIGKILL'])
    last(tab).exit(null, 'SIGKILL')
    expect(tab.at('status').textContent).toBe('Ended by SIGKILL.')
  })

  it('is held while it prints faster than it is shown', () => {
    const tab = page('command')
    tab.state.reads = false
    for (let i = 0; i < 3; i += 1) last(tab).output('x'.repeat(600_000))
    expect(last(tab).calls).toEqual(['pause'])
    for (const done of tab.unread.splice(0)) done()
    expect(last(tab).calls).toEqual(['pause', 'resume'])
  })
})

describe('a full-screen program', () => {
  it('has the whole tab while it runs, and the line comes when it ends', () => {
    const tab = page('screen')
    expect(tab.at('bar').hidden).toBe(true)
    expect(tab.shown).toEqual([])
    tab.hears.title?.('notes: inbox')
    expect(tab.document.title).toBe('notes: inbox')
    last(tab).exit(0)
    expect(tab.document.title).toBe('notes')
    expect(tab.at('bar').hidden).toBe(false)
    expect(tab.at('run').textContent).toBe('Start again')
    tab.at('bar').fire('submit')
    expect(tab.started).toHaveLength(2)
    expect(tab.at('bar').hidden).toBe(true)
  })

  it('shows the line of the address first', () => {
    const tab = page('screen', { search: '?args=x' })
    expect(tab.at('bar').hidden).toBe(false)
    expect(tab.started).toHaveLength(0)
  })
})

describe('a service', () => {
  it('runs in one tab, says it stops with the tab, and starts in the next once that one is gone', () => {
    const lock = locks()
    const first = page('service', { lock })
    const second = page('service', { lock })
    expect(first.at('status').textContent).toBe(SAID.service)
    expect(first.at('status').textContent).toContain('stops when this tab closes')
    expect(second.started).toHaveLength(0)
    expect(second.at('status').textContent).toBe(SAID.elsewhere)
    expect(second.at('run').hidden).toBe(true)
    second.at('bar').fire('submit')
    expect(second.started).toHaveLength(0)
    lock.release()
    expect(second.started).toHaveLength(1)
  })
})
