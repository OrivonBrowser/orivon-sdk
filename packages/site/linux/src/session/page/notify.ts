// Notifications through the browser's own, behind the site's permission.

import type { Notice, NoticeEvent } from '../host.js'

export interface Notifier { notify: (notice: Notice, told: (event: NoticeEvent) => void) => void, close: (id: string) => void }

export function notifier (window: Window & typeof globalThis): Notifier {
  const shown = new Map<string, Notification>()
  const wanted = new Set<string>()
  // One question however many notifications wait for it: a second one asked meanwhile is answered no.
  let asking: Promise<NotificationPermission> | undefined
  return {
    notify (notice, told) {
      const Note = window.Notification as typeof Notification | undefined
      const refuse = (): void => { wanted.delete(notice.id); told({ type: 'refused' }) }
      if (Note === undefined) { refuse(); return }
      wanted.add(notice.id)
      const show = (permission: NotificationPermission): void => {
        // Closed by the program while the person had not yet answered.
        if (!wanted.delete(notice.id)) return
        if (permission !== 'granted') { told({ type: 'refused' }); return }
        const note = new Note(notice.title, { body: notice.body })
        shown.set(notice.id, note)
        // Clicked, it is done with, as a notification server does it.
        note.onclick = () => { window.focus(); told({ type: 'clicked' }); note.close() }
        note.onclose = () => { shown.delete(notice.id); told({ type: 'closed' }) }
        note.onerror = () => { shown.delete(notice.id); told({ type: 'refused' }) }
      }
      if (Note.permission === 'default') {
        asking ??= Note.requestPermission().finally(() => { asking = undefined })
        asking.then(show, refuse)
      }
      else show(Note.permission)
    },
    close (id) {
      wanted.delete(id)
      shown.get(id)?.close()
      shown.delete(id)
    }
  }
}
