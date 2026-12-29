import { describe, expect, it, vi } from 'vitest'
import type { Service } from '../../src/session/bus/bus.js'
import type { SessionHost } from '../../src/session/host.js'
import { Notices } from '../../src/session/notices.js'
import { notifications } from '../../src/session/notifications.js'
import { notifier } from '../../src/session/page/notify.js'

/** A browser that answers a second question, asked while the first is up, with no. */
function browser () {
  const shown: string[] = []
  let permission: NotificationPermission = 'default'
  let answer: ((said: NotificationPermission) => void) | undefined
  class Note {
    static get permission (): NotificationPermission { return permission }
    static async requestPermission (): Promise<NotificationPermission> {
      if (answer !== undefined) return 'denied'
      return await new Promise((resolve) => { answer = resolve })
    }

    constructor (title: string) { shown.push(title) }
    close (): void {}
  }
  return {
    window: { Notification: Note } as unknown as Window & typeof globalThis,
    shown,
    allow: () => { permission = 'granted'; answer?.('granted') }
  }
}

describe('the permission for notifications', () => {
  it('is asked once, and every notification that waited is shown', async () => {
    const b = browser()
    const notes = notifier(b.window)
    const told: string[] = []
    for (const id of ['1', '2']) notes.notify({ id, title: id, body: '', actions: [] }, (event) => told.push(event.type))
    b.allow()
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    expect(b.shown).toEqual(['1', '2'])
    expect(told).toEqual([])
  })
})

describe('a notification with a time that is refused at once', () => {
  it('leaves no timer behind', () => {
    vi.useFakeTimers()
    const notices = new Notices({ notify: (_: unknown, told: (event: { type: string }) => void) => { told({ type: 'refused' }) }, closeNotification: () => {} } as unknown as SessionHost, () => {})
    const service = { signal: () => {} } as unknown as Service
    const notify = notifications(service, notices).methods['Notify']
    for (let i = 0; i < 100; i++) void notify?.run({ sender: ':1.1', args: ['app', 0, '', 'title', 'body', [], new Map(), 1_000_000] } as never)
    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
  })
})
