// What the session's services ask, answered by the page.

import type { SessionHost } from '../host.js'
import { appearance } from './appearance.js'
import { notifier } from './notify.js'
import { pickers, type Runtime, type SavePicker } from './pickers.js'
import { prompts } from './prompt.js'

/** `holds`: whether the program the person is typing in is this one. */
export function pageHost<H, D, W> (window: Window & typeof globalThis, runtime: Runtime<H, D, W>, holds: (program: number) => boolean): SessionHost {
  const ask = prompts(window.document)
  const active = (): boolean => (window.navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive ?? true
  const save = (): SavePicker<W> | undefined => (window as unknown as { showSaveFilePicker?: SavePicker<W> }).showSaveFilePicker?.bind(window)
  const { read, listen } = appearance(window)
  const notes = notifier(window)
  return {
    // A press or key gives the whole page its leave to open: it may have been meant for another program.
    ...pickers(runtime, ask, (program) => active() && holds(program), save),
    async openUri (uri, signal, program) {
      // With noopener the answer says nothing of what the browser did.
      const open = async (): Promise<boolean> => { window.open(uri, '_blank', 'noopener,noreferrer'); return true }
      if (active() && holds(program)) return await open()
      return await ask(`A program asks to open ${uri.length > 80 ? `${uri.slice(0, 80)}...` : uri}`, 'Open', open, signal) ?? false
    },
    notify: notes.notify,
    closeNotification: notes.close,
    keepAwake () {
      let lock: WakeLockSentinel | undefined
      let over = false
      // The browser lets go of the lock while the tab is hidden.
      const take = (): void => {
        if (over || window.document.visibilityState !== 'visible') return
        window.navigator.wakeLock?.request('screen').then((sentinel) => {
          if (over) void sentinel.release()
          else {
            // Seen, hidden and seen again before the first answer: one lock is enough.
            void lock?.release()
            lock = sentinel
          }
        }, () => {})
      }
      window.document.addEventListener('visibilitychange', take)
      take()
      return () => {
        over = true
        window.document.removeEventListener('visibilitychange', take)
        void lock?.release()
      }
    },
    network: {
      online: () => window.navigator.onLine,
      onChange: (listener) => { for (const event of ['online', 'offline']) window.addEventListener(event, listener) }
    },
    settings: read,
    onSettings: listen
  }
}
