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

export function notification (service: Service, notices: Notices): Iface {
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
          const fallback = text(note, 'default-action')
          notices.show(sender, id, { title: text(note, 'title'), body: text(note, 'body') || text(note, 'markup-body'), actions }, (event) => {
            if (event.type === 'clicked' && (fallback !== '' || actions[0] !== undefined)) {
              service.signal(PORTAL_PATH, IFACE, 'ActionInvoked', 'ssav', [id, fallback || (actions[0] as { id: string }).id, []], sender)
            }
          })
          return []
        }
      },
      RemoveNotification: { in: 's', out: '', run: ({ sender, args }) => { notices.close(sender, args[0] as string); return [] } }
    }
  }
}
