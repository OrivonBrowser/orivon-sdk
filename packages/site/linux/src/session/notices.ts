// The notifications shown for programs, however they were asked for, and word of what became of them. One stays on
// the person's screen after its program has ended, as on Linux.

import type { Notice, NoticeEvent, SessionHost } from './host.js'

const MAX_SHOWN = 64

export class Notices {
  private readonly shown = new Map<string, { id: string, told: (event: NoticeEvent) => void }>()
  private counter = 0

  private readonly host: SessionHost
  private readonly report: (line: string) => void
  constructor (host: SessionHost, report: (line: string) => void) {
    this.host = host
    this.report = report
  }

  /** `owner` and `key` name it: a second with the same takes the first's place. */
  show (owner: string, key: string, notice: Omit<Notice, 'id'>, told: (event: NoticeEvent) => void): void {
    const name = `${owner}\n${key}`
    const before = this.shown.get(name)
    if (before !== undefined) this.host.closeNotification(before.id)
    else if (this.shown.size >= MAX_SHOWN) {
      // The program's own oldest: one that shows many does not take away another's.
      const names = [...this.shown.keys()]
      const oldest = names.find((shown) => shown.startsWith(`${owner}\n`)) ?? names[0]
      if (oldest !== undefined) this.remove(oldest)
    }
    const id = `${++this.counter}`
    this.shown.set(name, { id, told })
    // A program says how long these are.
    const actions = notice.actions.filter((a) => a.id.length <= 255).slice(0, 8).map((a) => ({ id: a.id, label: a.label.slice(0, 128) }))
    this.host.notify({ title: notice.title.slice(0, 256), body: notice.body.slice(0, 4096), actions, id }, (event) => {
      if (this.shown.get(name)?.id !== id) return
      if (event.type === 'refused') this.report('notification: not shown: the site has no permission to show notifications')
      if (event.type !== 'clicked') this.shown.delete(name)
      told(event)
    })
  }

  close (owner: string, key: string): void { this.remove(`${owner}\n${key}`) }

  private remove (name: string): void {
    const notice = this.shown.get(name)
    if (notice === undefined) return
    this.shown.delete(name)
    this.host.closeNotification(notice.id)
    notice.told({ type: 'closed' })
  }
}
