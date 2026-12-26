// The launcher page of a server project, in a stand-in page with a stand-in server: what it starts and shows, two tabs of the
// site, and a server that ends.
import { describe, expect, it } from 'vitest'
import { launch } from '../src/server/launcher/launch.ts'
import type { RunningServer, ServerStart } from '../src/plugins/types.ts'

class Element {
  textContent = ''
  hidden = false
  children: Element[] = []
  attributes: Record<string, string> = {}
  loaded: string[] = []
  private readonly heard: Record<string, Array<(event: unknown) => void>> = {}
  readonly tag: string
  constructor (tag: string) { this.tag = tag }
  setAttribute (name: string, value: string): void { this.attributes[name] = value }
  addEventListener (name: string, listener: (event: unknown) => void): void { (this.heard[name] ??= []).push(listener) }
  fire (name: string, more: Record<string, unknown> = {}): void { for (const listener of this.heard[name] ?? []) listener(more) }
  append (child: Element): void {
    this.children.push(child)
    if (child.tag === 'webview') queueMicrotask(() => { child.fire('did-finish-load') })
  }

  remove (): void {}
  async loadURL (url: string): Promise<void> { this.loaded.push(url) }
}

/** One lock for every tab, given to the next tab that asked when the one that holds it goes. */
function locks (): { of (): { request: LockManager['request'] }, close (tab: number): void } {
  const waiting: Array<{ tab: number, run: () => unknown }> = []
  let holder: number | undefined
  let tabs = 0
  const next = (): void => {
    const first = waiting.shift()
    holder = first?.tab
    if (first !== undefined) queueMicrotask(first.run)
  }
  return {
    of: () => {
      const tab = ++tabs
      return { request: (async (_name: string, run: () => unknown) => { waiting.push({ tab, run }); if (holder === undefined) next() }) as unknown as LockManager['request'] }
    },
    close: (tab) => { if (holder === tab) next() }
  }
}

interface Server { options: ServerStart, output (stream: 'stdout' | 'stderr', text: string): void, exit (code: number | null, signal: string | null, reason?: string): void }

const server: ServerStart = { run: 'bin/server.js', args: [], env: {}, files: [] }
const settle = async (): Promise<void> => { for (let i = 0; i < 40; i += 1) await new Promise((done) => setImmediate(done)) }

function page (lock: ReturnType<typeof locks>, up: { answers: boolean }, fails?: string): { at: (id: string) => Element, document: { title: string }, started: Server[], logged: string[], opened: string[] } {
  const elements: Record<string, Element> = {}
  const at = (id: string): Element => (elements[id] ??= new Element(id))
  const document = { title: '', getElementById: at, createElement: (tag: string) => new Element(tag) }
  const started: Server[] = []
  const logged: string[] = []
  const opened: string[] = []
  launch({
    start: (options): RunningServer => {
      if (fails !== undefined) throw new Error(fails)
      let output: Server['output'] = () => {}
      let exit: Server['exit'] = () => {}
      started.push({ options, output: (...all) => { output(...all) }, exit: (...all) => { exit(...all) } })
      return { onOutput: (listener) => { output = listener }, onExit: (listener) => { exit = listener }, stop: () => {} }
    },
    server,
    port: 8123,
    name: 'notes',
    document: document as unknown as Document,
    window: { open: (url) => { opened.push(String(url)); return null } },
    locks: lock.of(),
    probe: async () => up.answers,
    sleep: async () => { await new Promise((done) => setImmediate(done)) },
    log: (stream, line) => { logged.push(`${stream} ${line}`) }
  })
  return { at, document, started, logged, opened }
}

const view = (tab: ReturnType<typeof page>): Element => tab.at('stage').children[0] as Element

describe('the launcher page', () => {
  it('starts the server, waits until its port answers, and only then shows it', async () => {
    const up = { answers: false }
    const tab = page(locks(), up)
    await settle()
    expect(tab.started).toHaveLength(1)
    expect(tab.started[0]?.options).toBe(server)
    expect(tab.at('stage').children).toEqual([])
    expect(tab.at('status').textContent).toBe('Starting notes...')
    up.answers = true
    await settle()
    expect(view(tab).attributes['src']).toBe('about:blank')
    expect(view(tab).loaded).toEqual(['http://127.0.0.1:8123/'])
    expect(tab.at('cover').hidden).toBe(true)
  })

  it('takes the title of the shown page, opens its links as tabs and says what it cannot do', async () => {
    const tab = page(locks(), { answers: true })
    await settle()
    view(tab).fire('page-title-updated', { title: 'Notes home' })
    expect(tab.document.title).toBe('Notes home')
    view(tab).fire('orivon-popup', { detail: { url: 'https://example.org/' } })
    view(tab).fire('orivon-popup', { detail: { url: 'file:///etc/passwd' } })
    view(tab).fire('orivon-download', { detail: { filename: 'a.bin' } })
    expect(tab.opened).toEqual(['https://example.org/'])
    expect(tab.at('notices').children.map((one) => one.textContent).join(' ')).toContain('a.bin')
    expect(tab.at('notices').children).toHaveLength(2)
  })

  it('runs one server for two tabs, and the second runs its own when the first is gone', async () => {
    const lock = locks()
    const up = { answers: true }
    const first = page(lock, up)
    const second = page(lock, up)
    await settle()
    expect([first.started.length, second.started.length]).toEqual([1, 0])
    expect(view(second).loaded).toEqual(['http://127.0.0.1:8123/'])
    lock.close(1)
    await settle()
    expect(second.started).toHaveLength(1)
    expect(view(second).loaded).toHaveLength(2)
  })

  it('says how an ended server ended, with its last lines, and starts it again on the button', async () => {
    const tab = page(locks(), { answers: true })
    await settle()
    const [run] = tab.started
    for (let line = 0; line < 50; line += 1) run?.output('stdout', `line ${String(line)}\n`)
    run?.output('stderr', 'half a li')
    run?.output('stderr', 'ne')
    run?.exit(3, null)
    await settle()
    expect(tab.at('status').textContent).toBe('The server ended with code 3.')
    expect(tab.at('cover').hidden).toBe(false)
    expect(tab.at('output').textContent.split('\n')).toHaveLength(40)
    expect(tab.at('output').textContent).toContain('half a line')
    expect(tab.logged).toContain('stdout line 0')
    expect(tab.at('restart').hidden).toBe(false)
    expect(tab.started).toHaveLength(1)
    tab.at('restart').fire('click')
    await settle()
    expect(tab.started).toHaveLength(2)
    expect(tab.at('cover').hidden).toBe(true)
  })

  it('says why a server did not start', async () => {
    const tab = page(locks(), { answers: false }, 'no memory')
    await settle()
    expect(tab.at('status').textContent).toBe('The server did not start: no memory')
    expect(tab.at('restart').hidden).toBe(false)
  })
})
