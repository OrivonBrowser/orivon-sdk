// org.freedesktop.portal.Settings: the person's appearance, and word when it changes.

import { DBusError } from '../bus/errors.js'
import type { Iface } from '../bus/object.js'
import type { Service } from '../bus/bus.js'
import type { Settings, SessionHost } from '../host.js'
import { Variant, type Value } from '../wire/values.js'
import { PORTAL_PATH } from './request.js'

const IFACE = 'org.freedesktop.portal.Settings'
const APPEARANCE = 'org.freedesktop.appearance'
const INTERFACE = 'org.gnome.desktop.interface'
const WM = 'org.gnome.desktop.wm.preferences'

type Table = Map<string, Map<string, Variant>>

/** As GNOME names it, which is how GTK 3 learns of high contrast: it reads no contrast setting of its own. */
const theme = (s: Settings): string => s.highContrast
  ? (s.colorScheme === 1 ? 'HighContrastInverse' : 'HighContrast')
  : (s.colorScheme === 1 ? 'Adwaita-dark' : 'Adwaita')

export function table (s: Settings): Table {
  const u = (value: number): Variant => new Variant('u', value)
  const str = (value: string): Variant => new Variant('s', value)
  const appearance = new Map<string, Variant>([
    ['color-scheme', u(s.colorScheme)], ['contrast', u(s.highContrast ? 1 : 0)], ['reduced-motion', u(s.reducedMotion ? 1 : 0)]
  ])
  if (s.accent !== undefined) appearance.set('accent-color', new Variant('(ddd)', s.accent))
  const gnome = new Map<string, Variant>([
    ['color-scheme', str(s.colorScheme === 1 ? 'prefer-dark' : s.colorScheme === 2 ? 'prefer-light' : 'default')],
    ['gtk-theme', str(theme(s))], ['icon-theme', str('Adwaita')],
    ['font-name', str(s.font)], ['document-font-name', str(s.font)], ['monospace-font-name', str(s.monospaceFont)],
    ['cursor-theme', str('Adwaita')], ['cursor-size', new Variant('i', 24)],
    ['text-scaling-factor', new Variant('d', s.textScale)], ['enable-animations', new Variant('b', !s.reducedMotion)],
    // None named, so that GTK takes the display's: with the key left out GTK 4 takes "simple", which shows nothing of what a
    // person composes with an input method.
    ['gtk-im-module', str('')],
    ['font-antialiasing', str('grayscale')], ['font-hinting', str('slight')], ['font-rgba-order', str('rgb')]
  ])
  const wm = new Map<string, Variant>([['button-layout', str(':minimize,maximize,close')]])
  return new Map([[APPEARANCE, appearance], [INTERFACE, gnome], [WM, wm]])
}

/** `namespace` as the portal matches it: itself, or a prefix ending in `*`; an empty list or `''` is everything. */
const wanted = (patterns: readonly string[], namespace: string): boolean => patterns.length === 0 ||
  patterns.some((p) => p === '' || p === namespace || (p.endsWith('*') && namespace.startsWith(p.slice(0, -1))))

export function settings (service: Service, host: SessionHost): Iface {
  let now = table(host.settings())
  host.onSettings((next) => {
    const after = table(next)
    for (const [namespace, keys] of after) {
      for (const [key, value] of keys) {
        const before = now.get(namespace)?.get(key)
        if (before !== undefined && same(before.value, value.value)) continue
        service.signal(PORTAL_PATH, IFACE, 'SettingChanged', 'ssv', [namespace, key, value])
      }
    }
    now = after
  })
  const read = (namespace: string, key: string): Variant => {
    const value = now.get(namespace)?.get(key)
    if (value === undefined) throw new DBusError('org.freedesktop.portal.Error.NotFound', 'Requested setting not found')
    return value
  }
  return {
    name: IFACE,
    properties: { version: { signature: 'u', get: () => 2 } },
    signals: { SettingChanged: 'ssv' },
    methods: {
      ReadAll: {
        in: 'as', out: 'a{sa{sv}}', run: ({ args }) => {
          const patterns = args[0] as string[]
          return [new Map<Value, Value>([...now].filter(([namespace]) => wanted(patterns, namespace)))]
        }
      },
      ReadOne: { in: 'ss', out: 'v', run: ({ args }) => [read(args[0] as string, args[1] as string)] },
      // The older call wraps the value twice.
      Read: { in: 'ss', out: 'v', run: ({ args }) => [new Variant('v', read(args[0] as string, args[1] as string))] }
    }
  }
}

function same (a: Value, b: Value): boolean {
  return Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((v, i) => same(v as Value, b[i] as Value)) : a === b
}
