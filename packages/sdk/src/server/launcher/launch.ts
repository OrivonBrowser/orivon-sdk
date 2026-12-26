// The launcher page of a site that is a server with its own web pages: it starts the server through the plugin's module,
// waits until the server's port answers, and shows what it serves in a `<webview>` over the whole tab. One tab of the site
// runs the server, since its files are locked while it runs; any other tab shows that one, and runs its own when the first
// tab is gone. Everything it reaches is handed to it, and nothing here imports a module.
import type { RunningServer, ServerStart } from '../../plugins/types.ts'

export interface LaunchOptions {
  start (options: ServerStart): RunningServer
  server: ServerStart
  port: number
  /** What the site is called, until the shown page has a title. */
  name: string
  document: Document
  window: Pick<Window, 'open'>
  locks: Pick<LockManager, 'request'>
  /** Whether the address answers, with any HTTP status. */
  probe (url: string): Promise<boolean>
  sleep (ms: number): Promise<void>
  log (stream: 'stdout' | 'stderr', line: string): void
}

/** The name of the lock the one tab that runs the server holds. */
export const LOCK = 'orivon-server'
const LINES = 40
const WAIT_MS = 200
const SHOW_TRIES = 3

/** What is said of a server that ended. */
export function endedText (code: number | null, signal: string | null, reason?: string): string {
  if (reason !== undefined && reason !== '') return `The server did not start: ${reason}`
  return signal === null ? `The server ended with code ${String(code)}.` : `The server was ended by ${signal}.`
}

/** The page, wired; returns at once. Its elements are those of `shell.ts`. */
export function launch (options: LaunchOptions): void {
  const { document: page, name, port } = options
  const origin = `http://127.0.0.1:${String(port)}/`
  const at = (id: string): HTMLElement => page.getElementById(id) as HTMLElement
  page.title = name
  let view: (HTMLElement & { loadURL (url: string): Promise<void> }) | undefined
  let attached: Promise<void> | undefined
  /** Whether this tab holds the lock, and so runs the server. */
  let owner = false
  /** Counts the starts, so that what an ended server says, and a wait for it, are dropped. */
  let run = 0
  let lines: string[] = []

  const status = (text: string): void => {
    at('status').textContent = text
    at('cover').hidden = false
  }

  const notice = (text: string): void => {
    const item = page.createElement('li')
    item.textContent = text
    item.addEventListener('click', () => { item.remove() })
    at('notices').append(item)
  }

  async function makeView (): Promise<void> {
    const made = page.createElement('webview') as NonNullable<typeof view>
    // A view loads a local address only once it is attached and only while the site holds the listener.
    made.setAttribute('src', 'about:blank')
    const ready = new Promise<void>((done) => { made.addEventListener('did-finish-load', () => { done() }, { once: true }) })
    made.addEventListener('page-title-updated', (event) => {
      const { title } = event as Event & { title?: string }
      if (typeof title === 'string' && title !== '') page.title = title
    })
    made.addEventListener('orivon-popup', (event) => {
      const url = String((event as CustomEvent<{ url?: unknown }>).detail?.url ?? '')
      if (/^https?:/i.test(url)) options.window.open(url, '_blank', 'noopener,noreferrer')
      else notice(`The page tried to open an address Orivon cannot open: ${url.slice(0, 200)}`)
    })
    made.addEventListener('orivon-download', (event) => {
      const { filename } = (event as CustomEvent<{ filename?: unknown }>).detail ?? {}
      notice(`The page started a download of ${String(filename ?? 'a file')}. Orivon does not save files from a shown page.`)
    })
    at('stage').append(made)
    view = made
    await ready
  }

  /** The server's pages, loaded into the view. */
  async function show (mine: number): Promise<void> {
    attached ??= makeView()
    await attached
    for (let tried = 0; tried < SHOW_TRIES && mine === run; tried += 1) {
      try {
        await view?.loadURL(origin)
        if (mine === run) at('cover').hidden = true
        return
      } catch (error) {
        options.log('stderr', `the page did not load: ${String((error as Error)?.message ?? error)}`)
        await options.sleep(WAIT_MS)
      }
    }
  }

  async function whenItAnswers (mine: number, wanted: () => boolean): Promise<void> {
    while (mine === run && wanted()) {
      if (await options.probe(origin)) {
        if (mine === run && wanted()) await show(mine)
        return
      }
      await options.sleep(WAIT_MS)
    }
  }

  function ended (text: string): void {
    run += 1
    status(text)
    at('output').textContent = lines.join('\n')
    at('output').hidden = lines.length === 0
    at('restart').hidden = false
  }

  function begin (): void {
    const mine = ++run
    lines = []
    at('restart').hidden = true
    at('output').hidden = true
    status(`Starting ${name}...`)
    try {
      const server = options.start(options.server)
      const partial = { stdout: '', stderr: '' }
      server.onOutput((stream, text) => {
        const whole = (partial[stream] + text).split('\n')
        partial[stream] = whole.pop() ?? ''
        for (const line of whole) {
          options.log(stream, line)
          lines = [...lines, line].slice(-LINES)
        }
      })
      server.onExit((code, signal, reason) => {
        for (const stream of ['stdout', 'stderr'] as const) {
          if (partial[stream] === '') continue
          options.log(stream, partial[stream])
          lines = [...lines, partial[stream]].slice(-LINES)
        }
        if (mine === run) ended(endedText(code, signal, reason))
      })
    } catch (error) {
      ended(endedText(null, null, String((error as Error)?.message ?? error)))
      return
    }
    void whenItAnswers(mine, () => true)
  }

  at('restart').addEventListener('click', () => { if (owner) begin() })
  status(`Starting ${name}...`)
  // Held until the tab goes, so a server that ended is started again only by this tab's own button.
  void options.locks.request(LOCK, async () => {
    owner = true
    begin()
    await new Promise<never>(() => {})
  })
  // Another tab may hold the lock and already serve: what it serves is shown.
  void whenItAnswers(run, () => !owner)
}
