// What the page's one script calls: `launch` with the page's own globals, and xterm.js as the terminal.
import { FitAddon } from '@xterm/addon-fit'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { Terminal } from '@xterm/xterm'
import type { IBuffer } from '@xterm/xterm'
import type { RunningTerminal, ServerStart, TerminalStart } from '../../plugins/types.ts'
import type { TerminalKind } from '../settings.ts'
import { launch } from './launch.ts'
import type { Screen } from './launch.ts'

const FONT = 'ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace'
/** The modes a program that ended may have left on: a hidden cursor, the mouse, pasted text in brackets, other arrow keys, colours. */
const MODES_OFF = '\x1b[?25h\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?1004l\x1b[?2004l\x1b[?1l\x1b>\x1b[0m'

/** The text of a screen, each line that holds something up to the last, for the terminal to show again. */
function shownOn (screen: IBuffer): string {
  const lines = Array.from({ length: screen.length }, (_, row) => screen.getLine(row)?.translateToString(true) ?? '')
  while (lines.length > 0 && lines.at(-1)?.trim() === '') lines.pop()
  return lines.map((line) => `${line}\r\n`).join('')
}

function screenOn (element: HTMLElement, kind: TerminalKind): Screen {
  const terminal = new Terminal({
    allowProposedApi: true,
    fontFamily: FONT,
    fontSize: 14,
    minimumContrastRatio: 4.5,
    // Kept as elements a screen reader reads: a full-screen program redraws too much of itself for it to help.
    screenReaderMode: kind !== 'screen',
    scrollback: 10_000,
    theme: { background: '#101216', foreground: '#e8eaed', cursor: '#e8eaed' }
  })
  const fit = new FitAddon()
  terminal.loadAddon(fit)
  // Programs count an emoji as two columns wide, as terminals do today.
  terminal.loadAddon(new Unicode11Addon())
  terminal.unicode.activeVersion = '11'
  terminal.open(element)
  fit.fit()
  new ResizeObserver(() => { fit.fit() }).observe(element)
  // Ctrl+C copies what is selected and else is the program's; Ctrl+V pastes.
  terminal.attachCustomKeyEventHandler((event) => {
    if (event.type !== 'keydown' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return true
    const key = event.key.toLowerCase()
    if (key === 'c' && terminal.hasSelection()) {
      setTimeout(() => { terminal.clearSelection() })
      return false
    }
    return key !== 'v'
  })
  return {
    size: () => ({ columns: terminal.cols, rows: terminal.rows }),
    write: (text, done) => { terminal.write(text, done) },
    settle: (done) => {
      // Written text is read later than it is handed over, so each step waits for the one before.
      terminal.write('', () => {
        const { active } = terminal.buffer
        // A program that ends on the second screen did not mean to: what it last showed there says why.
        const last = active.type === 'alternate' ? shownOn(active) : undefined
        terminal.write(`${last === undefined ? '' : '\x1b[?1049l'}${MODES_OFF}`, () => {
          terminal.write(`${terminal.buffer.active.cursorX > 0 ? '\r\n' : ''}${last ?? ''}`, done)
        })
      })
    },
    onInput: (heard) => { terminal.onData(heard) },
    onResize: (heard) => { terminal.onResize(({ cols, rows }) => { heard(cols, rows) }) },
    onTitle: (heard) => { terminal.onTitleChange(heard) },
    focus: () => { terminal.focus() }
  }
}

export function open (start: (options: TerminalStart) => RunningTerminal, config: { program: ServerStart, kind: TerminalKind, name: string }): void {
  launch({
    ...config,
    start,
    document,
    location,
    history,
    locks: navigator.locks,
    screen: screenOn(document.getElementById('terminal') as HTMLElement, config.kind),
    wait: (ms, then) => { setTimeout(then, ms) }
  })
}
