// org.freedesktop.portal.Notification, shown by the browser, behind the site's permission.

import { invalidArgs, limitsExceeded } from '../bus/errors.js'
import type { Iface } from '../bus/object.js'
import type { Service } from '../bus/bus.js'
import { Variant, type Value } from '../wire/values.js'
import type { Notices } from '../notices.js'
import { PORTAL_PATH } from './request.js'

const IFACE = 'org.freedesktop.portal.Notification'

const text = (map: ReadonlyMap<Value, Value>, key: string): string => {
  const value = map.get(key)
  if (value === undefined) return ''
  if (!(value instanceof Variant) || value.signature !== 's') throw invalidArgs(`${key} is not a string`)
  return value.value as string
}

/** `app.` actions are run on the program's own object, at the path its name gives (org.freedesktop.Application). */
function activate (service: Service, to: string, names: readonly string[], action: string, target: Value | undefined): void {
  const parameters = target instanceof Variant ? [target] : []
  for (const name of names) {
    service.call(to, `/${name.replaceAll('.', '/').replaceAll('-', '_')}`, 'org.freedesktop.Application', 'ActivateAction', 'sava{sv}', [action, parameters, new Map()])
  }
}

export function notification (service: Service, notices: Notices, namesOf: (unique: string) => string[]): Iface {
  return {
    name: IFACE,
    properties: { version: { signature: 'u', get: () => 1 } },
    signals: { ActionInvoked: 'ssav' },
    methods: {
      AddNotification: {
        in: 'sa{sv}', out: '', run: ({ sender, args }) => {
          const [id, note] = args as [string, Map<Value, Value>]
          if (id.length > 255) throw limitsExceeded('the id is too long')
          const list = note.get('buttons')
          const buttons = list instanceof Variant && list.signature === 'aa{sv}' ? list.value as Map<Value, Value>[] : []
          const actions = buttons.map((button) => ({ id: text(button, 'action'), label: text(button, 'label') })).filter((a) => a.id !== '')
          // A click on the notification is its default action; the buttons are not shown, so none of them is taken.
          const clicked = text(note, 'default-action')
          const target = note.get('default-action-target')
          notices.show(sender, id, { title: text(note, 'title'), body: text(note, 'body') || text(note, 'markup-body'), actions }, (event) => {
            if (event.type !== 'clicked' || clicked === '') return
            if (clicked.startsWith('app.')) activate(service, sender, namesOf(sender), clicked.slice(4), target)
            else service.signal(PORTAL_PATH, IFACE, 'ActionInvoked', 'ssav', [id, clicked, target instanceof Variant ? [target] : []], sender)
          })
          return []
        }
      },
      RemoveNotification: { in: 's', out: '', run: ({ sender, args }) => { notices.close(sender, args[0] as string); return [] } }
    }
  }
}
