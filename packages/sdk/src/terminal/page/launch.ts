// The page of a program of the terminal: it starts the program through the plugin's module and joins it to the terminal on the
// page. What the program printed stays when it ends, and it is started again, with other arguments, from the line above. A line
// that came with the address (`?args=`) waits for the person, since any page can link to one. Everything it reaches is handed to
// it, and nothing here imports a module that runs.
import type { RunningTerminal, ServerStart, TerminalStart } from '../../plugins/types.ts'
import type { TerminalKind } from '../settings.ts'
import { lineOf, wordsOf } from './line.ts'

/** The terminal on the page. */
export interface Screen {
  size (): { columns: number, rows: number }
  /** `done` once it is shown. */
  write (text: string, done?: () => void): void
  /** Leaves the full screen and every mode a program set, keeps what was printed, and ends at the start of a line. */
  settle (done: () => void): void
  onInput (heard: (text: string) => void): void
  onResize (heard: (columns: number, rows: number) => void): void
  onTitle (heard: (title: string) => void): void
  focus (): void
}

export interface LaunchOptions {
  start (options: TerminalStart): RunningTerminal
  program: ServerStart
  kind: TerminalKind
  name: string
  document: Document
  location: Pick<Location, 'search' | 'pathname' | 'hash'>
  history: Pick<History, 'replaceState'>
  locks: Pick<LockManager, 'request'>
  screen: Screen
  wait (ms: number, then: () => void): void
}

/** The name of the lock the one tab that runs a service holds. */
export const LOCK = 'orivon-terminal'
/** Where the address holds a line of arguments. */
export const ARGS = 'args'
/** What the terminal on the page is, as programs ask. */
const TERM = { TERM: 'xterm-256color', COLORTERM: 'truecolor' }
/** Characters not shown yet above which the program is held, and below which it goes on. */
const HOLD_ABOVE = 1_000_000
const GO_BELOW = 200_000
/** How long a program has to end by itself once it is asked to. */
const STOP_MS = 5000

export const SAID = {
  starting: 'Starting...',
  fromAddress: 'This line is from the address you opened. Press Enter to run it.',
  running: 'Running. Ctrl+C stops it, and it stops when this tab closes.',
  service: 'Running in this tab. It stops when this tab closes.',
  elsewhere: 'Running in another tab of this site. It starts here when that tab closes.',
  stopping: 'Stopping...'
} as const

const [BOLD, DIM] = [1, 2]
/** A line of the page's own in the terminal, in a style of it. */
const lineIn = (style: number, text: string): string => `\x1b[${String(style)}m${text}\x1b[0m\r\n`

/** What is said of a program that ended. */
export function endedText (code: number | null, signal: string | null, reason?: string): string {
  if (reason !== undefined && reason !== '') return `It did not start: ${reason}`
  if (signal !== null) return `Ended by ${signal}.`
  return code === 0 ? 'Ended.' : `Ended with code ${String(code)}.`
}

/** The page, wired; returns at once. Its elements are those of `shell.ts`. */
export function launch (options: LaunchOptions): void {
  const { document: page, name, kind, screen, program } = options
  const at = <T extends HTMLElement>(id: string): T => page.getElementById(id) as T
  const bar = at('bar')
  const line = at<HTMLInputElement>('line')
  const run = at<HTMLButtonElement>('run')
  const stop = at<HTMLButtonElement>('stop')
  const usual = lineOf(program.args)
  let running: RunningTerminal | undefined
  /** Whether this tab may run the program: every tab may, but for a service. */
  let owner = kind !== 'service'
  /** Counts the starts, so that what an ended program still says is dropped. */
  let turn = 0

  const status = (text: string): void => { at('status').textContent = text }

  /** The line above the terminal, as it is while the program runs or does not. A full-screen program has the whole tab. */
  const show = (runs: boolean): void => {
    bar.hidden = runs && kind === 'screen'
    line.readOnly = runs || !owner
    run.hidden = runs || !owner
    stop.hidden = !runs
    stop.textContent = 'Stop'
  }

  function ended (text: string): void {
    turn += 1
    running = undefined
    page.title = name
    screen.settle(() => {
      screen.write(lineIn(DIM, `[${text}]`))
      status(text)
      run.textContent = kind === 'command' ? 'Run' : 'Start again'
      show(false)
      ;(kind === 'command' ? line : run).focus()
    })
  }

  function begin (): void {
    const mine = ++turn
    const written = line.value.trim()
    const args = wordsOf(written)
    if (kind === 'command') screen.write(lineIn(BOLD, `$ ${name} ${written}`.trimEnd()))
    status(kind === 'service' ? SAID.service : SAID.running)
    show(true)
    let waiting = 0
    let held = false
    try {
      const started = options.start({ ...program, args, env: { ...TERM, ...program.env }, terminal: screen.size() })
      running = started
      started.onOutput((_stream, text) => {
        if (mine !== turn) return
        waiting += text.length
        if (!held && waiting > HOLD_ABOVE) {
          held = true
          started.pause()
        }
        screen.write(text, () => {
          waiting -= text.length
          if (held && waiting < GO_BELOW) {
            held = false
            started.resume()
          }
        })
      })
      started.onExit((code, signal, reason) => { if (mine === turn) ended(endedText(code, signal, reason)) })
    } catch (error) {
      ended(endedText(null, null, String((error as Error)?.message ?? error)))
      return
    }
    screen.focus()
  }

  /** The address holds the line that runs, for a link or a bookmark; none for the project's own. */
  function remember (): void {
    const query = new URLSearchParams(options.location.search)
    const before = query.get(ARGS)
    const written = line.value.trim()
    if (written === (before ?? usual)) return
    if (written === usual) query.delete(ARGS)
    else query.set(ARGS, written)
    const text = query.toString()
    options.history.replaceState(null, '', `${options.location.pathname}${text === '' ? '' : `?${text}`}${options.location.hash}`)
  }

  screen.onInput((text) => running?.write(text))
  screen.onResize((columns, rows) => running?.resize(columns, rows))
  screen.onTitle((title) => { if (running !== undefined) page.title = title === '' ? name : title })
  bar.addEventListener('submit', (event) => {
    event.preventDefault()
    if (running !== undefined || !owner) return
    remember()
    begin()
  })
  stop.addEventListener('click', () => {
    const mine = turn
    if (stop.textContent !== 'Stop') return running?.stop('SIGKILL')
    status(SAID.stopping)
    running?.stop('SIGTERM')
    options.wait(STOP_MS, () => { if (mine === turn) stop.textContent = 'End it now' })
  })

  const asked = new URLSearchParams(options.location.search).get(ARGS)
  line.value = asked ?? usual
  page.title = name

  const first = (): void => {
    owner = true
    if (asked === null || asked.trim() === usual) return begin()
    status(SAID.fromAddress)
    show(false)
    bar.hidden = false
    line.focus()
  }
  if (kind !== 'service') return first()
  show(false)
  status(SAID.elsewhere)
  // Held until the tab goes, so a service that ended is started again only by this tab's own button.
  void options.locks.request(LOCK, async () => {
    first()
    await new Promise<never>(() => {})
  })
}
