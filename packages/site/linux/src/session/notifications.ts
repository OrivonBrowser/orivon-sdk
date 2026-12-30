// org.freedesktop.Notifications, the older way to the same notifications.

import { limitsExceeded } from './bus/errors.js'
import type { Iface } from './bus/object.js'
import type { Service } from './bus/bus.js'
import type { Notices } from './notices.js'
import type { Value } from './wire/values.js'

export const NOTIFICATIONS = 'org.freedesktop.Notifications'
export const NOTIFICATIONS_PATH = '/org/freedesktop/Notifications'
const DISMISSED = 2
const CLOSED_BY_CALL = 3
const EXPIRED = 1
const UNDEFINED = 4
/** The most a timer takes. */
const LONGEST = 2 ** 31 - 1

export function notifications (service: Service, notices: Notices): Iface {
  let next = 0
  const closed = (id: number, reason: number, to: string): void => {
    service.signal(NOTIFICATIONS_PATH, NOTIFICATIONS, 'NotificationClosed', 'uu', [id, reason], to)
  }
  /** Why each one that is being closed is closed, where it is not the person. */
  const why = new Map<number, number>()
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  const forget = (key: string): void => { clearTimeout(timers.get(key)); timers.delete(key) }
  const close = (sender: string, id: number, reason: number): void => {
    why.set(id, reason)
    notices.close(sender, `n${id}`)
    why.delete(id)
  }
  return {
    name: NOTIFICATIONS,
    signals: { NotificationClosed: 'uu', ActionInvoked: 'us' },
    methods: {
      Notify: {
        in: 'susssasa{sv}i', out: 'u', run: ({ sender, args }) => {
          const [, replaces, , summary, body, list, , timeout] = args as [string, number, string, string, string, string[], Value, number]
          if (list.length > 32) throw limitsExceeded('too many actions')
          const id = replaces !== 0 ? replaces : ++next
          const actions: { id: string, label: string }[] = []
          for (let at = 0; at + 1 < list.length; at += 2) actions.push({ id: list[at] as string, label: list[at + 1] as string })
          const key = `${sender}\n${id}`
          forget(key)
          // Set before it is shown: one refused at once is then forgotten, and leaves no timer behind.
          // -1 is the server's own time, which is the browser's; 0 stays until closed.
          if (timeout > 0) timers.set(key, setTimeout(() => { timers.delete(key); close(sender, id, EXPIRED) }, Math.min(timeout, LONGEST)))
          notices.show(sender, `n${id}`, { title: summary, body, actions }, (event) => {
            if (event.type === 'clicked') {
              // A click on the notification is the default action; the buttons are not shown, so none of them is taken.
              if (actions.some((a) => a.id === 'default')) service.signal(NOTIFICATIONS_PATH, NOTIFICATIONS, 'ActionInvoked', 'us', [id, 'default'], sender)
              return
            }
            forget(key)
            closed(id, why.get(id) ?? (event.type === 'refused' ? UNDEFINED : DISMISSED), sender)
          })
          return [id]
        }
      },
      CloseNotification: {
        in: 'u', out: '', run: ({ sender, args }) => {
          close(sender, args[0] as number, CLOSED_BY_CALL)
          return []
        }
      },
      GetCapabilities: { in: '', out: 'as', run: () => [['body', 'actions']] },
      GetServerInformation: { in: '', out: 'ssss', run: () => ['orivon', 'Orivon', '1', '1.2'] }
    }
  }
}
