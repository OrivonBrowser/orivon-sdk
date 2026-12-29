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

export function notifications (service: Service, notices: Notices): Iface {
  let next = 0
  const closed = (id: number, reason: number, to: string): void => {
    service.signal(NOTIFICATIONS_PATH, NOTIFICATIONS, 'NotificationClosed', 'uu', [id, reason], to)
  }
  const closing = new Set<number>()
  return {
    name: NOTIFICATIONS,
    signals: { NotificationClosed: 'uu', ActionInvoked: 'us' },
    methods: {
      Notify: {
        in: 'susssasa{sv}i', out: 'u', run: ({ sender, args }) => {
          const [, replaces, , summary, body, list] = args as [string, number, string, string, string, string[], ...Value[]]
          if (list.length > 32) throw limitsExceeded('too many actions')
          const id = replaces !== 0 ? replaces : ++next
          const actions: { id: string, label: string }[] = []
          for (let at = 0; at + 1 < list.length; at += 2) actions.push({ id: list[at] as string, label: list[at + 1] as string })
          notices.show(sender, `n${id}`, { title: summary, body, actions }, (event) => {
            if (event.type === 'clicked') {
              const action = actions.find((a) => a.id === 'default') ?? actions[0]
              if (action !== undefined) service.signal(NOTIFICATIONS_PATH, NOTIFICATIONS, 'ActionInvoked', 'us', [id, action.id], sender)
            } else closed(id, closing.delete(id) ? CLOSED_BY_CALL : DISMISSED, sender)
          })
          return [id]
        }
      },
      CloseNotification: {
        in: 'u', out: '', run: ({ sender, args }) => {
          closing.add(args[0] as number)
          notices.close(sender, `n${args[0] as number}`)
          closing.delete(args[0] as number)
          return []
        }
      },
      GetCapabilities: { in: '', out: 'as', run: () => [['body', 'actions']] },
      GetServerInformation: { in: '', out: 'ssss', run: () => ['orivon', 'Orivon', '1', '1.2'] }
    }
  }
}
